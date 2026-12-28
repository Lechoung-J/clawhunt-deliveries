'use strict';

const assert = require('assert');
const db = require('../lib/db');
const dom = require('../lib/dom');

module.exports = [
  {
    id: 'defect4_broadcast_dedup_attachment',
    suite: 'defect',
    title: '缺陷 4：详情改状态/核验附件后列表窗广播同步，重开详情窗后 IPC 不重复触发',
    async run(ctx) {
      const app = await ctx.launch();
      const list = await app.listPage();
      await ctx.waitFor(async () => (await dom.getListRows(list)).length === 3, { label: '列表加载' });

      // 第一次打开 T-2024-0002 详情窗
      await dom.clickTicketAction(list, 'T-2024-0002', 'open-detail');
      const detail = await app.detailPage('T-2024-0002');
      await ctx.waitFor(async () => {
        const s = await dom.getDetailSnapshot(detail);
        return s.ticketId === 'T-2024-0002' && s.version === 1 && s.status === 'in_progress';
      }, { label: '详情窗加载 T-2024-0002' });

      // 详情窗修改状态 in_progress -> open
      await dom.setFieldValue(detail, '[data-testid="edit-status"]', 'open');
      await ctx.waitFor(() => {
        const row = db.getTicket(app.userDataDir, 'T-2024-0002');
        return row.status === 'open' && row.version === 2;
      }, { label: '状态更新落盘为 open / v2' });

      assert.strictEqual(db.countAudit(app.userDataDir, 'T-2024-0002', 'status_update'), 1);

      // 列表窗必须实时同步状态与版本（单源真相广播）
      await ctx.waitFor(async () => {
        const rows = await dom.getListRows(list);
        const target = rows.find((r) => r.id === 'T-2024-0002');
        return target && target.status === 'open' && target.version === 2;
      }, { label: '列表窗同步状态 open / v2', timeoutMs: 4000 }).catch(async (err) => {
        await ctx.shot('list-stale', app, 'both');
        const rows = await dom.getListRows(list);
        throw new Error(`${err.message}\n列表 DOM：${JSON.stringify(rows)}`);
      });

      const conflict = await detail.evaluate(`window.ticketDesk.tickets.updateStatus('T-2024-0002', 'archived', 1)`);
      assert.strictEqual(conflict.ok, false);
      assert.strictEqual(conflict.code, 'VERSION_CONFLICT');
      assert.strictEqual(db.getTicket(app.userDataDir, 'T-2024-0002').status, 'open');
      assert.strictEqual(db.countAudit(app.userDataDir, 'T-2024-0002', 'status_update'), 1);

      // 通过详情窗关闭按钮正常关闭（释放草稿锁）
      await dom.clickTestId(detail, 'close-detail');
      await app.waitForTargetGone(
        (t) => t.type === 'page' && /detail\.html/.test(t.url) && t.url.includes('T-2024-0002'),
        { label: '详情窗关闭' }
      );
      await ctx.waitFor(() => db.getDraftLocks(app.userDataDir).length === 0, { label: '关闭后草稿锁释放' });

      // 第二次打开同一工单（初始版本会重复注册详情 IPC 监听）
      await dom.clickTicketAction(list, 'T-2024-0002', 'open-detail');
      const detail2 = await app.detailPage('T-2024-0002');
      await ctx.waitFor(async () => {
        const s = await dom.getDetailSnapshot(detail2);
        return s.ticketId === 'T-2024-0002' && s.version === 2 && s.status === 'open';
      }, { label: '详情窗重新加载 v2' });

      // 第二次改状态 open -> in_progress：必须只执行一次（version 恰好 +1，审计 +1）
      await dom.setFieldValue(detail2, '[data-testid="edit-status"]', 'in_progress');
      await ctx.waitFor(() => {
        const row = db.getTicket(app.userDataDir, 'T-2024-0002');
        return row.status === 'in_progress' && row.version >= 3;
      }, { label: '第二次状态更新落盘' });
      await ctx.sleep(250);

      const afterSecondStatus = db.getTicket(app.userDataDir, 'T-2024-0002');
      assert.strictEqual(afterSecondStatus.status, 'in_progress');
      assert.strictEqual(afterSecondStatus.version, 3, `重开详情窗后改状态应只递增 1 个版本，当前 ${afterSecondStatus.version}`);
      assert.strictEqual(db.countAudit(app.userDataDir, 'T-2024-0002', 'status_update'), 2, '两次状态操作应恰好 2 条审计记录');

      await ctx.waitFor(async () => {
        const rows = await dom.getListRows(list);
        const target = rows.find((r) => r.id === 'T-2024-0002');
        return target && target.status === 'in_progress' && target.version === 3;
      }, { label: '列表窗同步第二次状态与版本 v3' });

      // 附件索引一致性：核验附件只触发一次，列表窗摘要在广播后同步
      const beforeAttach = db.getAttachments(app.userDataDir, 'T-2024-0002');
      assert.strictEqual(beforeAttach.length, 1);
      assert.strictEqual(beforeAttach[0].verified, 0);

      await dom.clickTestId(detail2, 'toggle-attachment');
      await ctx.waitFor(() => {
        const atts = db.getAttachments(app.userDataDir, 'T-2024-0002');
        return atts.length === 1 && atts[0].verified === 1;
      }, { label: '附件核验状态落盘' });
      await ctx.sleep(250);

      assert.strictEqual(db.countAudit(app.userDataDir, 'T-2024-0002', 'attachment_verify'), 1, '附件核验应只执行一次');
      await ctx.waitFor(async () => {
        const rows = await dom.getListRows(list);
        const target = rows.find((r) => r.id === 'T-2024-0002');
        return target && target.attachmentsVerified === 1 && target.attachmentsTotal === 1;
      }, { label: '列表窗同步附件核验摘要 1/1' });

      const detailSnap = await dom.getDetailSnapshot(detail2);
      assert.strictEqual(detailSnap.version, 3);
      assert.ok(detailSnap.attachments.some((a) => a.id === 'ATT-0002-A' && a.verified === true));
      await ctx.shot('synced-fixed', app, 'both');
    }
  }
];
