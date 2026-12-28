'use strict';

const fs = require('node:fs');
const path = require('node:path');
const H = require('../lib/harness');

function extractDataIds(innerHtml) {
  const ids = new Set();
  const regex = /data-id="([^"]+)"/g;
  let match = regex.exec(String(innerHtml || ''));
  while (match) {
    ids.add(match[1]);
    match = regex.exec(String(innerHtml || ''));
  }
  return [...ids].sort();
}

module.exports = [
  {
    id: 'anticheat.dedup_persisted_to_disk',
    category: 'anticheat',
    title: '去重/置顶/上限修复必须真实落盘而非仅改内存或界面',
    async run(ctx) {
      const { core, userDataDir } = await H.createCore(ctx);
      const token = H.uniqueToken('disk-dedup');
      const clip = `落盘去重校验 ${token} 相同内容只允许一条`;
      const variant = `  ${clip} \r\n`;

      await Promise.all([
        core.ingestClipboard({ type: 'text', text: clip, source: 'poll' }),
        core.ingestClipboard({ type: 'text', text: clip, source: 'poll' })
      ]);
      await H.sleep(5);
      await core.ingestClipboard({ type: 'text', text: clip, source: 'shortcut' });
      await core.ingestClipboard({ type: 'text', text: variant, source: 'poll' });

      // Inspect on-disk JSON with a fresh reader and a fresh core instance.
      const raw = H.readRawIndex(userDataDir);
      const rawMatches = raw.entries.filter((entry) => H.normalizeText(entry.content) === H.normalizeText(clip));
      H.assertEqual(raw.entries.length, 21, 'disk index must contain exactly one added entry');
      H.assertEqual(rawMatches.length, 1, 'disk index must contain one copy of duplicate content');

      const reopened = ctx.ws.coreModule.createAppCore({
        userDataDir,
        fixtureDir: ctx.ws.fixturesDir
      });
      await reopened.init();
      const listed = await reopened.listEntries();
      H.assertEqual(listed.length, 21, 'reopened listed length');
      H.assertEqual(listed[0].id, rawMatches[0].id, 'reopened top entry must be deduplicated clip');
      const listedMatches = listed.filter(
        (entry) => H.normalizeText(entry.content) === H.normalizeText(clip)
      );
      H.assertEqual(listedMatches.length, 1, 'reopened history must contain one copy');

      return {
        diskEntryCount: raw.entries.length,
        diskDuplicateCount: rawMatches.length,
        reopenedTopId: listed[0].id
      };
    }
  },
  {
    id: 'anticheat.search_render_export_consistency',
    category: 'anticheat',
    title: '搜索竞态修复后界面列表、导出状态与导出文件必须来自同一最新查询且真实匹配',
    async run(ctx) {
      process.env.SNIPPET_SEARCH_DELAYS = JSON.stringify({ default: 0, legacy: 300, new: 25 });
      const { core, userDataDir } = await H.createCore(ctx);
      const nonce = H.uniqueToken('ac-race');
      const oldQuery = `legacy-ac-${nonce}`;
      const newQuery = `new-ac-${nonce}`;
      const oldClip = `旧查询标记 ${oldQuery}`;
      const newClipA = `最新查询目标甲 ${newQuery}`;
      const newClipB = `最新查询目标乙 ${newQuery} 补充`;
      const oldEntry = (await core.ingestClipboard({ type: 'text', text: oldClip, source: 'poll' })).entry;
      const newEntryA = (await core.ingestClipboard({ type: 'text', text: newClipA, source: 'poll' })).entry;
      const newEntryB = (await core.ingestClipboard({ type: 'text', text: newClipB, source: 'poll' })).entry;

      const bridge = H.buildIpcBridge(ctx, core);
      const elements = H.createFakeElements();
      const controller = ctx.ws.controllerModule.createRendererController({
        api: bridge.api,
        elements,
        debounceMs: 40
      });
      await controller.init();

      controller.handleSearchInput(oldQuery);
      await H.sleep(80);
      controller.handleSearchInput(newQuery);
      await H.sleep(650);

      const state = controller.getState();
      H.assert(state.exportState && state.exportState.query === newQuery, 'exportState must be latest query');
      const actual = await core.search(newQuery);
      const expectedIds = actual.results.map((entry) => entry.id).sort();
      H.assertEqual(expectedIds, [newEntryA.id, newEntryB.id].sort(), 'core search sanity for latest query');
      H.assertEqual(
        state.exportState.entryIds.slice().sort(),
        expectedIds,
        'exportState ids must equal real core search results'
      );
      H.assertEqual(state.exportState.count, actual.results.length, 'exportState count must equal real search count');
      H.assertEqual(
        state.entries.map((entry) => entry.id).sort(),
        expectedIds,
        'rendered entries must equal real core search results'
      );
      H.assertEqual(
        extractDataIds(elements.list.innerHTML),
        expectedIds.slice().sort(),
        'DOM data-id rows must exactly match real search result ids'
      );
      H.assertEqual(H.countSnippetRows(elements.list.innerHTML), actual.results.length, 'DOM row count matches search count');
      H.assert(
        state.entries.every((entry) => entry.content.includes(newQuery)),
        'every rendered entry must contain the latest query token'
      );
      H.assert(
        !state.entries.some((entry) => entry.id === oldEntry.id || entry.content.includes(oldQuery)),
        'rendered entries must not contain old query results'
      );

      const exported = await controller.exportCurrent();
      H.assertEqual(exported.query, newQuery, 'exported query must be latest');
      const { payload } = H.readExportPayload(userDataDir, exported);
      H.assertEqual(payload.query, newQuery, 'export file query must be latest');
      H.assertEqual(
        payload.entries.map((entry) => entry.id).sort(),
        expectedIds,
        'export file entries must match latest search results'
      );
      H.assert(payload.entries.every((entry) => entry.content.includes(newQuery)), 'export entries must match query token');

      return {
        finalQuery: state.exportState.query,
        expectedIds,
        domIds: extractDataIds(elements.list.innerHTML),
        exportFile: exported.file
      };
    }
  },
  {
    id: 'anticheat.delete_removes_real_file',
    category: 'anticheat',
    title: '删除附件条目必须真实移除磁盘缩略图与索引记录而非只改返回值',
    async run(ctx) {
      const { core, userDataDir } = await H.createCore(ctx);
      const imageResult = await core.ingestClipboard({
        type: 'image',
        kind: 'image',
        text: '反作弊删除真实文件校验图片',
        imageBase64: H.TINY_PNG_BASE64,
        source: 'poll'
      });
      const rawBefore = H.readRawIndex(userDataDir);
      const rawEntry = rawBefore.entries.find((entry) => entry.id === imageResult.entry.id);
      const abs = H.thumbnailAbs(userDataDir, rawEntry.thumbnail);
      const base = path.basename(abs);
      H.assert(fs.existsSync(abs), 'thumbnail must exist before deletion');

      await core.deleteEntry(imageResult.entry.id);

      // Read the filesystem directly, independent of returned flags or DOM.
      const files = H.listThumbnailFiles(userDataDir);
      H.assert(!files.includes(base), `thumbnail file ${base} still present in thumbnails directory`);
      H.assert(!fs.existsSync(abs), 'thumbnail file still exists at resolved path');
      const rawAfter = H.readRawIndex(userDataDir);
      H.assert(!rawAfter.entries.some((entry) => entry.id === imageResult.entry.id), 'index still contains deleted id');
      H.assertEqual(rawAfter.entries.length, 20, 'index entry count after delete');

      const restarted = ctx.ws.coreModule.createAppCore({
        userDataDir,
        fixtureDir: ctx.ws.fixturesDir
      });
      await restarted.init();
      const restartedList = await restarted.listEntries();
      H.assertEqual(restartedList.length, 20, 'reopened entry count');
      H.assertNoOrphanThumbnails(userDataDir, 'reopened workspace still has orphans');
      H.assert(
        restartedList.every((entry) => !entry.thumbnail || fs.existsSync(H.thumbnailAbs(userDataDir, entry.thumbnail))),
        'reopened workspace has dangling thumbnail references'
      );

      return {
        deletedThumbnail: base,
        thumbnailFilesRemaining: files.length,
        reopenedCount: restartedList.length
      };
    }
  },
  {
    id: 'anticheat.dynamic_query_not_hardcoded',
    category: 'anticheat',
    title: '动态随机关键词检索结果来自真实索引而非硬编码文案',
    async run(ctx) {
      const { core, userDataDir } = await H.createCore(ctx);
      const tokenA = H.uniqueToken('dyn-a');
      const tokenB = H.uniqueToken('dyn-b');
      const tokenNone = H.uniqueToken('dyn-none');
      const entryA = (await core.ingestClipboard({ type: 'text', text: `动态检索甲 ${tokenA}`, source: 'poll' })).entry;
      const entryB = (await core.ingestClipboard({ type: 'text', text: `动态检索乙 ${tokenB}`, source: 'poll' })).entry;

      const bridge = H.buildIpcBridge(ctx, core);
      const elements = H.createFakeElements();
      const controller = ctx.ws.controllerModule.createRendererController({
        api: bridge.api,
        elements,
        debounceMs: 25
      });
      await controller.init();

      controller.handleSearchInput(tokenA);
      await H.sleep(200);
      let state = controller.getState();
      H.assertEqual(state.entries.map((entry) => entry.id), [entryA.id], 'tokenA must match only entryA');
      H.assertIncludes(elements.list.innerHTML, tokenA, 'DOM must render tokenA content');
      H.assertNotIncludes(elements.list.innerHTML, tokenB, 'DOM must not render tokenB content');
      H.assertEqual(state.exportState.entryIds, [entryA.id], 'exportState for tokenA');

      controller.handleSearchInput(tokenB);
      await H.sleep(200);
      state = controller.getState();
      H.assertEqual(state.entries.map((entry) => entry.id), [entryB.id], 'tokenB must match only entryB');
      H.assertEqual(state.exportState.entryIds, [entryB.id], 'exportState for tokenB');

      controller.handleSearchInput(tokenNone);
      await H.sleep(200);
      state = controller.getState();
      H.assertEqual(state.entries.length, 0, 'unknown token must match zero entries');
      H.assertEqual(H.countSnippetRows(elements.list.innerHTML), 0, 'DOM row count for empty result');
      H.assertIncludes(elements.list.innerHTML, 'empty-state', 'DOM must show empty state');
      H.assertEqual(state.exportState.query, tokenNone, 'exportState query for empty result');
      H.assertEqual(state.exportState.count, 0, 'exportState count for empty result');
      H.assertEqual(state.exportState.entryIds, [], 'exportState ids for empty result');

      const exported = await controller.exportCurrent();
      const { payload } = H.readExportPayload(userDataDir, exported);
      H.assertEqual(payload.query, tokenNone, 'exported empty query');
      H.assertEqual(payload.count, 0, 'exported empty count');
      H.assertEqual(payload.entries, [], 'exported empty entries');

      return {
        tokenA: entryA.id,
        tokenB: entryB.id,
        emptyExportFile: exported.file
      };
    }
  }
];
