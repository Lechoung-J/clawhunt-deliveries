#!/usr/bin/env node
'use strict';

/**
 * 生成 500 条导出压测夹具 tickets-500.json（结果完全确定，可重复生成）。
 */

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const outPath = path.join(root, 'fixtures', 'tickets-500.json');

const STATUSES = ['open', 'in_progress', 'archived'];
const PRIORITIES = ['low', 'normal', 'high'];

function pad4(n) {
  return String(n).padStart(4, '0');
}

function main() {
  const tickets = [];
  const baseTime = Date.parse('2025-02-01T08:00:00.000Z');
  for (let i = 1; i <= 500; i++) {
    const id = `EXP-${pad4(i)}`;
    const status = STATUSES[(i - 1) % STATUSES.length];
    const createdAt = new Date(baseTime + i * 60000).toISOString();
    const updatedAt = new Date(baseTime + i * 60000 + 30000).toISOString();
    tickets.push({
      id,
      title: `归档压测工单 #${pad4(i)}`,
      description: `离线批量导出压测样例数据 #${pad4(i)}，仅用于本地性能与取消流程验证。`,
      status,
      priority: PRIORITIES[(i - 1) % PRIORITIES.length],
      assignee: '归档批处理',
      version: 1,
      archived_at: status === 'archived' ? updatedAt : null,
      created_at: createdAt,
      updated_at: updatedAt,
      attachments: i % 5 === 0
        ? [{
            id: `ATT-EXP-${pad4(i)}`,
            filename: `压测附件-${pad4(i)}.txt`,
            size_bytes: 512 + i,
            sha256: `exp-fixture-${pad4(i)}`.padEnd(64, '0').slice(0, 64),
            verified: 0,
            created_at: createdAt
          }]
        : []
    });
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify({
    generatedBy: 'scripts/generate-fixtures.js',
    count: tickets.length,
    tickets
  }, null, 2) + '\n', 'utf8');
  console.log(`[generate-fixtures] wrote ${path.relative(root, outPath)} (${tickets.length} tickets)`);
}

main();
