'use strict';

const assert = require('assert');
const db = require('../lib/db');
const dom = require('../lib/dom');

module.exports = [
  {
    id: 'basic_list_search_shortcuts',
    suite: 'basic',
    title: '基础功能：种子列表读取、搜索筛选与快捷键',
    async run(ctx) {
      const app = await ctx.launch();
      const list = await app.listPage();

      await ctx.waitFor(async () => {
        const rows = await dom.getListRows(list);
        return rows.length === 3;
      }, { label: '3 条种子工单渲染' });

      const rows = await dom.getListRows(list);
      assert.deepStrictEqual(rows.map((r) => r.id), ['T-2024-0001', 'T-2024-0002', 'T-2024-0003']);
      assert.strictEqual(rows[0].title, '北区门禁控制器离线告警复盘');
      assert.strictEqual(rows[0].status, 'archived');
      assert.strictEqual(rows[0].attachmentsTotal, 2);
      assert.strictEqual(rows[0].attachmentsVerified, 2);
      assert.ok(rows[0].relationsText.includes('T-2024-0002'));
      assert.ok(rows[0].relationsText.includes('T-2024-0003'));
      assert.strictEqual(rows[1].status, 'in_progress');
      assert.strictEqual(rows[2].status, 'open');

      const seedTickets = db.listTickets(app.userDataDir);
      assert.strictEqual(seedTickets.length, 3);
      assert.strictEqual(seedTickets[0].version, 2);

      // 搜索过滤
      await dom.setFieldValue(list, '[data-testid="search-input"]', '门禁');
      await ctx.waitFor(async () => (await dom.getListRows(list)).length === 2, { label: '搜索后 2 条工单' });
      const filtered = await dom.getListRows(list);
      assert.deepStrictEqual(filtered.map((r) => r.id), ['T-2024-0001', 'T-2024-0002']);

      // 状态筛选
      await dom.setFieldValue(list, '[data-testid="search-input"]', '');
      await dom.setFieldValue(list, '[data-testid="status-filter"]', 'archived');
      await ctx.waitFor(async () => (await dom.getListRows(list)).length === 1, { label: '筛选已归档 1 条' });
      const archivedRows = await dom.getListRows(list);
      assert.strictEqual(archivedRows[0].id, 'T-2024-0001');
      await dom.setFieldValue(list, '[data-testid="status-filter"]', 'all');
      await ctx.waitFor(async () => (await dom.getListRows(list)).length === 3, { label: '恢复全部 3 条' });

      // 快捷键 Ctrl/Cmd+F 聚焦搜索框
      const modifiers = process.platform === 'darwin' ? 4 : 2;
      await list.send('Input.dispatchKeyEvent', {
        type: 'keyDown', key: 'f', code: 'KeyF', modifiers,
        windowsVirtualKeyCode: 70, nativeVirtualKeyCode: 70
      });
      await list.send('Input.dispatchKeyEvent', {
        type: 'keyUp', key: 'f', code: 'KeyF', modifiers,
        windowsVirtualKeyCode: 70, nativeVirtualKeyCode: 70
      });
      const focusedTestId = await list.evaluate(`document.activeElement && document.activeElement.getAttribute('data-testid')`);
      assert.strictEqual(focusedTestId, 'search-input', 'Ctrl/Cmd+F 应聚焦搜索框');

      await dom.setFieldValue(list, '[data-testid="search-input"]', '复盘');
      await ctx.waitFor(async () => (await dom.getListRows(list)).length === 1, { label: '搜索复盘 1 条' });
      await list.send('Input.dispatchKeyEvent', {
        type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27
      });
      await list.send('Input.dispatchKeyEvent', {
        type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27
      });
      await ctx.waitFor(async () => (await dom.getListRows(list)).length === 3, { label: 'Esc 清空搜索恢复 3 条' });
      const searchValue = await list.evaluate(`document.querySelector('[data-testid="search-input"]').value`);
      assert.strictEqual(searchValue, '');

      // 导出初始状态应为空闲，取消按钮禁用
      const exportState = await dom.getListExportState(list);
      assert.strictEqual(exportState.datasetStatus, 'idle');
      const cancelDisabled = await list.evaluate(`document.querySelector('[data-testid="export-cancel"]').disabled`);
      assert.strictEqual(cancelDisabled, true);
    }
  },
  {
    id: 'basic_history_detail_save',
    suite: 'basic',
    title: '基础功能：读取历史归档工单、附件索引、关联工单与保存落盘',
    async run(ctx) {
      const app = await ctx.launch();
      const list = await app.listPage();
      await ctx.waitFor(async () => (await dom.getListRows(list)).length === 3, { label: '列表加载' });

      // 通过真实界面按钮打开历史已归档工单详情
      await dom.clickTicketAction(list, 'T-2024-0001', 'open-detail');
      const detail = await app.detailPage('T-2024-0001');

      await ctx.waitFor(async () => {
        const snap = await dom.getDetailSnapshot(detail);
        return snap.ticketId === 'T-2024-0001' && snap.title === '北区门禁控制器离线告警复盘';
      }, { label: '详情窗加载历史工单' });

      let snap = await dom.getDetailSnapshot(detail);
      assert.strictEqual(snap.version, 2);
      assert.strictEqual(snap.status, 'archived');
      assert.strictEqual(snap.titleDisabled, false);
      assert.strictEqual(snap.attachments.length, 2);
      assert.ok(snap.attachments.every((a) => a.verified === true), '历史工单附件应均已核验');
      assert.deepStrictEqual(snap.related.sort(), ['T-2024-0002', 'T-2024-0003']);

      const persisted = db.getTicket(app.userDataDir, 'T-2024-0001');
      assert.strictEqual(persisted.title, '北区门禁控制器离线告警复盘');
      assert.strictEqual(persisted.version, 2);
      assert.strictEqual(db.getAttachments(app.userDataDir, 'T-2024-0001').length, 2);

      // 在详情窗修改标题并保存
      const newTitle = '北区门禁控制器离线告警复盘（复核完成）';
      await dom.setFieldValue(detail, '[data-testid="edit-title"]', newTitle);
      await dom.clickTestId(detail, 'save-ticket');

      await ctx.waitFor(async () => {
        const row = db.getTicket(app.userDataDir, 'T-2024-0001');
        return row.title === newTitle && row.version === 3;
      }, { label: '保存后数据库版本升级到 v3' });

      const updated = db.getTicket(app.userDataDir, 'T-2024-0001');
      assert.strictEqual(updated.title, newTitle);
      assert.strictEqual(updated.status, 'archived');
      assert.strictEqual(updated.version, 3);
      assert.strictEqual(db.countAudit(app.userDataDir, 'T-2024-0001', 'edit_save'), 1);
      assert.strictEqual(db.getDraftBuffers(app.userDataDir).filter((d) => d.ticket_id === 'T-2024-0001').length, 0);

      await ctx.waitFor(async () => {
        const s = await dom.getDetailSnapshot(detail);
        return s.version === 3 && s.title === newTitle;
      }, { label: '详情窗版本显示更新' });

      snap = await dom.getDetailSnapshot(detail);
      assert.strictEqual(snap.version, 3);
      assert.strictEqual(snap.title, newTitle);

      // 正常关闭详情窗应释放草稿锁
      await dom.clickTestId(detail, 'close-detail');
      await app.waitForTargetGone(
        (t) => t.type === 'page' && /detail\.html/.test(t.url) && t.url.includes('T-2024-0001'),
        { label: '详情窗关闭' }
      );
      await ctx.waitFor(() => db.getDraftLocks(app.userDataDir).length === 0, { label: '草稿锁释放' });
    }
  }
];
