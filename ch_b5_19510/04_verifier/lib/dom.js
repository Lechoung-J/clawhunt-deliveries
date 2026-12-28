'use strict';

/** 渲染端 DOM 操作辅助：全部通过公开 DOM / testid 契约驱动真实界面。 */

function jsString(value) {
  return JSON.stringify(value);
}

async function setFieldValue(client, selector, value, eventName) {
  const expr = `(() => {
    const el = document.querySelector(${jsString(selector)});
    if (!el) throw new Error('element not found: ' + ${jsString(selector)});
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype
      : el.tagName === 'SELECT' ? HTMLSelectElement.prototype
      : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, ${jsString(value)});
    const type = ${jsString(eventName)} || (el.tagName === 'SELECT' ? 'change' : 'input');
    el.dispatchEvent(new Event(type, { bubbles: true }));
    return el.value;
  })()`;
  return client.evaluate(expr);
}

async function clickTestId(client, testId, extraSelector = '') {
  const selector = `[data-testid="${testId}"]${extraSelector}`;
  return client.evaluate(`(() => {
    const el = document.querySelector(${jsString(selector)});
    if (!el) throw new Error('click target not found: ' + ${jsString(selector)});
    if (el.disabled) throw new Error('click target disabled: ' + ${jsString(selector)});
    el.click();
    return true;
  })()`);
}

async function clickTicketAction(client, ticketId, actionTestId) {
  const selector = `[data-testid="ticket-row"][data-ticket-id="${ticketId}"] [data-testid="${actionTestId}"]`;
  return client.evaluate(`(() => {
    const el = document.querySelector(${jsString(selector)});
    if (!el) throw new Error('row action not found: ' + ${jsString(selector)});
    if (el.disabled) throw new Error('row action disabled: ' + ${jsString(selector)});
    el.click();
    return true;
  })()`);
}

async function getListRows(client) {
  return client.evaluate(`(() => {
    return Array.from(document.querySelectorAll('[data-testid="ticket-row"]')).map((row) => {
      const q = (id) => row.querySelector('[data-testid="' + id + '"]');
      const statusEl = q('ticket-status');
      const attachEl = q('ticket-attachments');
      const versionEl = q('ticket-version');
      return {
        id: row.dataset.ticketId,
        title: q('ticket-title') ? q('ticket-title').textContent.trim() : '',
        status: statusEl ? statusEl.dataset.status : '',
        statusText: statusEl ? statusEl.textContent.trim() : '',
        version: versionEl ? Number(versionEl.dataset.version || versionEl.textContent.replace(/^v/, '')) : 0,
        attachmentsText: attachEl ? attachEl.textContent.trim() : '',
        attachmentsVerified: attachEl ? Number(attachEl.dataset.verified || 0) : 0,
        attachmentsTotal: attachEl ? Number(attachEl.dataset.total || 0) : 0,
        relationsText: q('ticket-relations') ? q('ticket-relations').textContent.trim() : ''
      };
    });
  })()`);
}

async function getListExportState(client) {
  return client.evaluate(`(() => {
    const s = document.querySelector('[data-testid="export-status"]');
    const fill = document.querySelector('[data-testid="export-progress-fill"]');
    const text = document.querySelector('[data-testid="export-progress-text"]');
    return {
      datasetStatus: s ? s.dataset.status : null,
      lastResult: s ? s.dataset.lastResult : null,
      text: s ? s.textContent.trim() : '',
      fillWidth: fill ? fill.style.width : null,
      progressText: text ? text.textContent.trim() : ''
    };
  })()`);
}

async function getDetailExportState(client) {
  return client.evaluate(`(() => {
    const s = document.querySelector('[data-testid="detail-export-status"]');
    const fill = document.querySelector('[data-testid="detail-export-progress-fill"]');
    const text = document.querySelector('[data-testid="detail-export-progress-text"]');
    return {
      datasetStatus: s ? s.dataset.status : null,
      lastResult: s ? s.dataset.lastResult : null,
      text: s ? s.textContent.trim() : '',
      fillWidth: fill ? fill.style.width : null,
      progressText: text ? text.textContent.trim() : ''
    };
  })()`);
}

async function getDetailSnapshot(client) {
  return client.evaluate(`(() => {
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    const val = (id) => q(id) ? q(id).value : null;
    const versionEl = q('detail-version');
    return {
      ticketId: q('detail-ticket-id') ? q('detail-ticket-id').textContent.trim() : '',
      version: versionEl ? Number(versionEl.dataset.version || 0) : 0,
      title: val('edit-title'),
      description: val('edit-description'),
      status: val('edit-status'),
      priority: val('edit-priority'),
      assignee: val('edit-assignee'),
      titleDisabled: q('edit-title') ? q('edit-title').disabled : true,
      error: q('detail-error') ? q('detail-error').textContent.trim() : '',
      errorHidden: q('detail-error') ? q('detail-error').hidden : true,
      message: q('detail-message') ? q('detail-message').textContent.trim() : '',
      attachments: Array.from(document.querySelectorAll('[data-testid="attachment-row"]')).map((row) => {
        const chip = row.querySelector('[data-testid="attachment-verified"]');
        return {
          id: row.dataset.attachmentId,
          verified: chip ? chip.dataset.verified === '1' : false,
          verifiedText: chip ? chip.textContent.trim() : ''
        };
      }),
      related: Array.from(document.querySelectorAll('[data-testid="related-item"]')).map((el) => el.dataset.relatedId)
    };
  })()`);
}

module.exports = {
  setFieldValue,
  clickTestId,
  clickTicketAction,
  getListRows,
  getListExportState,
  getDetailExportState,
  getDetailSnapshot
};
