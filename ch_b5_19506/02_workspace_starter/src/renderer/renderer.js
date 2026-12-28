(function () {
  'use strict';

  function showFatal(message) {
    var list = document.getElementById('history-list');
    if (list) {
      list.innerHTML = '<p class="empty-state">无法连接主进程：' + String(message) + '</p>';
    }
  }

  function boot() {
    if (!window.SnippetController) {
      showFatal('controller.js 未加载');
      return;
    }
    if (!window.snippetApi) {
      showFatal('window.snippetApi 不可用（请通过 Electron 启动）');
      return;
    }
    var controller = window.SnippetController.createRendererController({
      api: window.snippetApi,
      elements: {
        searchInput: document.getElementById('search-input'),
        list: document.getElementById('history-list'),
        exportStatus: document.getElementById('export-status'),
        resultCount: document.getElementById('result-count'),
        detail: document.getElementById('detail-panel')
      },
      debounceMs: window.SnippetController.DEFAULT_DEBOUNCE_MS
    });
    window.__snippetController = controller;

    window.addEventListener('blur', function () {
      controller.handleBlur();
    });
    window.addEventListener('focus', function () {
      controller.handleFocus();
    });
    if (window.snippetApi.onHistoryChanged) {
      window.snippetApi.onHistoryChanged(function () {
        if (controller.getState().query.trim()) {
          controller.performSearch(controller.getState().query);
        } else {
          controller.refresh();
        }
      });
    }
    controller.init().catch(function (err) {
      showFatal(err && err.message ? err.message : String(err));
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
