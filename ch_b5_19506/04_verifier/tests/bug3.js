'use strict';

const fs = require('node:fs');
const path = require('node:path');
const H = require('../lib/harness');

function assertPortableThumbnailPath(entry, userDataDir, label) {
  const stored = entry.thumbnail;
  H.assert(typeof stored === 'string' && stored.length > 0, `${label}: thumbnail path must be a non-empty string`);
  H.assert(!path.isAbsolute(stored), `${label}: thumbnail path must not be absolute (${stored})`);
  H.assert(!stored.includes('\\'), `${label}: thumbnail path must use POSIX separators (${stored})`);
  H.assert(stored.startsWith('thumbnails/'), `${label}: thumbnail path must start with thumbnails/ (${stored})`);
  H.assert(!stored.includes(userDataDir), `${label}: thumbnail path must not embed userData absolute prefix`);
  const abs = path.join(userDataDir, stored);
  H.assert(fs.existsSync(abs), `${label}: thumbnail file must exist at resolved path ${stored}`);
  return abs;
}

async function migrateLegacy(ctx, moved) {
  const { userDataDir } = await H.createCore(ctx);
  const raw = H.readRawIndex(userDataDir);
  const entry = raw.entries.find(e => e.thumbnail);
  const name = path.basename(entry.thumbnail);
  const local = path.join(userDataDir, 'thumbnails', name);
  const bytes = fs.readFileSync(local);
  entry.thumbnail = moved ? path.join(ctx.tempRoot, 'old-machine', 'thumbnails', name) : local;
  fs.writeFileSync(path.join(userDataDir, 'index.json'), JSON.stringify(raw));
  const { core } = await H.createCore(ctx, { userDataDir });
  const saved = H.readRawIndex(userDataDir).entries.find(e => e.id === entry.id);
  const file = assertPortableThumbnailPath(saved, userDataDir, 'legacy migration');
  H.assert(fs.readFileSync(file).equals(bytes), 'migration preserves image bytes');
  H.assertEqual((await core.getEntry(entry.id)).thumbnailDataUrl, `data:image/png;base64,${bytes.toString('base64')}`, 'migrated image readable');
  return saved.thumbnail;
}

