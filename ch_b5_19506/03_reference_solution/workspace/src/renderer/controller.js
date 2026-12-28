(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SnippetController = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DEFAULT_DEBOUNCE_MS = 180;

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatTime(ts) {
    if (!ts) return '';
    try {
      return new Date(ts).toISOString().replace('T', ' ').slice(0, 16);
    } catch (_) {
      return '';
    }
  }

  function createRendererController(options) {
    var opts = options || {};
    var api = opts.api;
    var elements = opts.elements || {};
    var debounceMs = typeof opts.debounceMs === 'number' ? opts.debounceMs : DEFAULT_DEBOUNCE_MS;
    if (!api) throw new Error('createRendererController requires api');

    var state = {
      query: '',
      entries: [],
      total: 0,
      exportState: null,
      selectedId: null,
      lastAppliedQuery: '',
      lastError: null,
      lastExport: null,
      loading: false
    };
    var searchTimer = null;
    var blurQuery = null;
    var eventsBound = false;
    var requestSeq = 0;

    function renderExportStatus() {
      if (!elements.exportStatus) return;
      var es = state.exportState;
      var text = es
        ? '导出状态：' + (es.query || '（全部）') + ' · ' + es.count + ' 条 · ' + es.file
        : '导出状态：尚未执行搜索';
      elements.exportStatus.textContent = text;
      if (elements.exportStatus.dataset) {
        elements.exportStatus.dataset.query = es ? es.query : '';
        elements.exportStatus.dataset.count = es ? String(es.count) : '0';
      }
    }

    function renderList() {
      if (elements.resultCount) {
        elements.resultCount.textContent = state.entries.length + ' 条结果';
      }
      if (!elements.list) return;
      if (!state.entries.length) {
        elements.list.innerHTML = '<p class="empty-state">没有匹配的历史片段</p>';
        return;
      }
      var rows = state.entries
        .map(function (entry) {
          var thumb = entry.thumbnailDataUrl
            ? '<img class="snippet-thumb" src="' + escapeHtml(entry.thumbnailDataUrl) + '" alt="">'
            : '';
          var selected = entry.id === state.selectedId ? ' is-selected' : '';
          return (
            '<article class="snippet-row' +
            selected +
            '" data-id="' +
            escapeHtml(entry.id) +
            '" data-kind="' +
            escapeHtml(entry.kind) +
            '">' +
            thumb +
            '<div class="snippet-body">' +
            '<div class="snippet-content">' +
            escapeHtml(entry.content) +
            '</div>' +
            '<div class="snippet-meta"><span>' +
            escapeHtml(entry.kind) +
            '</span><span>' +
            escapeHtml(formatTime(entry.updatedAt)) +
            '</span></div>' +
            '</div>' +
            '<button type="button" class="delete-btn" data-action="delete" data-id="' +
            escapeHtml(entry.id) +
            '">删除</button>' +
            '</article>'
          );
        })
        .join('');
      elements.list.innerHTML = rows;
    }

    function renderDetail(entry) {
      if (!elements.detail) return;
      if (!entry) {
        elements.detail.innerHTML =
          '<h2>片段详情</h2><p class="detail-empty">选择左侧任意片段查看完整内容与附件缩略图。</p>';
        return;
      }
      var thumb = entry.thumbnailDataUrl
        ? '<img src="' + escapeHtml(entry.thumbnailDataUrl) + '" alt="片段缩略图">'
        : '';
      elements.detail.innerHTML =
        '<h2>片段详情</h2>' +
        '<div class="detail-card">' +
        thumb +
        '<p class="detail-content">' +
        escapeHtml(entry.content) +
        '</p>' +
        '<div class="detail-meta">' +
        '<span>id: ' +
        escapeHtml(entry.id) +
        '</span>' +
        '<span>kind: ' +
        escapeHtml(entry.kind) +
        '</span>' +
        '<span>source: ' +
        escapeHtml(entry.source || '') +
        '</span>' +
        '<span>updatedAt: ' +
        escapeHtml(formatTime(entry.updatedAt)) +
        '</span>' +
        '</div></div>';
    }

    function renderAll() {
      if (state.selectedId && !state.entries.some(function (entry) { return entry.id === state.selectedId; })) {
        state.selectedId = null;
        renderDetail(null);
      }
      renderList();
      renderExportStatus();
    }

    function applySearchResponse(response) {
      state.entries = Array.isArray(response.results) ? response.results : [];
      state.exportState = response.exportState || null;
      state.total = state.entries.length;
      state.lastAppliedQuery = response.query || '';
      state.lastError = null;
      renderAll();
    }

    function invalidateRequests() {
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = null;
      state.loading = false;
      requestSeq += 1;
      return requestSeq;
    }

    async function performSearch(query, token) {
      var seq = token != null ? token : invalidateRequests();
      if (seq !== requestSeq) return { stale: true };
      state.loading = true;
      try {
        var response = await api.search(query, { requestId: seq });
        if (seq !== requestSeq) return { stale: true };
        var responseQuery = response && response.query != null ? String(response.query) : '';
        if (responseQuery !== String(state.query == null ? '' : state.query).trim()) {
          return { stale: true };
        }
        applySearchResponse(response);
        return { stale: false };
      } catch (err) {
        if (seq !== requestSeq) return { stale: true };
        state.lastError = err && err.message ? err.message : String(err);
        if (elements.list) {
          elements.list.innerHTML = '<p class="empty-state">搜索失败：' + escapeHtml(state.lastError) + '</p>';
        }
        if (elements.exportStatus) {
          elements.exportStatus.textContent = '导出状态：搜索失败';
        }
        return { stale: false, error: state.lastError };
      } finally {
        if (seq === requestSeq) state.loading = false;
      }
    }

    function scheduleSearch(value) {
      var query = value == null ? '' : String(value);
      if (elements.searchInput && elements.searchInput.value !== query) {
        elements.searchInput.value = query;
      }
      state.query = query;
      var token = invalidateRequests();
      searchTimer = setTimeout(function () {
        if (token !== requestSeq) return;
        searchTimer = null;
        performSearch(query, token);
      }, debounceMs);
    }

    function handleSearchInput(value) {
      scheduleSearch(value);
    }

    function handleBlur() {
      blurQuery = state.query;
    }

    function handleFocus() {
      // Re-run the current query; never restore a stale query captured on blur.
      blurQuery = null;
      var current = elements.searchInput ? elements.searchInput.value : state.query;
      scheduleSearch(current);
    }

    async function refresh() {
      var result = await api.list();
      var entries = Array.isArray(result) ? result : result && Array.isArray(result.entries) ? result.entries : [];
      state.entries = entries;
      state.total = entries.length;
      state.lastError = null;
      renderAll();
      if (state.selectedId) {
        var selected = entries.find(function (entry) {
          return entry.id === state.selectedId;
        });
        if (selected) renderDetail(selected);
      }
      return entries;
    }

    async function init() {
      bindEvents();
      return refresh();
    }

    function bindEvents() {
      if (eventsBound) return;
      eventsBound = true;
      if (elements.searchInput && typeof elements.searchInput.addEventListener === 'function') {
        elements.searchInput.addEventListener('input', function (event) {
          var value = event && event.target ? event.target.value : elements.searchInput.value;
          handleSearchInput(value);
        });
      }
      if (elements.list && typeof elements.list.addEventListener === 'function') {
        elements.list.addEventListener('click', function (event) {
          var target = event && event.target;
          if (!target || typeof target.closest !== 'function') return;
          var actionEl = target.closest('[data-action]');
          if (actionEl && actionEl.getAttribute('data-action') === 'delete') {
            var id = actionEl.getAttribute('data-id');
            deleteEntry(id).catch(function () {});
            return;
          }
          var row = target.closest('.snippet-row');
          if (row) selectEntry(row.getAttribute('data-id'));
        });
      }
    }

    function selectEntry(id) {
      var entry = state.entries.find(function (item) {
        return item.id === id;
      });
      if (!entry) return null;
      state.selectedId = id;
      renderDetail(entry);
      renderList();
      return entry;
    }

    async function deleteEntry(id) {
      invalidateRequests();
      var result = await api.remove(id);
      if (state.query.trim()) {
        var token = invalidateRequests();
        await performSearch(state.query, token);
      } else {
        invalidateRequests();
        await refresh();
      }
      return result;
    }

    async function exportCurrent() {
      var query = String(state.query == null ? '' : state.query).trim();
      var result = await api.exportHistory(query);
      state.lastExport = result;
      return result;
    }

    function getState() {
      return {
        query: state.query,
        entries: state.entries.slice(),
        total: state.total,
        exportState: state.exportState,
        selectedId: state.selectedId,
        lastAppliedQuery: state.lastAppliedQuery,
        lastError: state.lastError,
        lastExport: state.lastExport,
        loading: state.loading
      };
    }

    function dispose() {
      invalidateRequests();
    }

    return {
      init: init,
      refresh: refresh,
      handleSearchInput: handleSearchInput,
      handleBlur: handleBlur,
      handleFocus: handleFocus,
      performSearch: performSearch,
      selectEntry: selectEntry,
      deleteEntry: deleteEntry,
      exportCurrent: exportCurrent,
      getState: getState,
      dispose: dispose
    };
  }

  return {
    DEFAULT_DEBOUNCE_MS: DEFAULT_DEBOUNCE_MS,
    createRendererController: createRendererController
  };
});
