'use strict';

const assert = require('assert');
const { DatabaseSync } = require('node:sqlite');
const db = require('../lib/db');
const dom = require('../lib/dom');

async function checkStartupCleanup(ctx) {
  let before;
  let persisted;
  const counts = (dir) => ({ locks: db.getDraftLocks(dir).length, buffers: db.getDraftBuffers(dir).length });
  const app = await ctx.launch({
    prepare(dir) {
      const sql = new DatabaseSync(db.createPressureDatabase(dir, 2));
      try {
        const stale = '2025-02-02T10:00:00.000Z';
        sql.prepare('INSERT INTO draft_locks(ticket_id, window_id, acquired_at) VALUES (?, ?, ?)').run('EXP-0001', 9876, stale);
        sql.prepare('INSERT INTO draft_buffers(ticket_id, window_id, payload, updated_at) VALUES (?, ?, ?, ?)')
          .run('EXP-0001', 9876, JSON.stringify({ title: '上次会话未保存' }), stale);
      } finally {
        sql.close();
      }
      before = counts(dir);
      persisted = db.getTicket(dir, 'EXP-0001');
      assert.deepStrictEqual(before, { locks: 1, buffers: 1 });
    }
  });
  const list = await app.listPage();
  await ctx.waitFor(async () => (await dom.getListRows(list)).length === 2, { label: '载入上次会话的工单' });
  // 在首次 openDetail 前检查，避免按需清理掩盖启动清理缺失。
  await ctx.waitFor(() => {
    const { locks, buffers } = counts(app.userDataDir);
    return locks === 0 && buffers === 0;
  }, { label: '启动清理', timeoutMs: 3000, throwOnTimeout: false });
  const after = counts(app.userDataDir);
  console.log('[defect2] startup', JSON.stringify({ before, after }));
  assert.deepStrictEqual(after, { locks: 0, buffers: 0 }, `启动后仍有陈旧锁或草稿：${JSON.stringify(after)}`);
  await dom.clickTicketAction(list, persisted.id, 'open-detail');
  const detail = await app.detailPage(persisted.id);
  await ctx.waitFor(async () => {
    const s = await dom.getDetailSnapshot(detail);
    return s.ticketId === persisted.id && s.title !== '';
  }, { label: '启动清理后打开原工单' });
  const snapshot = await dom.getDetailSnapshot(detail);
  console.log('[defect2] startup reopened', JSON.stringify(snapshot));
  assertPersistedSnapshot(snapshot, persisted);
  assert.strictEqual(snapshot.titleDisabled, false, '启动清理后应能继续编辑');
}

function assertPersistedSnapshot(snapshot, persisted) {
  for (const field of ['title', 'description', 'status', 'priority', 'assignee', 'version']) {
    assert.strictEqual(snapshot[field], persisted[field], `重开后 ${field} 应与持久化快照一致`);
  }
}