module.exports = [
  {
    id: 'bug3.relative_thumbnail_paths_on_seed_and_ingest',
    category: 'bug3_thumbnail_lifecycle',
    title: '种子与新建片段的缩略图路径按 userData 相对路径规范化',
    run(ctx) {
      return H.runScenarios(ctx, {
        currentPath: ctx => migrateLegacy(ctx, false),
        oldMachine: ctx => migrateLegacy(ctx, true),
        async original(ctx) {
          const { core, userDataDir } = await H.createCore(ctx);
          const rawSeed = H.readRawIndex(userDataDir);
          const seedThumbs = rawSeed.entries.filter((entry) => entry.thumbnail);
          H.assertEqual(seedThumbs.length, 8, 'seed fixture must include 8 image entries with thumbnails');
          for (const entry of seedThumbs) {
            assertPortableThumbnailPath(entry, userDataDir, `seed ${entry.id}`);
          }

          const imageClip = {
            type: 'image',
            kind: 'image',
            text: '缩略图原始字节校验图片片段',
            imageBase64: H.TINY_PNG_BASE64,
            source: 'poll'
          };
          const imageResult = await core.ingestClipboard(imageClip);
          const richResult = await core.ingestClipboard({
            type: 'rich',
            kind: 'rich',
            text: '富文本路径规范化校验片段：生成占位缩略图',
            html: '<p>富文本路径规范化校验片段：生成占位缩略图</p>',
            source: 'poll'
          });

          const raw = H.readRawIndex(userDataDir);
          const rawImage = raw.entries.find((entry) => entry.id === imageResult.entry.id);
          const rawRich = raw.entries.find((entry) => entry.id === richResult.entry.id);
          H.assert(rawImage && rawRich, 'new image/rich entries must exist in persisted index');
          const imageAbs = assertPortableThumbnailPath(rawImage, userDataDir, 'ingested image');
          const richAbs = assertPortableThumbnailPath(rawRich, userDataDir, 'ingested rich');

          H.assertEqual(
            fs.readFileSync(imageAbs).toString('base64'),
            H.TINY_PNG_BASE64,
            'persisted image thumbnail bytes must match the ingested PNG bytes'
          );
          const imageDetail = await core.getEntry(imageResult.entry.id);
          H.assertEqual(
            imageDetail.thumbnailDataUrl,
            `data:image/png;base64,${H.TINY_PNG_BASE64}`,
            'getEntry thumbnailDataUrl must resolve the relative thumbnail file'
          );
          H.assert(fs.existsSync(richAbs), 'rich placeholder thumbnail must exist on disk');

          const listed = await core.listEntries();
          for (const id of ['seed-13', imageResult.entry.id, richResult.entry.id]) {
            const item = listed.find((entry) => entry.id === id);
            H.assert(item && item.thumbnailDataUrl, `listed entry ${id} must expose a readable thumbnailDataUrl`);
          }

          return {
            seedThumbnailPaths: seedThumbs.map((entry) => entry.thumbnail),
            ingestedImageThumbnail: rawImage.thumbnail,
            ingestedRichThumbnail: rawRich.thumbnail
          };
        }
      });
    }
  },
  {
    id: 'bug3.portable_after_userdata_move',
    category: 'bug3_thumbnail_lifecycle',
    title: '整体迁移 userData 目录后缩略图引用仍可解析',
    async run(ctx) {
      const { core, userDataDir } = await H.createCore(ctx);
      const imageResult = await core.ingestClipboard({
        type: 'image',
        kind: 'image',
        text: '可移植性校验图片片段',
        imageBase64: H.TINY_PNG_BASE64,
        source: 'poll'
      });
      const richResult = await core.ingestClipboard({
        type: 'rich',
        kind: 'rich',
        text: '可移植性校验富文本片段',
        html: '<p>可移植性校验富文本片段</p>',
        source: 'poll'
      });

      const rawBefore = H.readRawIndex(userDataDir);
      for (const entry of rawBefore.entries) {
        if (!entry.thumbnail) continue;
        assertPortableThumbnailPath(entry, userDataDir, `pre-move ${entry.id}`);
      }

      const movedDir = path.join(ctx.tempRoot, `moved-user-data-${Date.now()}`);
      fs.renameSync(userDataDir, movedDir);

      const movedCore = ctx.ws.coreModule.createAppCore({
        userDataDir: movedDir,
        fixtureDir: ctx.ws.fixturesDir
      });
      await movedCore.init();

      const imageDetail = await movedCore.getEntry(imageResult.entry.id);
      H.assertEqual(
        imageDetail.thumbnailDataUrl,
        `data:image/png;base64,${H.TINY_PNG_BASE64}`,
        'image thumbnail must resolve from the moved userData directory'
      );
      H.assert(!path.isAbsolute(imageDetail.thumbnail), 'thumbnail reference must stay relative after reload');

      const richDetail = await movedCore.getEntry(richResult.entry.id);
      H.assert(richDetail.thumbnailDataUrl, 'rich thumbnail must resolve from moved userData directory');

      const listed = await movedCore.listEntries();
      const seed13 = listed.find((entry) => entry.id === 'seed-13');
      H.assert(seed13 && seed13.thumbnailDataUrl, 'seed thumbnail must remain readable after move');

      const rawAfter = H.readRawIndex(movedDir);
      for (const entry of rawAfter.entries) {
        if (!entry.thumbnail) continue;
        assertPortableThumbnailPath(entry, movedDir, `post-move ${entry.id}`);
      }

      return {
        movedDir,
        imageThumbnail: imageDetail.thumbnail,
        richThumbnail: richDetail.thumbnail
      };
    }
  },
  {
    id: 'bug3.delete_removes_index_and_file',
    category: 'bug3_thumbnail_lifecycle',
    title: '删除含附件条目时索引记录与磁盘缩略图同步清除，重启无悬空引用',
    async run(ctx) {
      const { core, userDataDir } = await H.createCore(ctx);
      const imageResult = await core.ingestClipboard({
        type: 'image',
        kind: 'image',
        text: '删除同步校验图片片段',
        imageBase64: H.TINY_PNG_BASE64,
        source: 'poll'
      });
      const textResult = await core.ingestClipboard({
        type: 'text',
        text: '删除同步校验纯文本片段（无附件）',
        source: 'poll'
      });

      const rawBefore = H.readRawIndex(userDataDir);
      const rawImage = rawBefore.entries.find((entry) => entry.id === imageResult.entry.id);
      H.assert(rawImage && rawImage.thumbnail, 'image entry must have a persisted thumbnail');
      const thumbAbs = H.thumbnailAbs(userDataDir, rawImage.thumbnail);
      const thumbBase = path.basename(thumbAbs);
      H.assert(fs.existsSync(thumbAbs), 'thumbnail file must exist before delete');

      const delResult = await core.deleteEntry(imageResult.entry.id);
      H.assert(delResult && delResult.ok === true, 'deleteEntry must return ok');
      H.assert(!fs.existsSync(thumbAbs), 'thumbnail file must be deleted from disk');
      H.assert(
        !H.listThumbnailFiles(userDataDir).includes(thumbBase),
        'thumbnail directory must not contain deleted thumbnail'
      );

      const rawAfter = H.readRawIndex(userDataDir);
      H.assert(
        !rawAfter.entries.some((entry) => entry.id === imageResult.entry.id),
        'persisted index must not contain deleted entry'
      );
      H.assert(
        !rawAfter.entries.some((entry) => entry.thumbnail && path.basename(entry.thumbnail) === thumbBase),
        'no other entry may reference the deleted thumbnail'
      );
      await H.assertRejects(() => core.getEntry(imageResult.entry.id), /ENTRY_NOT_FOUND/, 'deleted entry must not be retrievable');
      const listed = await core.listEntries();
      H.assert(!listed.some((entry) => entry.id === imageResult.entry.id), 'deleted entry must not be listed');

      const delText = await core.deleteEntry(textResult.entry.id);
      H.assert(delText && delText.ok === true, 'deleting a text entry must succeed');
      H.assert(
        !H.readRawIndex(userDataDir).entries.some((entry) => entry.id === textResult.entry.id),
        'text entry must be removed from index'
      );

      // Restart from disk: no dangling references, no resurrected records.
      const restarted = ctx.ws.coreModule.createAppCore({
        userDataDir,
        fixtureDir: ctx.ws.fixturesDir
      });
      await restarted.init();
      const restartedList = await restarted.listEntries();
      H.assertEqual(restartedList.length, 20, 'after deleting two added entries, seed count returns to 20');
      H.assert(
        !restartedList.some((entry) => entry.id === imageResult.entry.id || entry.id === textResult.entry.id),
        'restarted app must not resurrect deleted entries'
      );
      H.assert(!fs.existsSync(thumbAbs), 'deleted thumbnail must stay gone after restart');
      const rawRestarted = H.readRawIndex(userDataDir);
      for (const entry of rawRestarted.entries) {
        if (!entry.thumbnail) continue;
        H.assert(
          fs.existsSync(H.thumbnailAbs(userDataDir, entry.thumbnail)),
          `restarted index entry ${entry.id} references a missing thumbnail`
        );
      }
      H.assertNoOrphanThumbnails(userDataDir, 'restart after delete must not leave orphan thumbnails');

      return {
        deletedId: imageResult.entry.id,
        deletedThumbnail: rawImage.thumbnail,
        remainingCount: restartedList.length,
        thumbnailFilesAfterRestart: H.listThumbnailFiles(userDataDir).length
      };
    }
  },
  {
    id: 'bug3.startup_sweep_and_dangling_repair',
    category: 'bug3_thumbnail_lifecycle',
    title: '启动时清理孤儿缩略图并修复缺失文件的悬空引用',
    async run(ctx) {
      const { core, userDataDir } = await H.createCore(ctx);
      const rawBefore = H.readRawIndex(userDataDir);
      const seed13 = rawBefore.entries.find((entry) => entry.id === 'seed-13');
      H.assert(seed13 && seed13.thumbnail, 'seed-13 must have a thumbnail before simulation');
      const seed13ThumbAbs = H.thumbnailAbs(userDataDir, seed13.thumbnail);
      H.assert(fs.existsSync(seed13ThumbAbs), 'seed-13 thumbnail must exist initially');

      const orphanName = `orphan-${H.uniqueToken('file')}.png`;
      const orphanPath = path.join(userDataDir, 'thumbnails', orphanName);
      fs.copyFileSync(seed13ThumbAbs, orphanPath);
      fs.unlinkSync(seed13ThumbAbs); // simulate dangling index reference

      const restarted = ctx.ws.coreModule.createAppCore({
        userDataDir,
        fixtureDir: ctx.ws.fixturesDir
      });
      await restarted.init();

      H.assert(!fs.existsSync(orphanPath), 'startup must sweep unreferenced orphan thumbnail files');
      const rawAfter = H.readRawIndex(userDataDir);
      const seed13After = rawAfter.entries.find((entry) => entry.id === 'seed-13');
      H.assert(seed13After, 'seed-13 entry itself must remain');
      H.assert(
        !seed13After.thumbnail,
        'entry referencing a missing thumbnail must have its dangling reference cleared'
      );
      const listed = await restarted.listEntries();
      const listedSeed13 = listed.find((entry) => entry.id === 'seed-13');
      H.assert(listedSeed13 && !listedSeed13.thumbnailDataUrl, 'cleared reference must not produce thumbnailDataUrl');
      H.assertEqual(listed.length, 20, 'entry count must remain 20 after repair');
      for (const entry of rawAfter.entries) {
        if (!entry.thumbnail) continue;
        H.assert(
          fs.existsSync(H.thumbnailAbs(userDataDir, entry.thumbnail)),
          `repaired entry ${entry.id} still references a missing file`
        );
      }
      H.assertNoOrphanThumbnails(userDataDir, 'startup sweep must remove all orphans');

      return {
        orphanRemoved: !fs.existsSync(orphanPath),
        seed13ThumbnailAfterRepair: seed13After.thumbnail,
        entryCount: listed.length
      };
    }
  },
  {
    id: 'bug3.delete_rollback_on_unlink_failure',
    category: 'bug3_thumbnail_lifecycle',
    title: '缩略图无法移除时删除操作失败并保持索引与文件一致',
    async run(ctx) {
      const { core, userDataDir } = await H.createCore(ctx);
      const imageResult = await core.ingestClipboard({
        type: 'image',
        kind: 'image',
        text: '事务回滚校验图片片段',
        imageBase64: H.TINY_PNG_BASE64,
        source: 'poll'
      });
      const rawBefore = H.readRawIndex(userDataDir);
      const rawImage = rawBefore.entries.find((entry) => entry.id === imageResult.entry.id);
      const thumbAbs = H.thumbnailAbs(userDataDir, rawImage.thumbnail);
      const before = fs.readFileSync(thumbAbs);
      const restore = [];
      const injected = [];
      function intercept(api, method) {
        const original = api[method];
        restore.push(() => { api[method] = original; });
        api[method] = function (file, ...args) {
          if (typeof file === 'string' && path.resolve(file) === path.resolve(thumbAbs)) {
            injected.push(method);
            const err = Object.assign(new Error(`EACCES: ${method} denied`), { code: 'EACCES', path: file });
            if (api === fs.promises) return Promise.reject(err);
            throw err;
          }
          return original.call(this, file, ...args);
        };
      }
      let rejected = false;
      let errorMessage = '';
      try {
        for (const method of ['renameSync', 'unlinkSync', 'rmSync']) intercept(fs, method);
        for (const method of ['rename', 'unlink', 'rm']) intercept(fs.promises, method);
        await core.deleteEntry(imageResult.entry.id);
      } catch (err) {
        rejected = true;
        errorMessage = err && err.message ? err.message : String(err);
      } finally {
        for (const undo of restore.reverse()) undo();
      }
      H.assert(injected.length > 0, 'target thumbnail removal must hit EACCES');
      H.assert(fs.readFileSync(thumbAbs).equals(before), 'thumbnail bytes unchanged');
      H.assert(rejected, 'deleteEntry must fail when the thumbnail file cannot be removed');

      const rawAfter = H.readRawIndex(userDataDir);
      H.assert(
        rawAfter.entries.some((entry) => entry.id === imageResult.entry.id && entry.thumbnail === rawImage.thumbnail && entry.content === rawImage.content),
        'failed delete must leave the index record intact'
      );
      H.assert(fs.existsSync(thumbAbs), 'failed delete must leave the thumbnail file intact');
      const listed = await core.listEntries();
      const kept = listed.find((entry) => entry.id === imageResult.entry.id);
      H.assert(kept && kept.thumbnailDataUrl, 'entry must remain readable after failed delete');

      const restarted = ctx.ws.coreModule.createAppCore({
        userDataDir,
        fixtureDir: ctx.ws.fixturesDir
      });
      await restarted.init();
      const restartedList = await restarted.listEntries();
      H.assert(
        restartedList.some((entry) => entry.id === imageResult.entry.id),
        'restart after failed delete must keep the entry'
      );
      H.assertNoOrphanThumbnails(userDataDir, 'failed delete must not create orphan files');

      return {
        injected, rejected,
        errorMessage,
        entryStillPresent: true,
        thumbnailStillPresent: true
      };
    }
  }
];
