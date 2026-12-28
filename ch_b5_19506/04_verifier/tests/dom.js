'use strict';

const fs = require('node:fs');
const path = require('node:path');
const H = require('../lib/harness');

async function setupController(ctx) {
  const { core, userDataDir } = await H.createCore(ctx);
  const bridge = H.buildIpcBridge(ctx, core);
  const elements = H.createFakeElements();
  const controller = ctx.ws.controllerModule.createRendererController({
    api: bridge.api,
    elements,
    debounceMs: 30
  });
  await controller.init();
  return { core, userDataDir, bridge, elements, controller };
}

module.exports = [
  {
    id: 'dom.initial_render_and_detail',
    category: 'renderer_dom',
    title: '渲染端初始化渲染 20 条历史并支持选中查看详情缩略图',
    async run(ctx) {
      const { elements, controller } = await setupController(ctx);
      const state = controller.getState();
      H.assertEqual(state.entries.length, 20, 'controller initial entries');
      H.assertEqual(H.countSnippetRows(elements.list.innerHTML), 20, 'DOM row count');
      H.assertIncludes(elements.list.innerHTML, '发布前检查清单', 'DOM must render seed-01 content');
      H.assertEqual(elements.resultCount.textContent, '20 条结果', 'result count text');
      H.assertIncludes(elements.exportStatus.textContent, '尚未执行搜索', 'initial export status text');
      H.assertEqual(elements.searchInput.value, '', 'initial search input value');

      const selected = controller.selectEntry('seed-13');
      H.assert(selected && selected.id === 'seed-13', 'selectEntry returns selected entry');
      H.assertIncludes(elements.detail.innerHTML, '架构草图', 'detail panel must show selected content');
      H.assertIncludes(elements.detail.innerHTML, '<img', 'detail panel must render thumbnail image');
      H.assertIncludes(elements.detail.innerHTML, 'data:image/png;base64,', 'detail thumbnail must be data URL');
      H.assertIncludes(elements.detail.innerHTML, 'id: seed-13', 'detail panel must show entry id');
      H.assertIncludes(elements.list.innerHTML, 'is-selected', 'selected row must be highlighted');
      H.assertIncludes(elements.list.innerHTML, 'data-id="seed-13"', 'selected row data id');

      return {
        rows: H.countSnippetRows(elements.list.innerHTML),
        selectedId: controller.getState().selectedId,
        detailHasImage: elements.detail.innerHTML.includes('<img')
      };
    }
  },
  {
    id: 'dom.sequential_search_and_export',
    category: 'renderer_dom',
    title: '渲染端顺序搜索、展平空查询与导出状态联动正常',
    async run(ctx) {
      const { userDataDir, elements, controller } = await setupController(ctx);
      elements.searchInput.value = '导出';
      elements.searchInput.dispatch('input');
      H.assert(await H.waitFor(() => controller.getState().exportState?.query === '导出'), 'input triggers search');

      let state = controller.getState();
      H.assertEqual(state.query, '导出', 'controller query after search');
      H.assert(state.entries.length >= 1, 'search 导出 must return results');
      H.assert(state.entries.every((entry) => entry.content.includes('导出')), 'all results must match 导出');
      H.assert(state.exportState, 'exportState must be set');
      H.assertEqual(state.exportState.query, '导出', 'exportState query');
      H.assertEqual(state.exportState.count, state.entries.length, 'exportState count');
      H.assertEqual(H.countSnippetRows(elements.list.innerHTML), state.entries.length, 'DOM rows match results');
      H.assertIncludes(elements.list.innerHTML, '导出文件命名', 'DOM must render matching snippet content');
      H.assertIncludes(elements.exportStatus.textContent, '导出', 'export status shows query');
      H.assertIncludes(elements.exportStatus.textContent, `${state.entries.length} 条`, 'export status shows count');
      H.assertIncludes(elements.resultCount.textContent, `${state.entries.length} 条结果`, 'result count shows count');

      const exported = await controller.exportCurrent();
      H.assertEqual(exported.query, '导出', 'exportCurrent query');
      const { payload } = H.readExportPayload(userDataDir, exported);
      H.assertEqual(payload.query, '导出', 'exported payload query');
      H.assertEqual(payload.count, state.entries.length, 'exported payload count');
      H.assertEqual(
        payload.entries.map((entry) => entry.id),
        state.entries.map((entry) => entry.id),
        'exported entries match rendered results'
      );

      elements.searchInput.value = '';
      elements.searchInput.dispatch('input');
      H.assert(await H.waitFor(() => controller.getState().exportState?.query === ''), 'input clears filter');
      state = controller.getState();
      H.assertEqual(state.query, '', 'empty query clears filter');
      H.assertEqual(state.entries.length, 20, 'empty query shows all seed entries');
      H.assertEqual(H.countSnippetRows(elements.list.innerHTML), 20, 'DOM rows after clearing search');
      H.assertEqual(state.exportState.query, '', 'exportState query for empty search');
      H.assertEqual(state.exportState.count, 20, 'exportState count for empty search');

      return {
        filteredCount: payload.count,
        clearedRows: H.countSnippetRows(elements.list.innerHTML),
        exportFile: exported.file
      };
    }
  },
  {
    id: 'dom.delete_text_entry_refresh',
    category: 'renderer_dom',
    title: '渲染端删除纯文本条目后列表与计数同步刷新',
    async run(ctx) {
      const { userDataDir, elements, controller } = await setupController(ctx);
      const rawBefore = H.readRawIndex(userDataDir);
      H.assert(rawBefore.entries.some((entry) => entry.id === 'seed-08'), 'seed-08 must exist before delete');
      H.assertIncludes(elements.list.innerHTML, '日志脱敏规则', 'seed-08 content must be rendered initially');

      const result = await controller.deleteEntry('seed-08');
      H.assert(result && result.ok === true, 'deleteEntry must resolve ok');
      const rawAfter = H.readRawIndex(userDataDir);
      H.assertEqual(rawAfter.entries.length, 19, 'persisted entries after delete');
      H.assert(!rawAfter.entries.some((entry) => entry.id === 'seed-08'), 'deleted entry removed from persisted index');
      H.assertEqual(H.countSnippetRows(elements.list.innerHTML), 19, 'DOM row count after delete');
      H.assertEqual(elements.resultCount.textContent, '19 条结果', 'result count after delete');
      H.assertNotIncludes(elements.list.innerHTML, '日志脱敏规则', 'deleted content must disappear from DOM');

      return {
        rowsAfterDelete: H.countSnippetRows(elements.list.innerHTML),
        persistedCount: rawAfter.entries.length
      };
    }
  }
];
