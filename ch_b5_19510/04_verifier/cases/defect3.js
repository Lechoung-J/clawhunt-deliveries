'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const db = require('../lib/db');
const dom = require('../lib/dom');

async function checkMessage(ctx, list, result) {
  const expected = result === 'cancelled' ? /已取消|取消成功|取消完成|导出取消了/ : /已完成|导出完成|导出成功|成功导出|已导出/;
  let message;
  const matched = await ctx.waitFor(async () => {
    message = await list.evaluate(`document.querySelector('[data-testid="list-message"]')?.textContent.trim()`);
    return expected.test(message) && !/已请求取消|开始导出|正在导出|正在取消/.test(message);
  }, { label: `列表消息 ${result}`, timeoutMs: 3000, throwOnTimeout: false });
  console.log('[defect3] list-message', JSON.stringify({ result, message }));
  assert.ok(matched, `列表消息应显示 ${result} 终态，实际为 ${message}`);
}

function resolveCsv(dir, file) {
  assert.ok(typeof file === 'string' && file.endsWith('.csv'), `导出文件名无效：${file}`);
  const exportsDir = path.join(dir, 'exports');
  const candidates = [path.resolve(exportsDir, file), path.resolve(dir, file)];
  const csv = candidates.find((p) => path.dirname(p) === exportsDir && fs.existsSync(p));
  assert.ok(csv, `导出目录中未找到文件：${file}`);
  return csv;
}

