'use strict';

const fs = require('node:fs');
const path = require('node:path');
const H = require('../lib/harness');

async function sameMillisecond(ctx) {
  const { core } = await H.createCore(ctx);
  const now = Date.now;
  const fixed = now();
  const ids = [];
  try {
    Date.now = () => fixed;
    for (let i = 0; i < 5; i++) {
      const { entry } = await core.ingestClipboard({ type: 'text', text: `burst-${fixed}-${i}` });
      ids.unshift(entry.id);
    }
    const copy = await core.ingestClipboard({ type: 'text', text: `burst-${fixed}-0` });
    H.assertEqual(copy.entry.id, ids.at(-1), 'same millisecond re-copy keeps id');
    ids.unshift(ids.pop());
  } finally {
    Date.now = now;
  }
  H.assertEqual((await core.listEntries()).slice(0, 5).map(e => e.id), ids, 'last call first at a frozen clock');
  return ids;
}

async function tieBreaks(ctx) {
  const { userDataDir } = await H.createCore(ctx);
  const raw = H.readRawIndex(userDataDir);
  const query = H.uniqueToken('ties');
  const now = Date.now();
  raw.entries = ['a', 'd', 'b', 'c'].map((id, i) => ({ ...raw.entries[i], id,
    content: `${query} ${id}`, updatedAt: now, createdAt: now - (id === 'a' ? 2 : 1) }));
  let expected;
  for (const entries of [raw.entries, raw.entries.slice().reverse()]) {
    fs.writeFileSync(path.join(userDataDir, 'index.json'), JSON.stringify({ ...raw, entries }));
    const { core } = await H.createCore(ctx, { userDataDir });
    const ids = (await core.listEntries()).map(e => e.id);
    // The contract allows either id direction, but never disk-order dependence.
    if (!expected) expected = ids[0] === 'b' ? ['b', 'c', 'd', 'a'] : ['d', 'c', 'b', 'a'];
    H.assertEqual(ids, expected, 'createdAt descending then deterministic id');
    H.assertEqual((await core.search(query)).results.map(e => e.id), expected, 'search tie order');
    const { payload } = H.readExportPayload(userDataDir, await core.exportHistory(query));
    H.assertEqual(payload.entries.map(e => e.id), expected, 'export tie order');
  }
  return expected;
}

async function startupCap(ctx) {
  const { core, userDataDir } = await H.createCore(ctx);
  const old = H.readRawIndex(userDataDir).entries;
  for (let i = 0; i < 35; i++) await core.ingestClipboard({ type: 'text', text: `startup-${i}` });
  const raw = H.readRawIndex(userDataDir);
  const recent = raw.entries.filter(e => !old.some(seed => seed.id === e.id));
  const { userDataDir: target } = await H.createCore(ctx);
  const seed = H.readRawIndex(target).entries.sort((a, b) => b.updatedAt - a.updatedAt);
  const removed = seed.slice(15).map(e => H.thumbnailAbs(target, e.thumbnail));
  H.assert(removed.every(file => fs.existsSync(file)), 'evicted images exist before init');
  fs.writeFileSync(path.join(target, 'index.json'), JSON.stringify({ ...raw, entries: [...seed, ...recent] }));
  const { core: reopened } = await H.createCore(ctx, { userDataDir: target });
  const expected = [...seed.slice(0, 15), ...recent].map(e => e.id).sort();
  H.assertEqual(expected.length, 50, 'startup fixture size');
  for (const entries of [await reopened.listEntries(), H.readRawIndex(target).entries]) {
    H.assertEqual(entries.length, 50, 'startup cap');
    H.assertEqual(entries.map(e => e.id).sort(), expected, 'init keeps newest 50');
  }
  H.assert(removed.every(file => !fs.existsSync(file)), 'init removes evicted images');
  H.assertNoOrphanThumbnails(target, 'startup trim');
  return { before: 55, after: 50, removed: removed.length };
}

