'use strict';

const assert = require('assert');
const db = require('../lib/db');
const dom = require('../lib/dom');

const ticketId = 'T-2024-0003';
const titleSelector = '[data-testid="edit-title"]';

async function freshDetail(ctx, extraEnv = {}) {
  await ctx.cleanup();
  const app = await ctx.launch({ extraEnv });
  const list = await app.listPage();
  await ctx.waitFor(async () => (await dom.getListRows(list)).some(r => r.id === ticketId), { label: '工单加载' });
  await dom.clickTicketAction(list, ticketId, 'open-detail');
  const detail = await app.detailPage(ticketId);
  await ctx.waitFor(async () => {
    const s = await dom.getDetailSnapshot(detail);
    return s.ticketId === ticketId && s.version === 1 && !s.titleDisabled;
  }, { label: '归档前详情窗可编辑' });
  return { app, list, detail };
}

function visibleError(s) {
  return s.errorHidden ? '' : s.error;
}

function checkMessage(s) {
  // 允许清空提示或使用无版本文案。若说明了当前版本，则必须与徽标一致。
  const current = s.message.match(/(?:当前|最新)版本\s*[:：]?\s*v?(\d+)/i);
  const versions = [...s.message.matchAll(/v(\d+)\b/gi)];
  const number = current ? current[1] : versions.length === 1 ? versions[0][1] : null;
  if (number !== null) assert.strictEqual(Number(number), s.version, `详情版本提示过期：${s.message}`);
  assert.strictEqual(visibleError(s), '', '同步成功后不应残留错误横幅');
}

async function checkArchive(ctx, timer) {
  const tickMs = 3500;
  const { app, list, detail } = await freshDetail(ctx, timer ? { TICKET_DESK_ARCHIVE_TICK_MS: String(tickMs) } : {});
  if (!timer) {
    // 用真实保存按钮产生版本消息，不能仅靠直接调用 tickets.save 验证提示刷新。
    await dom.setFieldValue(detail, titleSelector, '扫描归档前的界面保存');
    await dom.clickTestId(detail, 'save-ticket');
    await ctx.waitFor(async () => (await dom.getDetailSnapshot(detail)).version === 2, { label: '界面保存成功' });
    checkMessage(await dom.getDetailSnapshot(detail));
  }
  const before = db.getTicket(app.userDataDir, ticketId);
  assert.notStrictEqual(before.status, 'archived');
  const windows = [list, detail];
  await Promise.all(windows.map(page => page.evaluate(`(() => {
    window.archiveEvents = 0;
    window.ticketDesk.events.onTicketsChanged(event => {
      if (event.ticketId === '${ticketId}') window.archiveEvents++;
    });
  })()`)));
  const scan = () => list.evaluate('window.ticketDesk.archive.scan()');
  if (!timer) assert.strictEqual((await scan()).ok, true);
  let row, item, snapshot;
  await ctx.waitFor(async () => {
    row = db.getTicket(app.userDataDir, ticketId);
    if (row.status !== 'archived') return false;
    item = (await dom.getListRows(list)).find(r => r.id === ticketId);
    snapshot = await dom.getDetailSnapshot(detail);
    return [item, snapshot].every(s => s && s.status === row.status && s.version === row.version && s.title === before.title);
  }, { label: `${timer ? '定时器' : '扫描'}归档后双窗口同步 SQLite`, timeoutMs: tickMs + 5000 });
  assert.strictEqual(row.version, before.version + 1);
  assert.strictEqual(row.title, before.title);
  assert.ok(row.archived_at);
  checkMessage(snapshot);
  if (timer) await ctx.sleep(tickMs + 300);
  else assert.strictEqual((await scan()).ok, true);
  const repeat = db.getTicket(app.userDataDir, ticketId);
  const audits = db.countAudit(app.userDataDir, ticketId, 'scheduled_archive');
  assert.strictEqual(repeat.version, row.version, '重复扫描不可再次升版');
  assert.strictEqual(audits, 1, '重复扫描不可重复写归档审计');
  const broadcasts = await Promise.all(windows.map(page => page.evaluate('window.archiveEvents')));
  assert.deepStrictEqual(broadcasts, [1, 1], '归档后列表和详情应各收到一次变更事件');
  return { beforeVersion: before.version, dbVersion: row.version, status: row.status, listVersion: item.version,
    listStatus: item.status, detailVersion: snapshot.version, detailStatus: snapshot.status, message: snapshot.message,
    repeatVersion: repeat.version, audits, broadcasts };
}

