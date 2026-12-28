'use strict';

const STATUS_LABELS = {
  open: '待处理',
  in_progress: '处理中',
  archived: '已归档'
};

const params = new URLSearchParams(window.location.search);
const ticketId = params.get('ticketId') || '';

const $ = (testId) => document.querySelector(`[data-testid="${testId}"]`);

const els = {
  ticketId: $('detail-ticket-id'),
  version: $('detail-version'),
  lockState: $('detail-lock-state'),
  closeDetail: $('close-detail'),
  error: $('detail-error'),
  message: $('detail-message'),
  title: $('edit-title'),
  description: $('edit-description'),
  status: $('edit-status'),
  priority: $('edit-priority'),
  assignee: $('edit-assignee'),
  save: $('save-ticket'),
  attachmentSummary: $('attachment-summary'),
  attachments: $('attachments'),
  related: $('related-tickets'),
  exportStatus: $('detail-export-status'),
  exportFill: $('detail-export-progress-fill'),
  exportText: $('detail-export-progress-text'),
  exportFile: $('detail-export-file')
};

const state = {
  ticket: null,
  attachments: [],
  related: [],
  version: 0,
  dirty: false,
  loaded: false
};

function escapeHtml(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showError(message) {
  els.error.textContent = message || '';
  els.error.hidden = !message;
}

function setMessage(text, isError) {
  els.message.textContent = text || '';
  els.message.classList.toggle('error', !!isError);
  if (isError) showError(text);
  else if (text) showError('');
}

function setDisabled(disabled) {
  [els.title, els.description, els.status, els.priority, els.assignee, els.save].forEach((el) => {
    el.disabled = disabled;
  });
}

function updateVersionDisplay(version) {
  state.version = Number(version);
  els.version.dataset.version = String(state.version);
  els.version.textContent = `v${state.version}`;
}

function fillFormFromTicket(ticket) {
  els.title.value = ticket.title || '';
  els.description.value = ticket.description || '';
  els.status.value = ticket.status || 'open';
  els.priority.value = ticket.priority || 'normal';
  els.assignee.value = ticket.assignee || '';
}

function renderAttachments() {
  const list = state.attachments || [];
  const verifiedCount = list.filter((a) => a.verified).length;
  els.attachmentSummary.textContent = `${list.length} 个附件 · 已核验 ${verifiedCount}`;
  if (list.length === 0) {
    els.attachments.innerHTML = '<div class="attachment-empty">该工单暂无附件索引</div>';
    return;
  }
  els.attachments.innerHTML = list.map((a) => `
    <div class="attachment-row" data-testid="attachment-row" data-attachment-id="${escapeHtml(a.id)}">
      <div class="attachment-main">
        <div class="attachment-name">${escapeHtml(a.filename)}</div>
        <div class="attachment-meta">${escapeHtml(a.id)} · ${escapeHtml(a.size_bytes)} B · ${escapeHtml(String(a.sha256).slice(0, 12))}…</div>
      </div>
      <div class="attachment-side">
        <span class="verify-chip" data-testid="attachment-verified" data-verified="${a.verified ? '1' : '0'}">${a.verified ? '已核验' : '未核验'}</span>
        <button type="button" class="btn-small" data-testid="toggle-attachment" data-attachment-id="${escapeHtml(a.id)}">${a.verified ? '取消核验' : '标记已核验'}</button>
      </div>
    </div>
  `).join('');
}

function renderRelated() {
  const list = state.related || [];
  if (list.length === 0) {
    els.related.innerHTML = '<div class="related-empty">暂无关联工单</div>';
    return;
  }
  els.related.innerHTML = list.map((r) => `
    <div class="related-item" data-testid="related-item" data-related-id="${escapeHtml(r.id)}">
      <div>
        <div class="related-id">${escapeHtml(r.id)}</div>
        <div class="related-title">${escapeHtml(r.title)}</div>
      </div>
      <span class="related-status" data-status="${escapeHtml(r.status)}">${escapeHtml(STATUS_LABELS[r.status] || r.status)}</span>
    </div>
  `).join('');
}

function applyDetailData(data) {
  state.ticket = data.ticket;
  state.attachments = data.attachments || [];
  state.related = data.related || [];
  els.ticketId.textContent = data.ticket.id;
  updateVersionDisplay(data.ticket.version);

  if (data.draft && typeof data.draft === 'object' && !state.dirty) {
    // 草稿缓存存在时优先回填未保存内容
    els.title.value = data.draft.title !== undefined ? data.draft.title : data.ticket.title;
    els.description.value = data.draft.description !== undefined ? data.draft.description : data.ticket.description;
    els.priority.value = data.draft.priority !== undefined ? data.draft.priority : data.ticket.priority;
    els.assignee.value = data.draft.assignee !== undefined ? data.draft.assignee : data.ticket.assignee;
    els.status.value = data.ticket.status || 'open';
    setMessage('已恢复上次未保存的草稿缓存', false);
  } else if (!state.dirty) {
    fillFormFromTicket(data.ticket);
    els.status.value = data.ticket.status || 'open';
  } else {
    els.status.value = data.ticket.status || 'open';
  }

  renderAttachments();
  renderRelated();
}

function collectForm() {
  return {
    title: els.title.value,
    description: els.description.value,
    priority: els.priority.value,
    assignee: els.assignee.value
  };
}

function pushDraft() {
  if (!state.loaded) return;
  state.dirty = true;
  window.ticketDesk.drafts.update(ticketId, collectForm()).catch(() => { /* ignore */ });
}

async function refreshFromServer() {
  if (!state.loaded) return;
  const result = await window.ticketDesk.tickets.get(ticketId);
  if (result && result.ok) {
    applyDetailData({ ...result, draft: null });
  }
}

function applyExportState(exportState) {
  if (!exportState) return;
  els.exportStatus.dataset.status = exportState.status || 'idle';
  els.exportStatus.dataset.lastResult = exportState.lastResult || '';

  let label = '空闲';
  if (exportState.status === 'exporting') label = '导出中';
  else if (exportState.lastResult === 'cancelled') label = '已取消';
  else if (exportState.lastResult === 'completed') label = '已完成';
  else if (exportState.lastResult === 'failed') label = '失败';
  els.exportStatus.textContent = `状态：${label}`;

  const total = Number(exportState.total || 0);
  const processed = Number(exportState.processed || 0);
  let percent = 0;
  if (total > 0 && exportState.status !== 'idle') percent = Math.min(100, Math.round((processed / total) * 100));
  if (exportState.status === 'idle' && exportState.lastResult === 'completed' && total > 0) percent = 100;
  els.exportFill.style.width = percent + '%';
  els.exportText.textContent = `${processed} / ${total}`;

  if (exportState.file) {
    const name = String(exportState.file).split(/[\\/]/).pop();
    els.exportFile.textContent = name;
    els.exportFile.title = exportState.file;
  } else if (exportState.status === 'exporting') {
    els.exportFile.textContent = '写入临时文件…';
  } else {
    els.exportFile.textContent = '';
  }
}

function bindEvents() {
  [els.title, els.description, els.assignee].forEach((el) => {
    el.addEventListener('input', pushDraft);
  });
  els.priority.addEventListener('change', pushDraft);

  els.status.addEventListener('change', async () => {
    const nextStatus = els.status.value;
    const result = await window.ticketDesk.tickets.updateStatus(ticketId, nextStatus, state.version);
    if (result && result.ok) {
      state.ticket = result.ticket;
      updateVersionDisplay(result.ticket.version);
      setMessage(`状态已更新为“${STATUS_LABELS[nextStatus] || nextStatus}”`, false);
      await refreshFromServer();
    } else {
      const msg = (result && result.message) || '更新状态失败';
      setMessage(msg, true);
      els.status.value = state.ticket ? state.ticket.status : 'open';
    }
  });

  els.save.addEventListener('click', async () => {
    const patch = collectForm();
    const result = await window.ticketDesk.tickets.save(ticketId, patch, state.version);
    if (result && result.ok) {
      state.ticket = result.ticket;
      state.dirty = false;
      updateVersionDisplay(result.ticket.version);
      setMessage(`已保存，当前版本 v${result.ticket.version}`, false);
      await refreshFromServer();
    } else {
      const msg = (result && result.message) || '保存失败';
      setMessage(msg, true);
    }
  });

  els.attachments.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-testid="toggle-attachment"]');
    if (!button) return;
    const attachmentId = button.dataset.attachmentId;
    const current = state.attachments.find((a) => a.id === attachmentId);
    if (!current) return;
    const result = await window.ticketDesk.tickets.toggleAttachment(ticketId, attachmentId, !current.verified);
    if (result && result.ok) {
      state.attachments = state.attachments.map((a) => a.id === attachmentId ? { ...a, verified: !!result.attachment.verified } : a);
      renderAttachments();
      setMessage(`附件 ${attachmentId} ${result.attachment.verified ? '已核验' : '已取消核验'}`, false);
    } else {
      setMessage((result && result.message) || '附件核验状态更新失败', true);
    }
  });

  els.closeDetail.addEventListener('click', async () => {
    try {
      await window.ticketDesk.drafts.discard(ticketId);
    } catch (_err) { /* ignore */ }
    await window.ticketDesk.window.closeSelf();
  });

  window.addEventListener('beforeunload', () => {
    if (unsubTickets) unsubTickets();
    if (unsubExport) unsubExport();
  });
}

let unsubTickets = null;
let unsubExport = null;

async function init() {
  els.ticketId.textContent = ticketId || '—';
  bindEvents();

  unsubTickets = window.ticketDesk.events.onTicketsChanged((payload) => {
    if (!payload || payload.ticketId === ticketId) {
      refreshFromServer();
    }
  });
  unsubExport = window.ticketDesk.events.onExportStatus((exportState) => {
    applyExportState(exportState);
  });

  const statusResult = await window.ticketDesk.exporter.status();
  if (statusResult && statusResult.ok) applyExportState(statusResult.state);

  if (!ticketId) {
    setDisabled(true);
    showError('缺少工单编号参数');
    return;
  }

  const result = await window.ticketDesk.tickets.getForEdit(ticketId);
  if (!result || !result.ok) {
    setDisabled(true);
    showError((result && result.message) || '读取工单详情失败');
    return;
  }

  applyDetailData(result);
  state.loaded = true;
  setMessage('详情已加载，可开始编辑', false);
}

init().catch((err) => {
  console.error('[detail] init failed:', err);
  setDisabled(true);
  showError('初始化失败：' + (err && err.message ? err.message : String(err)));
});