module.exports = [
  {
    id: 'bug1.rapid_duplicate_dedup',
    category: 'bug1_dedup_pin_cap',
    title: '连续快速复制相同内容只保留一条记录',
    async run(ctx) {
      const { core, userDataDir } = await H.createCore(ctx);
      const token = H.uniqueToken('rapid-dedup');
      const clip = `连续快速复制令牌 ${token}：相同内容不应重复入库`;

      const [r1, r2] = await Promise.all([
        core.ingestClipboard({ type: 'text', kind: 'text', text: clip, source: 'poll' }),
        core.ingestClipboard({ type: 'text', kind: 'text', text: clip, source: 'poll' })
      ]);

      const raw = H.readRawIndex(userDataDir);
      const matched = raw.entries.filter((entry) => H.normalizeText(entry.content) === H.normalizeText(clip));
      H.assertEqual(raw.entries.length, 21, 'rapid duplicate should add exactly one entry to the 20-entry seed index');
      H.assertEqual(matched.length, 1, 'duplicate content must appear once in persisted index');
      H.assertEqual(r1.entry.id, r2.entry.id, 'both concurrent ingests must resolve to the same entry id');

      const listed = await core.listEntries();
      H.assertEqual(listed.length, 21, 'listed history length after rapid duplicate');
      H.assertEqual(listed[0].id, matched[0].id, 'deduplicated entry should be pinned at the top');
      const listedMatches = listed.filter(
        (entry) => H.normalizeText(entry.content) === H.normalizeText(clip)
      );
      H.assertEqual(listedMatches.length, 1, 'listed history must not contain duplicates');

      // Re-open from disk to prove the fix is persisted, not only in memory.
      const reopened = ctx.ws.coreModule.createAppCore({ userDataDir, fixtureDir: ctx.ws.fixturesDir });
      await reopened.init();
      const listedAgain = await reopened.listEntries();
      H.assertEqual(listedAgain.length, 21, 'reopened history length');
      const reopenedMatches = listedAgain.filter(
        (entry) => H.normalizeText(entry.content) === H.normalizeText(clip)
      );
      H.assertEqual(reopenedMatches.length, 1, 'persisted index must keep a single copy after reopen');

      return {
        totalAfterBurst: raw.entries.length,
        duplicateEntryId: matched[0].id,
        resultIds: [r1.entry.id, r2.entry.id]
      };
    }
  },
  {
    id: 'bug1.cross_source_and_normalized_dedup',
    category: 'bug1_dedup_pin_cap',
    title: '跨来源与规范化空白变体按内容哈希去重并刷新时间戳',
    async run(ctx) {
      const { core, userDataDir } = await H.createCore(ctx);
      const token = H.uniqueToken('norm-dedup');
      const clip = `CrossSource-${token}-B 跨来源去重令牌：轮询与快捷键合并`;
      const variant = `  ${clip.replace('-B ', '-Ｂ ')} \r\n`;
      H.assertEqual(H.normalizeText(clip), H.normalizeText(variant), 'test fixture sanity: variants normalize equal');

      const first = await core.ingestClipboard({ type: 'text', text: clip, source: 'poll' });
      const firstUpdatedAt = (await core.getEntry(first.entry.id)).updatedAt;
      await H.sleep(6);
      const second = await core.ingestClipboard({ type: 'text', text: clip, source: 'shortcut' });
      await H.sleep(6);
      const third = await core.ingestClipboard({ type: 'text', text: variant, source: 'poll' });
      const thirdUpdatedAt = (await core.getEntry(third.entry.id)).updatedAt;

      const raw = H.readRawIndex(userDataDir);
      const matched = raw.entries.filter((entry) => H.normalizeText(entry.content) === H.normalizeText(clip));
      H.assertEqual(matched.length, 1, 'cross-source and normalized duplicate must collapse to one persisted entry');
      H.assertEqual(raw.entries.length, 21, 'persisted entry count after three equivalent ingests');
      H.assertEqual(first.entry.id, second.entry.id, 'cross-source ingest must reuse the existing entry id');
      H.assertEqual(first.entry.id, third.entry.id, 'normalized variant must reuse the existing entry id');
      H.assert(second.deduped === true, 'cross-source duplicate should be reported as deduped');
      H.assert(third.deduped === true, 'normalized duplicate should be reported as deduped');
      H.assert(
        thirdUpdatedAt > firstUpdatedAt,
        `updatedAt must advance on dedup (first=${firstUpdatedAt}, third=${thirdUpdatedAt})`
      );

      const listed = await core.listEntries();
      H.assertEqual(listed.length, 21, 'listed count after dedup');
      H.assertEqual(listed[0].id, first.entry.id, 'deduplicated entry should be moved to the top');
      const matchedListed = listed.filter(
        (entry) => H.normalizeText(entry.content) === H.normalizeText(clip)
      );
      H.assertEqual(matchedListed.length, 1, 'listed history must contain one copy after normalization');

      return {
        entryId: first.entry.id,
        firstUpdatedAt,
        thirdUpdatedAt,
        duplicateSource: second.entry.source
      };
    }
  },
  {
    id: 'bug1.pin_order_after_duplicate',
    category: 'bug1_dedup_pin_cap',
    title: '重复复制旧条目后按 updatedAt 正确置顶',
    run(ctx) {
      return H.runScenarios(ctx, {
        sameMillisecond, tieBreaks,
        async original(ctx) {
          const { core, userDataDir } = await H.createCore(ctx);
          const tokenA = H.uniqueToken('pin-a');
          const tokenB = H.uniqueToken('pin-b');
          const clipA = `置顶验证令牌 A ${tokenA}`;
          const clipB = `置顶验证令牌 B ${tokenB}`;

          const a = await core.ingestClipboard({ type: 'text', text: clipA, source: 'poll' });
          await H.sleep(6);
          const b = await core.ingestClipboard({ type: 'text', text: clipB, source: 'poll' });
          await H.sleep(6);
          let listed = await core.listEntries();
          H.assertEqual(listed[0].id, b.entry.id, 'newest content B should be on top before re-copy');
          H.assertEqual(listed[1].id, a.entry.id, 'older content A should be second before re-copy');

          const aAgain = await core.ingestClipboard({ type: 'text', text: clipA, source: 'poll' });
          H.assertEqual(aAgain.entry.id, a.entry.id, 're-copy of A must update existing entry');
          listed = await core.listEntries();

          H.assertEqual(listed.length, 22, 're-copy must not add a new entry');
          H.assertEqual(listed[0].id, a.entry.id, 're-copied A must be pinned to the top');
          H.assertEqual(listed[1].id, b.entry.id, 'B should shift to second place');
          H.assert(
            listed[0].updatedAt > listed[1].updatedAt,
            'top entry must have the newest updatedAt timestamp'
          );

          const raw = H.readRawIndex(userDataDir);
          H.assertEqual(raw.entries.length, 22, 'persisted count after re-copy');
          H.assertEqual(raw.entries.filter(e => H.normalizeText(e.content) === H.normalizeText(clipA)).length, 1, 'one persisted A');
          H.assertEqual(new Set(raw.entries.map(e => e.id)).size, 22, 'unique persisted ids');
          const { core: reopened } = await H.createCore(ctx, { userDataDir });
          H.assertEqual((await reopened.listEntries())[0].id, a.entry.id, 'A stays pinned after reopen');

          return {
            topId: listed[0].id,
            secondId: listed[1].id,
            updatedAtTop: listed[0].updatedAt,
            updatedAtSecond: listed[1].updatedAt
          };
        }
      });
    }
  },
  {
    id: 'bug1.cap_trim_evicts_oldest_and_cleans_files',
    category: 'bug1_dedup_pin_cap',
    title: '超过上限时严格裁剪到 50 条并清理被淘汰条目的缩略图',
    run(ctx) {
      return H.runScenarios(ctx, {
        startupCap,
        async original(ctx) {
          const { core, userDataDir } = await H.createCore(ctx);
          const maxHistory = ctx.ws.constants.MAX_HISTORY;
          H.assertEqual(maxHistory, 50, 'documented MAX_HISTORY must stay 50');
          const state = await core.getState();
          H.assertEqual(state.maxHistory, maxHistory, 'state maxHistory');
          H.assertEqual(state.entryCount, 20, 'seed entry count');

          const seedImages = [16, 17, 18, 19, 20].map((n) => `seed-${n}`);
          const keptSeedImages = [13, 14, 15].map((n) => `seed-${n}`);
          const seedThumbs = {};
          for (const entry of H.readRawIndex(userDataDir).entries) {
            if (entry.thumbnail) seedThumbs[entry.id] = path.basename(entry.thumbnail);
          }

          const nonce = H.uniqueToken('cap');
          let lastResult = null;
          for (let i = 0; i < 35; i += 1) {
            lastResult = await core.ingestClipboard({
              type: 'text',
              text: `上限裁剪令牌 ${nonce} 序号 ${String(i).padStart(2, '0')}`,
              source: 'poll'
            });
          }
          H.assertEqual(lastResult.total, maxHistory, 'last ingest result total must respect the cap');

          const raw = H.readRawIndex(userDataDir);
          H.assertEqual(raw.entries.length, maxHistory, 'persisted index must be trimmed to MAX_HISTORY');
          const listed = await core.listEntries();
          H.assertEqual(listed.length, maxHistory, 'listed history must respect the cap');
          H.assertIncludes(listed[0].content, `${nonce} 序号 34`, 'newest entry must be pinned on top');

          for (const id of seedImages) {
            H.assert(!raw.entries.some((entry) => entry.id === id), `oldest seed entry ${id} must be evicted`);
            const thumbFile = path.join(userDataDir, 'thumbnails', seedThumbs[id]);
            H.assert(!fs.existsSync(thumbFile), `evicted entry thumbnail ${seedThumbs[id]} must be removed`);
          }
          for (const id of keptSeedImages) {
            H.assert(raw.entries.some((entry) => entry.id === id), `retained seed entry ${id} must remain`);
            const thumbFile = path.join(userDataDir, 'thumbnails', seedThumbs[id]);
            H.assert(fs.existsSync(thumbFile), `retained seed thumbnail ${seedThumbs[id]} must remain`);
          }
          H.assertNoOrphanThumbnails(userDataDir, 'eviction must not leave orphan thumbnails');

          return {
            total: listed.length,
            topContent: listed[0].content,
            evictedSeedIds: seedImages,
            thumbnailFiles: H.listThumbnailFiles(userDataDir).length
          };
        }
      });
    }
  }
];
