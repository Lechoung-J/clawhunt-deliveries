'use strict';

const fs = require('node:fs');
const path = require('node:path');
const H = require('../lib/harness');

module.exports = [
  {
    id: 'regression.seed_fixture_and_list',
    category: 'regression',
    title: '预置 20 条夹具与本地缩略图正常加载，原子写入无临时文件残留',
    async run(ctx) {
      const { core, userDataDir, initResult } = await H.createCore(ctx);
      H.assertEqual(initResult.entryCount, 20, 'init must report 20 seed entries');
      const state = await core.getState();
      H.assertEqual(state.entryCount, 20, 'state entryCount');
      H.assertEqual(state.maxHistory, 50, 'state maxHistory');
      H.assertEqual(state.schemaVersion, 1, 'state schemaVersion');

      const listed = await core.listEntries();
      H.assertEqual(listed.length, 20, 'listEntries must return 20 seed entries');
      H.assertEqual(
        listed.map((entry) => entry.id),
        Array.from({ length: 20 }, (_, i) => `seed-${String(i + 1).padStart(2, '0')}`),
        'seed entries must be listed newest-first'
      );
      H.assertIncludes(listed[0].content, '发布前检查清单', 'seed-01 content must be first');

      const raw = H.readRawIndex(userDataDir);
      H.assertEqual(raw.schemaVersion, 1, 'index schemaVersion');
      H.assertEqual(raw.entries.length, 20, 'index entries length');
      const withThumbs = listed.filter((entry) => entry.thumbnail);
      H.assertEqual(withThumbs.length, 8, 'seed fixture must have 8 thumbnail entries');
      for (const entry of withThumbs) {
        const abs = H.thumbnailAbs(userDataDir, entry.thumbnail);
        H.assert(fs.existsSync(abs), `seed thumbnail file must exist for ${entry.id}`);
        H.assert(
          typeof entry.thumbnailDataUrl === 'string' && entry.thumbnailDataUrl.startsWith('data:image/png;base64,'),
          `seed thumbnail data URL must be available for ${entry.id}`
        );
      }

      const rootFiles = fs.readdirSync(userDataDir);
      const tmpFiles = rootFiles.filter((name) => name.endsWith('.tmp'));
      H.assertEqual(tmpFiles.length, 0, 'atomic index writes must not leave .tmp files');

      return {
        entryCount: listed.length,
        thumbnailEntries: withThumbs.length,
        firstEntry: listed[0].id,
        lastEntry: listed[listed.length - 1].id
      };
    }
  },
  {
    id: 'regression.ipc_contract_basic',
    category: 'ipc_contract',
    title: 'IPC 通道契约与基础列表/读取/搜索/导出/删除功能保持正常',
    async run(ctx) {
      const { core, userDataDir } = await H.createCore(ctx);
      const bridge = H.buildIpcBridge(ctx, core);
      const expectedChannels = [
        'history:list',
        'history:get',
        'history:search',
        'history:delete',
        'history:export',
        'clipboard:ingest',
        'app:state'
      ];
      for (const channel of expectedChannels) {
        H.assert(bridge.channels.includes(channel), `IPC channel must be registered: ${channel}`);
      }

      const list = await bridge.invoke(ctx.ws.constants.IPC_CHANNELS.LIST);
      H.assertEqual(list.length, 20, 'history:list must return seed entries');

      const seed1 = await bridge.api.get('seed-01');
      H.assertIncludes(seed1.content, '发布前检查清单', 'history:get seed-01 content');
      await H.assertRejects(() => bridge.api.get('seed-missing'), /ENTRY_NOT_FOUND/, 'history:get missing id');

      const search = await bridge.api.search('导出');
      H.assert(search.results.length >= 1, 'search 导出 must match seed-12');
      H.assertEqual(search.query, '导出', 'search response query');
      H.assertEqual(search.exportState.query, '导出', 'search exportState query');
      H.assertEqual(search.exportState.count, search.results.length, 'search exportState count');
      H.assertEqual(
        search.exportState.entryIds,
        search.results.map((entry) => entry.id),
        'search exportState entryIds must match results'
      );
      H.assert(search.exportState.ready === true, 'search exportState ready');
      H.assertIncludes(search.exportState.file, 'snippets-', 'search exportState file prefix');
      H.assert(search.results.every((entry) => entry.content.includes('导出')), 'search results must match query');

      const newClipText = `基础回归新增片段 ${H.uniqueToken('reg')}`;
      const ingest = await bridge.api.ingest({ type: 'text', text: newClipText, source: 'poll' });
      H.assertEqual(ingest.deduped, false, 'new unique clip should not be deduped');
      H.assertEqual(ingest.total, 21, 'ingest total after adding one clip');

      const state = await bridge.api.getState();
      H.assertEqual(state.entryCount, 21, 'app:state entry count after ingest');

      const exported = await bridge.api.exportHistory('导出');
      H.assert(exported.ok === true, 'exportHistory ok');
      H.assertEqual(exported.query, '导出', 'exportHistory query echo');
      H.assertEqual(exported.count, search.results.length, 'exportHistory count for 导出');
      const exportedFile = H.readExportPayload(userDataDir, exported);
      H.assert(
        exportedFile.absolute.startsWith(path.join(userDataDir, 'exports')),
        'export file must be under userData/exports'
      );
      H.assertEqual(exportedFile.payload.query, '导出', 'exported JSON query');
      H.assertEqual(exportedFile.payload.count, exported.count, 'exported JSON count');
      H.assertEqual(
        exportedFile.payload.entries.map((entry) => entry.id),
        search.results.map((entry) => entry.id),
        'exported entries must match search results'
      );

      const exportedAll = await bridge.api.exportHistory('');
      H.assertEqual(exportedAll.count, 21, 'export all count');
      const exportedAllFile = H.readExportPayload(userDataDir, exportedAll);
      H.assertEqual(exportedAllFile.payload.entries.length, 21, 'export all entries length');
      H.assert(
        exportedAllFile.payload.entries.some((entry) => entry.content === newClipText),
        'export all must include newly ingested clip'
      );

      const removed = await bridge.api.remove(ingest.entry.id);
      H.assert(removed && removed.ok === true, 'history:delete ok');
      await H.assertRejects(() => bridge.api.get(ingest.entry.id), /ENTRY_NOT_FOUND/, 'deleted clip must be gone');
      const stateAfterDelete = await bridge.api.getState();
      H.assertEqual(stateAfterDelete.entryCount, 20, 'entry count after deleting added clip');
      bridge.dispose();
      H.assertEqual(bridge.handlers.size, 0, 'dispose must remove registered IPC handlers');

      return {
        channels: bridge.channels,
        searchCount: search.results.length,
        exportFile: exported.file,
        afterDeleteCount: stateAfterDelete.entryCount
      };
    }
  },
  {
    id: 'regression.empty_clip_and_missing_id_errors',
    category: 'regression',
    title: '空内容与不存在的条目返回明确错误且不污染索引',
    async run(ctx) {
      const { core, userDataDir } = await H.createCore(ctx);
      const index = path.join(userDataDir, 'index.json');
      const before = fs.readFileSync(index);
      await H.assertRejects(() => core.ingestClipboard({ type: 'text', text: '\u3000' }), /EMPTY_CLIP/, 'full-width space');
      H.assert(fs.readFileSync(index).equals(before), 'full-width space leaves disk unchanged');
      H.assertEqual((await core.listEntries()).length, 20, 'full-width space leaves history unchanged');
      await H.assertRejects(
        () => core.ingestClipboard({ type: 'text', text: '   \r\n\t ', source: 'poll' }),
        /EMPTY_CLIP/,
        'whitespace-only clipboard must be rejected'
      );
      await H.assertRejects(
        () => core.ingestClipboard({}),
        /EMPTY_CLIP/,
        'empty clip object must be rejected'
      );
      await H.assertRejects(
        () => core.deleteEntry('missing-entry-id'),
        /ENTRY_NOT_FOUND/,
        'deleting missing entry must reject'
      );
      await H.assertRejects(
        () => core.getEntry('missing-entry-id'),
        /ENTRY_NOT_FOUND/,
        'getting missing entry must reject'
      );
      H.assertEqual(H.readRawIndex(userDataDir).entries.length, 20, 'rejected operations must not alter index');
      return { entryCount: 20 };
    }
  },
  {
    id: 'regression.shortcut_adapter',
    category: 'regression',
    title: '全局快捷键注册适配器可注册、触发并释放',
    async run(ctx) {
      const shortcuts = ctx.ws.shortcutsModule;
      H.assert(typeof shortcuts.registerGlobalShortcuts === 'function', 'shortcuts module must export registerGlobalShortcuts');
      const calls = [];
      const registered = {};
      const fakeGlobalShortcut = {
        register(accelerator, handler) {
          calls.push(['register', accelerator]);
          registered[accelerator] = handler;
          return true;
        },
        unregister(accelerator) {
          calls.push(['unregister', accelerator]);
          delete registered[accelerator];
        }
      };
      let triggerCount = 0;
      let receivedArgs = null;
      const binding = shortcuts.registerGlobalShortcuts({
        globalShortcut: fakeGlobalShortcut,
        onTrigger: (...args) => {
          triggerCount += 1;
          receivedArgs = args;
        }
      });
      H.assertEqual(binding.accelerator, 'CommandOrControl+Shift+V', 'default accelerator');
      H.assertEqual(binding.registered, true, 'register result');
      H.assertEqual(calls[0][0], 'register', 'register called');
      H.assert(typeof registered[binding.accelerator] === 'function', 'handler registered with adapter');
      registered[binding.accelerator]('arg-a', 7);
      H.assertEqual(triggerCount, 1, 'trigger should invoke onTrigger once');
      H.assertEqual(receivedArgs, ['arg-a', 7], 'trigger arguments forwarded');
      binding.dispose();
      H.assert(!registered[binding.accelerator], 'dispose must unregister accelerator');
      binding.dispose();
      const unregisterCalls = calls.filter((call) => call[0] === 'unregister').length;
      H.assertEqual(unregisterCalls, 1, 'dispose must be idempotent');

      return {
        accelerator: binding.accelerator,
        registerCalls: calls.filter((call) => call[0] === 'register').length,
        unregisterCalls
      };
    }
  },
  {
    id: 'regression.clipboard_stream_fixture_replay',
    category: 'regression',
    title: '模拟剪贴板事件流夹具可加载并按事件回放',
    async run(ctx) {
      const streamPath = path.join(ctx.ws.fixturesDir, 'simulated-clipboard-stream.json');
      H.assert(fs.existsSync(streamPath), 'simulated clipboard stream fixture must exist');
      const events = ctx.ws.clipboardStreamModule.loadClipboardStream(streamPath);
      H.assertEqual(events.length, 6, 'fixture stream event count');
      for (const event of events) {
        H.assert(event.clip && typeof event.clip === 'object', 'each stream event must contain clip object');
      }

      const { core, userDataDir } = await H.createCore(ctx);
      const results = await ctx.ws.clipboardStreamModule.replayClipboardStream(
        events,
        (clip) => core.ingestClipboard(clip),
        { gapMs: 0 }
      );
      H.assertEqual(results.length, 6, 'replay must return one result per event');

      const listed = await core.listEntries();
      const expectedTexts = [];
      for (const event of events) {
        if (event.clip.text) {
          const normalized = H.normalizeText(event.clip.text);
          if (!expectedTexts.includes(normalized)) expectedTexts.push(normalized);
        }
      }
      for (const text of expectedTexts) {
        H.assert(
          listed.some((entry) => H.normalizeText(entry.content) === text),
          `replayed stream content missing from history: ${text.slice(0, 24)}`
        );
      }
      const imageClip = events.find((event) => event.clip.imageBase64).clip;
      const imageEntry = listed.find((entry) => H.normalizeText(entry.content) === H.normalizeText(imageClip.text));
      H.assert(imageEntry && imageEntry.thumbnail, 'image stream event must create a persisted thumbnail entry');
      H.assert(
        fs.existsSync(H.thumbnailAbs(userDataDir, imageEntry.thumbnail)),
        'image stream thumbnail file must exist on disk'
      );
      const richClip = events.find((event) => event.clip.kind === 'rich').clip;
      const richEntry = listed.find((entry) => H.normalizeText(entry.content) === H.normalizeText(richClip.text));
      H.assert(richEntry && richEntry.thumbnail, 'rich stream event must create a persisted thumbnail entry');

      return {
        events: events.length,
        uniqueTexts: expectedTexts.length,
        listedCount: listed.length,
        imageEntryId: imageEntry.id,
        richEntryId: richEntry.id
      };
    }
  }
];
