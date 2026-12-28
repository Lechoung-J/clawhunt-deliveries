'use strict';

const STATUS_LABELS = {
  open: '待处理',
  in_progress: '处理中',
  archived: '已归档'
};

const state = {
  tickets: [],
  search: '',
  statusFilter: 'all',
  exportState: {
    status: 'idle',
    processed: 0,
    total: 0,
    file: null,
    lastResult: null,
    error: null
  }
};

const $ = (testId) => document.querySelector(`[data-testid="${testId}"]`);

const els = {
  search: $('search-input'),
  statusFilter: $('status-filter'),
  archiveScan: $('archive-scan'),
  exportStart: $('export-start'),
  exportCancel: $('export-cancel'),
  exportStatus: $('export-status'),
  exportFile: $('export-file'),
  exportProgressFill: $('export-progress-fill'),
  exportProgressText: $('export-progress-text'),
  ticketCount: $('ticket-count'),
  listMessage: $('list-message'),
  tbody: $('ticket-tbody')
};

function escapeHtml(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function setMessage(text, isError) {
  els.listMessage.textContent = text || '';
  els.listMessage.classList.toggle('error', !!isError);
}

function formatTime(iso) {
  if (!iso) return '—';
  return String(iso).replace('T', ' ').replace(/\.\d+Z$/, 'Z');
}

function getFilteredTickets() {
  const keyword = state.search.trim().toLowerCase();
  return state.tickets.filter((t) => {
    if (state.statusFilter !== 'all' && t.status !== state.statusFilter) return false;
    if (!keyword) return true;
    return [t.id, t.title, t.description, t.assignee]
      .some((field) => String(field || '').toLowerCase().includes(keyword));
  });
}

function renderTickets() {
  const rows = getFilteredTickets();
  els.ticketCount.textContent = rows.length === state.tickets.length
    ? `共 ${state.tickets.length} 条工单`
    : `显示 ${rows.length} / 共 ${state.tickets.length} 条工单`;

  if (rows.length === 0) {
    els.tbody.innerHTML = '<tr class="empty-row"><td colspan="8">没有符合条件的工单</td></tr>';
    return;
  }

  els.tbody.innerHTML = rows.map((t) => {
    const statusLabel = STATUS_LABELS[t.status] || t.status;
    const relations = (t.relations && t.relations.length) ? t.relations.join('、') : '—';
    const attachText = `${t.attachments_verified}/${t.attachments_total}`;
    return `
      <tr data-testid="ticket-row" data-ticket-id="${escapeHtml(t.id)}">
        <td><span class="mono" data-testid="ticket-id">${escapeHtml(t.id)}</span></td>
        <td><div class="ticket-title" data-testid="ticket-title">${escapeHtml(t.title)}</div></td>
        <td><span class="badge" data-testid="ticket-status" data-status="${escapeHtml(t.status)}">${escapeHtml(statusLabel)}</span></td>
        <td data-testid="ticket-version" data-version="${escapeHtml(t.version)}">v${escapeHtml(t.version)}</td>
        <td data-testid="ticket-attachments" data-verified="${escapeHtml(t.attachments_verified)}" data-total="${escapeHtml(t.attachments_total)}">${escapeHtml(attachText)}</td>
        <td><span class="relations" data-testid="ticket-relations">${escapeHtml(relations)}</span></td>
        <td><span class="cell-time" data-testid="ticket-updated">${escapeHtml(formatTime(t.updated_at))}</span></td>
        <td>
          <div class="actions">
            <button type="button" class="btn-small" data-action="open-detail" data-testid="open-detail" data-ticket-id="${escapeHtml(t.id)}">打开详情</button>
            <button type="button" class="btn-small danger" data-action="archive" data-testid="archive-ticket" data-ticket-id="${escapeHtml(t.id)}">立即归档</button>
          </div>
        </td>
      </tr>`;
  }).join('');
}

async function refreshTickets() {
  const result = await window.ticketDesk.tickets.list();
  if (!result || !result.ok) {
    setMessage((result && result.message) || '读取工单列表失败', true);
    return;
  }
  state.tickets = result.tickets || [];
  renderTickets();
}

function applyExportState(exportState) {
  if (!exportState) return;
  state.exportState = { ...state.exportState, ...exportState };
  const s = state.exportState;
  els.exportStatus.dataset.status = s.status || 'idle';
  els.exportStatus.dataset.lastResult = s.lastResult || '';

  let label = '空闲';
  if (s.status === 'exporting') label = '导出中';
  else if (s.lastResult === 'cancelled') label = '已取消';
  else if (s.lastResult === 'completed') label = '已完成';
  else if (s.lastResult === 'failed') label = '失败';
  els.exportStatus.textContent = `状态：${label}`;

  const total = Number(s.total || 0);
  const processed = Number(s.processed || 0);
  let percent = 0;
  if (total > 0 && s.status !== 'idle') percent = Math.min(100, Math.round((processed / total) * 100));
  if (s.status === 'idle' && s.lastResult === 'completed' && total > 0) percent = 100;
  els.exportProgressFill.style.width = percent + '%';
  els.exportProgressText.textContent = `${processed} / ${total}`;

  if (s.file) {
    const name = String(s.file).split(/[\\/]/).pop();
    els.exportFile.textContent = `最近文件：${name}`;
    els.exportFile.title = s.file;
  } else if (s.status === 'exporting') {
    els.exportFile.textContent = '正在写入临时文件…';
    els.exportFile.title = '';
  } else {
    els.exportFile.textContent = s.lastResult === 'cancelled' ? '已取消（临时文件已清理）' : '';
    els.exportFile.title = '';
  }

  const exporting = s.status === 'exporting';
  if (!exporting) {
    if (s.lastResult === 'completed') setMessage(`导出已完成，共 ${processed} 条工单`, false);
    else if (s.lastResult === 'cancelled') setMessage('导出已取消（临时文件已清理）', false);
    else if (s.lastResult === 'failed') setMessage(`导出失败：${s.error || '请重试'}`, true);
  }
  els.exportStart.disabled = exporting;
  els.exportCancel.disabled = !exporting;
}

async function openDetail(ticketId) {
  const result = await window.ticketDesk.tickets.openDetail(ticketId);
  if (!result || !result.ok) {
    setMessage((result && result.message) || `无法打开工单 ${ticketId} 的详情窗口`, true);
    return;
  }
  setMessage(`已打开工单 ${ticketId} 的详情编辑窗口`, false);
}

async function archiveTicket(ticketId) {
  setMessage(`正在归档 ${ticketId}…`, false);
  const result = await window.ticketDesk.archive.run(ticketId);
  if (!result || !result.ok) {
    setMessage((result && result.message) || '归档失败', true);
    return;
  }
  setMessage(result.skipped ? `${ticketId} 已处于归档状态` : `${ticketId} 已归档`, false);
  await refreshTickets();
}

async function archiveScan() {
  setMessage('正在执行定时归档扫描…', false);
  const result = await window.ticketDesk.archive.scan();
  if (!result || !result.ok) {
    setMessage((result && result.message) || '归档扫描失败', true);
    return;
  }
  setMessage('定时归档扫描完成', false);
  await refreshTickets();
}

function bindEvents() {
  els.search.addEventListener('input', () => {
    state.search = els.search.value;
    renderTickets();
  });

  els.statusFilter.addEventListener('change', () => {
    state.statusFilter = els.statusFilter.value;
    renderTickets();
  });

  els.tbody.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const ticketId = button.dataset.ticketId;
    if (button.dataset.action === 'open-detail') {
      openDetail(ticketId);
    } else if (button.dataset.action === 'archive') {
      archiveTicket(ticketId);
    }
  });

  els.archiveScan.addEventListener('click', () => { archiveScan(); });

  els.exportStart.addEventListener('click', async () => {
    setMessage('开始导出全部工单 CSV…', false);
    const result = await window.ticketDesk.exporter.start();
    if (result && result.state) applyExportState(result.state);
    if (!result || (!result.ok && result.state?.lastResult !== 'failed')) {
      setMessage((result && result.message) || '导出启动失败', true);
    }
  });

  els.exportCancel.addEventListener('click', async () => {
    setMessage('已请求取消导出…', false);
    const result = await window.ticketDesk.exporter.cancel();
    if (result && result.state) applyExportState(result.state);
  });

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if ((event.metaKey || event.ctrlKey) && key === 'f') {
      event.preventDefault();
      els.search.focus();
      els.search.select();
      return;
    }
    if (event.key === 'Escape' && document.activeElement === els.search) {
      els.search.value = '';
      state.search = '';
      renderTickets();
      els.search.blur();
      return;
    }
    if (event.altKey && ['1', '2', '3', '4'].includes(event.key)) {
      const map = { '1': 'all', '2': 'open', '3': 'in_progress', '4': 'archived' };
      state.statusFilter = map[event.key];
      els.statusFilter.value = state.statusFilter;
      renderTickets();
    }
  });

  window.addEventListener('beforeunload', () => {
    if (unsubTickets) unsubTickets();
    if (unsubExport) unsubExport();
  });
}

let unsubTickets = null;
let unsubExport = null;

async function init() {
  bindEvents();
  unsubTickets = window.ticketDesk.events.onTicketsChanged(() => {
    refreshTickets();
  });
  unsubExport = window.ticketDesk.events.onExportStatus((exportState) => {
    applyExportState(exportState);
  });

  await refreshTickets();
  const exportResult = await window.ticketDesk.exporter.status();
  if (exportResult && exportResult.ok) {
    applyExportState(exportResult.state);
  }
}

init().catch((err) => {
  console.error('[list] init failed:', err);
  setMessage('初始化失败：' + (err && err.message ? err.message : String(err)), true);
});