module.exports = [
  {
    id: 'defect2_force_close_draft_lock',
    suite: 'defect',
    title: '缺陷 2：强关/崩溃详情窗后释放草稿锁并恢复已持久化快照',
    async run(ctx) {
      const app = await ctx.launch();
      const list = await app.listPage();
      await ctx.waitFor(async () => (await dom.getListRows(list)).length === 3, { label: '列表加载' });

      // 1. 打开 T-2024-0002 详情窗并输入未保存草稿
      await dom.clickTicketAction(list, 'T-2024-0002', 'open-detail');
      const detail = await app.detailPage('T-2024-0002');
      await ctx.waitFor(async () => {
        const s = await dom.getDetailSnapshot(detail);
        return s.ticketId === 'T-2024-0002' && s.title === '门禁控制器固件回滚核对';
      }, { label: '详情窗加载 T-2024-0002' });

      const dirtyTitle = '未保存的脏草稿标题（崩溃前）';
      await dom.setFieldValue(detail, '[data-testid="edit-title"]', dirtyTitle);
      await ctx.waitFor(() => {
        const drafts = db.getDraftBuffers(app.userDataDir).filter((d) => d.ticket_id === 'T-2024-0002');
        if (drafts.length !== 1) return false;
        try {
          const payload = JSON.parse(drafts[0].payload);
          return payload.title === dirtyTitle;
        } catch (_err) {
          return false;
        }
      }, { label: '草稿缓存已写入 draft_buffers' });
      assert.strictEqual(
        db.getDraftLocks(app.userDataDir).filter((l) => l.ticket_id === 'T-2024-0002').length,
        1,
        '详情窗打开期间应持有草稿锁'
      );

      const owner = db.getDraftLocks(app.userDataDir).find((l) => l.ticket_id === 'T-2024-0002');
      const duplicate = await list.evaluate(`window.ticketDesk.tickets.openDetail('T-2024-0002')`);
      console.log('[defect2] duplicate', JSON.stringify(duplicate));
      assert.strictEqual(duplicate.ok, false);
      assert.strictEqual(duplicate.code, 'TICKET_LOCKED');
      assert.strictEqual(db.getDraftLocks(app.userDataDir).find((l) => l.ticket_id === owner.ticket_id)?.window_id, owner.window_id);
      const buffer = db.getDraftBuffers(app.userDataDir).find((d) => d.ticket_id === owner.ticket_id);
      assert.strictEqual(JSON.parse(buffer.payload).title, dirtyTitle, '重复打开不得清除原窗口的草稿');
      const persisted = db.getTicket(app.userDataDir, owner.ticket_id);

      // 2. 强制模拟渲染进程崩溃（Page.crash），不走关闭按钮与保存流程
      detail.fireAndForget('Page.crash');
      await ctx.sleep(350);
      await ctx.shot('after-crash', app, 'list');

      const lockReleased = await ctx.waitFor(
        () => db.getDraftLocks(app.userDataDir).filter((l) => l.ticket_id === 'T-2024-0002').length === 0,
        { label: '崩溃后草稿锁自动释放', timeoutMs: 3000, throwOnTimeout: false }
      );
      if (!lockReleased) {
        const locks = db.getDraftLocks(app.userDataDir);
        const drafts = db.getDraftBuffers(app.userDataDir);
        throw new Error(`详情窗崩溃后草稿锁未释放：locks=${JSON.stringify(locks)} drafts=${JSON.stringify(drafts)}`);
      }
      await ctx.waitFor(() => {
        return db.getDraftBuffers(app.userDataDir).filter((d) => d.ticket_id === 'T-2024-0002').length === 0;
      }, { label: '崩溃后草稿缓存清理', timeoutMs: 3000 });

      // 3. 立即重新打开同一工单：必须成功、显示已持久化快照（不是脏草稿）
      const reopen = await list.evaluate(`window.ticketDesk.tickets.openDetail('T-2024-0002')`);
      assert.strictEqual(reopen && reopen.ok, true, `重新打开工单应成功：${JSON.stringify(reopen)}`);
      // 优先使用新窗口，也允许原 target 重载恢复。
      let detail2;
      await ctx.waitFor(async () => {
        await app.refreshTargets();
        const targets = app.detailTargets('T-2024-0002');
        const target = targets.find((t) => t.id !== detail.target.id) || targets[0];
        if (!target) return false;
        detail2 = await app.connectTarget(target);
        if (target.id === detail.target.id) await detail2.evaluate('document.readyState', 300);
        const s = await dom.getDetailSnapshot(detail2);
        return s.ticketId === 'T-2024-0002' && s.title !== '';
      }, { label: '重开详情窗加载' });

      const reopenedSnap = await dom.getDetailSnapshot(detail2);
      assert.strictEqual(reopenedSnap.title, '门禁控制器固件回滚核对', '重开应显示上次已持久化标题而不是脏草稿');
      assert.strictEqual(reopenedSnap.status, 'in_progress');
      assert.strictEqual(reopenedSnap.version, 1);
      assert.strictEqual(reopenedSnap.titleDisabled, false, '重开后的编辑控件应可编辑');
      assertPersistedSnapshot(reopenedSnap, persisted);

      const editedTitle = '崩溃恢复后重新编辑并保存';
      await dom.setFieldValue(detail2, '[data-testid="edit-title"]', editedTitle);
      await dom.clickTestId(detail2, 'save-ticket');
      await ctx.waitFor(() => {
        const row = db.getTicket(app.userDataDir, 'T-2024-0002');
        return row.title === editedTitle && row.version === 2;
      }, { label: '重开后可编辑并保存到 v2' });
      assert.strictEqual(db.countAudit(app.userDataDir, 'T-2024-0002', 'edit_save'), 1);
      assert.strictEqual(db.getDraftBuffers(app.userDataDir).filter((d) => d.ticket_id === 'T-2024-0002').length, 0);

      await dom.clickTestId(detail2, 'close-detail');
      await app.waitForTargetGone(
        (t) => t.id === detail2.target.id,
        { label: '详情窗关闭' }
      );
      await ctx.waitFor(() => db.getDraftLocks(app.userDataDir).length === 0, { label: '关闭后草稿锁清空' });

      // 4. 追加验证：不点关闭按钮、直接 window.close() 强关未保存窗口
      await dom.clickTicketAction(list, 'T-2024-0003', 'open-detail');
      const detail3 = await app.detailPage('T-2024-0003');
      await ctx.waitFor(async () => {
        const s = await dom.getDetailSnapshot(detail3);
        return s.ticketId === 'T-2024-0003' && s.title === '离线补录批次差异核对单';
      }, { label: '详情窗加载 T-2024-0003' });
      await dom.setFieldValue(detail3, '[data-testid="edit-title"]', '未保存脏草稿（直接关窗）');
      await ctx.waitFor(() => db.getDraftBuffers(app.userDataDir).some((d) => d.ticket_id === 'T-2024-0003'), {
        label: 'T-2024-0003 草稿写入'
      });
      await detail3.evaluate(`(() => { setTimeout(() => window.close(), 0); return true; })()`).catch(() => {});
      await app.waitForTargetGone(
        (t) => t.type === 'page' && /detail\.html/.test(t.url) && t.url.includes('T-2024-0003'),
        { label: '直接关窗完成', timeoutMs: 5000 }
      );
      await ctx.waitFor(() => {
        const locks = db.getDraftLocks(app.userDataDir).filter((l) => l.ticket_id === 'T-2024-0003');
        const drafts = db.getDraftBuffers(app.userDataDir).filter((d) => d.ticket_id === 'T-2024-0003');
        return locks.length === 0 && drafts.length === 0;
      }, { label: '直接关窗后草稿锁与草稿缓存清空', timeoutMs: 3000 });

      const reopen3 = await list.evaluate(`window.ticketDesk.tickets.openDetail('T-2024-0003')`);
      assert.strictEqual(reopen3 && reopen3.ok, true, `直接关窗后重开应成功：${JSON.stringify(reopen3)}`);
      const detail3b = await app.detailPage('T-2024-0003');
      await ctx.waitFor(async () => {
        const s = await dom.getDetailSnapshot(detail3b);
        return s.ticketId === 'T-2024-0003' && s.title === '离线补录批次差异核对单';
      }, { label: 'T-2024-0003 重开加载' });
      const snap3b = await dom.getDetailSnapshot(detail3b);
      assert.strictEqual(snap3b.title, '离线补录批次差异核对单', '直接关窗后重开应恢复已持久化快照');
      await ctx.shot('reopened-fixed', app, 'both');
      await ctx.cleanup();
      await checkStartupCleanup(ctx);
    }
  }
];