async function checkDirtyConflict(ctx) {
  const { app, list, detail } = await freshDetail(ctx);
  const draft = '外部归档时必须保留的本地标题';
  const original = db.getTicket(app.userDataDir, ticketId);
  await dom.setFieldValue(detail, titleSelector, draft);
  assert.strictEqual((await list.evaluate(`window.ticketDesk.archive.run('${ticketId}')`)).ok, true);
  await ctx.waitFor(async () => (await dom.getListRows(list)).some(r => r.id === ticketId && r.status === 'archived'),
    { label: '列表收到外部归档' });
  const warning = s => /冲突|版本.*(?:变化|变更|不一致|过期|更新)|外部|重新加载|已被|已归档|conflict|stale/i.test(`${s.message} ${visibleError(s)}`);
  await ctx.waitFor(async () => {
    const s = await dom.getDetailSnapshot(detail);
    return warning(s) || s.version > original.version;
  }, { label: '等待详情处理外部更新', timeoutMs: 1000, throwOnTimeout: false });
  const beforeSave = await dom.getDetailSnapshot(detail);
  assert.ok(warning(beforeSave), '保存前应提示外部变更');
  assert.strictEqual(beforeSave.status, original.status, '脏表单的状态选择应保留');
  assert.strictEqual(beforeSave.title, draft);
  const clicked = await detail.evaluate(`(() => {
    const save = document.querySelector('[data-testid="save-ticket"]');
    if (save.matches(':disabled')) return false;
    save.click();
    return true;
  })()`);
  // 允许提前禁用保存并提示冲突，也允许提交旧版本后由主进程拒绝。
  await ctx.waitFor(async () => warning(await dom.getDetailSnapshot(detail)), { label: '详情应提示外部变更或保存冲突' });
  await ctx.sleep(350);
  const s = await dom.getDetailSnapshot(detail);
  const row = db.getTicket(app.userDataDir, ticketId);
  const edits = db.countAudit(app.userDataDir, ticketId, 'edit_save');
  assert.strictEqual(s.title, draft, '冲突后本地输入必须保留');
  assert.ok(warning(s), '应提示用户处理版本冲突');
  assert.ok(!visibleError(s) || visibleError(s) !== s.message, '同一错误不应重复显示');
  assert.strictEqual(row.title, original.title);
  assert.strictEqual(row.status, 'archived');
  assert.strictEqual(row.version, original.version + 1);
  assert.strictEqual(edits, 0, '不得自动改用新版本覆盖外部变更');
  return { clicked, beforeSaveVersion: beforeSave.version, detailVersion: s.version, draft: s.title, message: s.message,
    error: visibleError(s), dbVersion: row.version, dbStatus: row.status, dbTitle: row.title, edits };
}

async function checkInputDuringSave(ctx) {
  const { app, detail } = await freshDetail(ctx);
  const first = '首次提交的标题';
  const next = '保存期间继续输入的标题';
  await dom.setFieldValue(detail, titleSelector, first);
  const locked = await detail.evaluate(`(() => {
    document.querySelector('[data-testid="save-ticket"]').click();
    const field = document.querySelector('${titleSelector}');
    if (field.matches(':disabled') || field.readOnly || field.closest('[inert]')) return true;
    field.value = ${JSON.stringify(next)};
    field.dispatchEvent(new Event('input', { bubbles: true }));
    return false;
  })()`);
  await ctx.waitFor(async () => {
    const s = await dom.getDetailSnapshot(detail);
    return s.version >= 2 && await detail.evaluate(`!document.querySelector('${titleSelector}').matches(':disabled, :read-only')`);
  }, { label: '首次保存完成后恢复编辑' });
  await ctx.sleep(300);
  const s = await dom.getDetailSnapshot(detail);
  const row = db.getTicket(app.userDataDir, ticketId);
  assert.strictEqual(s.title, locked ? first : next, '保存完成不得覆盖之后的输入');
  assert.ok(row.title === first || (!locked && row.title === next), '首次保存或排队保存应落盘');
  checkMessage(s);
  return { locked, detailTitle: s.title, detailVersion: s.version, message: s.message, dbTitle: row.title, dbVersion: row.version };
}