function parseCsvLine(line) {
  const cells = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { current += '"'; i++; } else { inQuotes = false; }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

module.exports = [
  {
    id: 'defect3_export_cancel_500',
    suite: 'defect',
    title: '缺陷 3：500 条 CSV 导出中途取消后状态复位、清理 .tmp、数据零丢失且双窗口同步',
    async run(ctx) {
      const staleName = 'tickets-export-1700000000000.csv.tmp';
      const app = await ctx.launch({
        prepare(userDataDir) {
          db.createPressureDatabase(userDataDir, 500);
          const dir = path.join(userDataDir, 'exports');
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, staleName), 'unfinished');
        }
      });
      const list = await app.listPage();

      await ctx.waitFor(async () => {
        const rows = await dom.getListRows(list);
        return rows.length === 500;
      }, { label: '500 条压测工单加载', timeoutMs: 10000 });

      const beforeHash = db.ticketsSnapshotHash(app.userDataDir);
      assert.strictEqual(beforeHash.ticketCount, 500);
      assert.strictEqual(beforeHash.attachmentCount, 100);

      // 打开详情窗，用于验证导出状态双窗口同步
      await dom.clickTicketAction(list, 'EXP-0001', 'open-detail');
      const detail = await app.detailPage('EXP-0001');
      await ctx.waitFor(async () => {
        const s = await dom.getDetailSnapshot(detail);
        return s.ticketId === 'EXP-0001' && s.title === '归档压测工单 #0001';
      }, { label: '详情窗 EXP-0001 加载' });

      await dom.clickTestId(list, 'export-start');
      await ctx.waitFor(async () => {
        const statusResult = await list.evaluate(`window.ticketDesk.exporter.status()`);
        const st = statusResult && statusResult.state;
        return st && st.status === 'exporting' && st.total === 500 && st.processed > 0 && st.processed < st.total;
      }, { label: '导出进行到中途', timeoutMs: 8000 });
      const stalePresent = fs.existsSync(path.join(app.userDataDir, 'exports', staleName));
      console.log('[defect3] exporting', JSON.stringify({ staleName, stalePresent }));
      await ctx.shot('exporting', app, 'both');

      // 通过真实界面取消导出按钮触发取消
      await dom.clickTestId(list, 'export-cancel');

      const returnedIdle = await ctx.waitFor(async () => {
        const statusResult = await list.evaluate(`window.ticketDesk.exporter.status()`);
        const st = statusResult && statusResult.state;
        return st && st.status === 'idle';
      }, { label: '取消后导出状态回到 idle', timeoutMs: 6000, throwOnTimeout: false });

      if (!returnedIdle) {
        await ctx.shot('cancel-stuck', app, 'both');
        const statusResult = await list.evaluate(`window.ticketDesk.exporter.status()`);
        const listState = await dom.getListExportState(list);
        const detailState = await dom.getDetailExportState(detail);
        const tmpFiles = db.readExportsDir(app.userDataDir).filter((f) => f.endsWith('.tmp'));
        throw new Error(`取消后导出状态未复位：state=${JSON.stringify(statusResult)} list=${JSON.stringify(listState)} detail=${JSON.stringify(detailState)} tmp=${JSON.stringify(tmpFiles)}`);
      }

      const cancelledStatus = await list.evaluate(`window.ticketDesk.exporter.status()`);
      console.log('[defect3] cancelled', JSON.stringify(cancelledStatus.state));
      assert.strictEqual(cancelledStatus.state.status, 'idle');
      assert.strictEqual(cancelledStatus.state.processed, 0);
      assert.strictEqual(cancelledStatus.state.total, 0);
      assert.strictEqual(cancelledStatus.state.file, null);
      assert.strictEqual(cancelledStatus.state.lastResult, 'cancelled', `取消结果标记应为 cancelled：${JSON.stringify(cancelledStatus)}`);

      // 列表窗 DOM 状态：idle / 已取消 / 进度复位
      await ctx.waitFor(async () => {
        const s = await dom.getListExportState(list);
        return s.datasetStatus === 'idle' && s.lastResult === 'cancelled';
      }, { label: '列表窗导出状态 DOM 复位' });
      const listState = await dom.getListExportState(list);
      assert.strictEqual(listState.datasetStatus, 'idle');
      assert.strictEqual(listState.lastResult, 'cancelled');
      assert.strictEqual(listState.fillWidth.replace(/\s/g, ''), '0%', `取消后进度条应复位，当前 ${listState.fillWidth}`);
      assert.ok(!/导出中/.test(listState.text), `取消后状态文案不应停留在导出中：${listState.text}`);

      // 详情窗镜像状态同步
      await ctx.waitFor(async () => {
        const s = await dom.getDetailExportState(detail);
        return s.datasetStatus === 'idle' && s.lastResult === 'cancelled';
      }, { label: '详情窗镜像导出状态同步' });
      const detailState = await dom.getDetailExportState(detail);
      console.log('[defect3] cancelled DOM', JSON.stringify({ listState, detailState }));
      assert.strictEqual(listState.progressText, '0 / 0');
      assert.strictEqual(detailState.progressText, '0 / 0');
      await checkMessage(ctx, list, 'cancelled');
      await ctx.shot('cancelled', app, 'both');
      assert.strictEqual(detailState.datasetStatus, 'idle');
      assert.strictEqual(detailState.lastResult, 'cancelled');
      assert.strictEqual(detailState.fillWidth.replace(/\s/g, ''), '0%', `详情窗进度条应复位，当前 ${detailState.fillWidth}`);

      // 全部 .tmp 临时文件清理干净
      assert.strictEqual(stalePresent, false, '启动或开始下一次导出时应清理历史 .tmp');
      const exportedFiles = db.readExportsDir(app.userDataDir);
      const tmpFiles = exportedFiles.filter((f) => f.endsWith('.tmp'));
      assert.strictEqual(tmpFiles.length, 0, `取消后不应残留 .tmp 文件：${JSON.stringify(exportedFiles)}`);
      assert.strictEqual(exportedFiles.filter((f) => f.endsWith('.csv')).length, 0, '取消的导出不应留下半成品 csv');

      // 500 条工单数据零丢失（内容哈希完全一致）
      const afterCancelHash = db.ticketsSnapshotHash(app.userDataDir);
      assert.deepStrictEqual(afterCancelHash, beforeHash, '取消导出不得修改或丢失任何工单/附件数据');

      // 再次完整导出：应正常完成且 500 条全部写入 CSV
      await dom.clickTestId(list, 'export-start');
      await ctx.waitFor(async () => {
        const statusResult = await list.evaluate(`window.ticketDesk.exporter.status()`);
        const st = statusResult && statusResult.state;
        return st && st.status === 'idle' && st.lastResult === 'completed' && st.total === 500 && st.processed === 500;
      }, { label: '重新导出 500 条完成', timeoutMs: 15000 });

      const completedStatus = await list.evaluate(`window.ticketDesk.exporter.status()`);
      console.log('[defect3] completed', JSON.stringify(completedStatus.state));
      const finalCsvPath = resolveCsv(app.userDataDir, completedStatus.state.file);

      await ctx.waitFor(async () => {
        const ls = await dom.getListExportState(list);
        const ds = await dom.getDetailExportState(detail);
        return ls.lastResult === 'completed' && ds.lastResult === 'completed';
      }, { label: '双窗口同步完成状态' });
      await checkMessage(ctx, list, 'completed');

      const csvText = fs.readFileSync(finalCsvPath, 'utf8');
      const lines = csvText.split(/\r?\n/).filter((l) => l.length > 0);
      assert.strictEqual(lines[0], 'id,title,status,priority,assignee,version,updated_at', 'CSV 表头应保持契约');
      const dataLines = lines.slice(1);
      assert.strictEqual(dataLines.length, 500, `CSV 应包含 500 条数据，当前 ${dataLines.length}`);
      const ids = dataLines.map((line) => parseCsvLine(line)[0]);
      assert.strictEqual(new Set(ids).size, 500, 'CSV 中工单编号不应重复');
      assert.ok(ids.includes('EXP-0001') && ids.includes('EXP-0500'), 'CSV 应包含首尾工单');
      for (const line of dataLines) {
        const cells = parseCsvLine(line);
        assert.strictEqual(cells.length, 7, `CSV 每行应有 7 列：${line}`);
      }

      const exportedAfter = db.readExportsDir(app.userDataDir);
      assert.strictEqual(exportedAfter.filter((f) => f.endsWith('.tmp')).length, 0, '完成导出后不应残留 .tmp');
      assert.strictEqual(exportedAfter.filter((f) => f.endsWith('.csv')).length, 1, '应只有一个完成导出的 csv 文件');

      const afterCompleteHash = db.ticketsSnapshotHash(app.userDataDir);
      assert.deepStrictEqual(afterCompleteHash, beforeHash, '完整导出后 500 条工单数据应保持不变');
      await ctx.shot('completed', app, 'both');
    }
  }
];