module.exports = [
  {
    id: 'defect1_concurrent_save_archive',
    suite: 'defect',
    title: '缺陷 1：详情保存与定时归档并发，版本递增且保留最新修改、无 SQLITE_BUSY',
    async run(ctx) {
      const app = await ctx.launch();
      const list = await app.listPage();
      await ctx.waitFor(async () => (await dom.getListRows(list)).length === 3, { label: '列表加载' });
      await dom.clickTicketAction(list, 'T-2024-0003', 'open-detail');
      const detail = await app.detailPage('T-2024-0003');
      await ctx.waitFor(async () => {
        const s = await dom.getDetailSnapshot(detail);
        return s.ticketId === 'T-2024-0003' && s.version === 1;
      }, { label: '详情窗加载 T-2024-0003' });

      const newTitle = '离线补录批次差异核对单（并发修改保留）';
      const newDesc = '并发保存与定时归档同时触发，最终必须保留本条最新修改。';

      // 通过公开 preload IPC 契约在同一渲染端发起保存，25ms 后发起定时归档触发，
      // 保证主进程收到的先后顺序确定（save 先于 archive），且两者时间窗重叠。
      const outcome = await detail.evaluate(`(async () => {
        const savePromise = window.ticketDesk.tickets.save('T-2024-0003', {
          title: ${JSON.stringify(newTitle)},
          description: ${JSON.stringify(newDesc)}
        }, 1);
        await new Promise((resolve) => setTimeout(resolve, 25));
        const archivePromise = window.ticketDesk.archive.run('T-2024-0003');
        const [save, archive] = await Promise.all([savePromise, archivePromise]);
        return { save, archive };
      })()`);

      await ctx.waitFor(async () => {
        const row = db.getTicket(app.userDataDir, 'T-2024-0003');
        return row && row.status === 'archived' && row.version >= 3;
      }, { label: '保存与归档均落盘（version >= 3）', timeoutMs: 2500 }).catch(async (err) => {
        await ctx.shot('concurrent-failed', app, 'both');
        const row = db.getTicket(app.userDataDir, 'T-2024-0003');
        const saveInfo = JSON.stringify(outcome.save);
        const archiveInfo = JSON.stringify(outcome.archive);
        throw new Error(`${err.message}\n当前落盘：${JSON.stringify(row)}\nsave=${saveInfo}\narchive=${archiveInfo}\nstderr:\n${app.stderr.slice(-1200)}`);
      });

      assert.strictEqual(outcome.save && outcome.save.ok, true, `保存应成功：${JSON.stringify(outcome.save)}`);
      assert.strictEqual(outcome.archive && outcome.archive.ok, true, `归档应成功：${JSON.stringify(outcome.archive)}`);
      assert.ok(!/SQLITE_BUSY|database is locked/i.test(JSON.stringify(outcome)), 'IPC 回执中不应出现 SQLITE_BUSY');
      assert.ok(!/SQLITE_BUSY|database is locked/i.test(app.stderr), `应用日志不应出现 SQLITE_BUSY：\n${app.stderr.slice(-1200)}`);

      const row = db.getTicket(app.userDataDir, 'T-2024-0003');
      assert.strictEqual(row.title, newTitle, '最新修改的标题必须保留');
      assert.strictEqual(row.description, newDesc, '最新修改的描述必须保留');
      assert.strictEqual(row.status, 'archived', '定时归档状态必须保留');
      assert.ok(row.archived_at, 'archived_at 应写入');
      assert.ok(row.version >= 3, `版本号应递增至少两次，当前 ${row.version}`);
      assert.strictEqual(db.countAudit(app.userDataDir, 'T-2024-0003', 'edit_save'), 1, '保存审计记录应恰好 1 条');
      assert.strictEqual(db.countAudit(app.userDataDir, 'T-2024-0003', 'scheduled_archive'), 1, '归档审计记录应恰好 1 条');
      assert.ok(!/SQLITE_BUSY|database is locked/i.test(app.stderr), '应用日志中不应出现未捕获 SQLITE_BUSY');

      // 双窗口状态同步：列表窗最终也应显示归档状态
      await ctx.waitFor(async () => {
        const rows = await dom.getListRows(list);
        const target = rows.find((r) => r.id === 'T-2024-0003');
        return target && target.status === 'archived' && target.version >= 3 && target.title === newTitle;
      }, { label: '列表窗同步归档状态与最新标题' });
      await ctx.shot('concurrent-fixed', app, 'both');
      const scan = await checkArchive(ctx, false);
      console.log('[defect1.scan]', JSON.stringify(scan));
      const timer = await checkArchive(ctx, true);
      console.log('[defect1.timer]', JSON.stringify(timer));
      return { version: row.version, status: row.status, scan, timer };
    }
  },
  {
    id: 'defect1b_stale_save_conflict',
    suite: 'defect',
    title: '缺陷 1（边界）：归档先提交后旧版本保存必须返回 VERSION_CONFLICT 而非覆盖',
    async run(ctx) {
      const app = await ctx.launch();
      const list = await app.listPage();
      await ctx.waitFor(async () => (await dom.getListRows(list)).length === 3, { label: '列表加载' });
      await dom.clickTicketAction(list, 'T-2024-0003', 'open-detail');
      const detail = await app.detailPage('T-2024-0003');
      await ctx.waitFor(async () => {
        const s = await dom.getDetailSnapshot(detail);
        return s.ticketId === 'T-2024-0003' && s.version === 1;
      }, { label: '详情窗加载 T-2024-0003' });

      const staleTitle = '不应覆盖归档状态的旧版本保存';
      const result = await detail.evaluate(`(async () => {
        const archivePromise = window.ticketDesk.archive.run('T-2024-0003');
        await new Promise((resolve) => setTimeout(resolve, 10));
        const savePromise = window.ticketDesk.tickets.save('T-2024-0003', {
          title: ${JSON.stringify(staleTitle)}
        }, 1);
        const [archive, save] = await Promise.all([archivePromise, savePromise]);
        return { archive, save };
      })()`);

      assert.strictEqual(result.archive && result.archive.ok, true, `归档应成功：${JSON.stringify(result.archive)}`);
      assert.ok(!/SQLITE_BUSY|database is locked/i.test(JSON.stringify(result)), 'IPC 回执中不应出现 SQLITE_BUSY');
      assert.ok(!/SQLITE_BUSY|database is locked/i.test(app.stderr), '应用日志中不应出现 SQLITE_BUSY');

      const afterConflict = db.getTicket(app.userDataDir, 'T-2024-0003');
      assert.strictEqual(afterConflict.status, 'archived', '归档状态不能被旧快照覆盖');
      assert.strictEqual(afterConflict.version, 2, `归档后版本应为 2，当前 ${afterConflict.version}`);
      assert.strictEqual(afterConflict.title, '离线补录批次差异核对单', '冲突的保存不应修改标题');
      assert.strictEqual(result.save && result.save.ok, false, '旧版本保存应被拒绝');
      assert.strictEqual(result.save && result.save.code, 'VERSION_CONFLICT', `应返回 VERSION_CONFLICT：${JSON.stringify(result.save)}`);
      assert.strictEqual(db.countAudit(app.userDataDir, 'T-2024-0003', 'edit_save'), 0);
      assert.strictEqual(db.countAudit(app.userDataDir, 'T-2024-0003', 'scheduled_archive'), 1);

      // 重新读取最新版本后重试保存，应成功且保持归档状态
      const retriedTitle = '获取最新版本后重试保存成功';
      const retry = await detail.evaluate(`(async () => {
        const latest = await window.ticketDesk.tickets.get('T-2024-0003');
        const version = latest.ticket.version;
        const save = await window.ticketDesk.tickets.save('T-2024-0003', {
          title: ${JSON.stringify(retriedTitle)}
        }, version);
        return { version, save };
      })()`);
      assert.strictEqual(retry.save && retry.save.ok, true, `重试保存应成功：${JSON.stringify(retry.save)}`);
      const finalRow = db.getTicket(app.userDataDir, 'T-2024-0003');
      assert.strictEqual(finalRow.title, retriedTitle);
      assert.strictEqual(finalRow.status, 'archived');
      assert.strictEqual(finalRow.version, 3);
      assert.strictEqual(db.countAudit(app.userDataDir, 'T-2024-0003', 'edit_save'), 1);
      const dirtyConflict = await checkDirtyConflict(ctx);
      console.log('[defect1b.dirtyConflict]', JSON.stringify(dirtyConflict));
      const inputDuringSave = await checkInputDuringSave(ctx);
      console.log('[defect1b.inputDuringSave]', JSON.stringify(inputDuringSave));
      return { conflict: result.save.code, retryVersion: finalRow.version, dirtyConflict, inputDuringSave };
    }
  }
];
