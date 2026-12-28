'use strict';

const fs = require('node:fs');
const path = require('node:path');
const H = require('../lib/harness');

async function setupRace(ctx, prefix) {
  process.env.SNIPPET_SEARCH_DELAYS = JSON.stringify({ default: 0, legacy: 450, new: 25 });
  const { core, userDataDir } = await H.createCore(ctx);
  const nonce = H.uniqueToken(prefix);
  const oldQuery = `legacy-race-${nonce}`;
  const newQuery = `new-race-${nonce}`;
  const oldContent = `旧词慢查询独占内容 ${oldQuery}`;
  const newContent1 = `新词快查询结果一 ${newQuery}`;
  const newContent2 = `新词快查询结果二 ${newQuery} 补充`;

  const oldEntry = (
    await core.ingestClipboard({ type: 'text', text: oldContent, source: 'poll' })
  ).entry;
  const newEntry1 = (
    await core.ingestClipboard({ type: 'text', text: newContent1, source: 'poll' })
  ).entry;
  const newEntry2 = (
    await core.ingestClipboard({ type: 'text', text: newContent2, source: 'poll' })
  ).entry;

  const bridge = H.buildIpcBridge(ctx, core);
  const elements = H.createFakeElements();
  const controller = ctx.ws.controllerModule.createRendererController({
    api: bridge.api,
    elements,
    debounceMs: 40
  });
  await controller.init();

  return {
    core,
    userDataDir,
    bridge,
    elements,
    controller,
    oldQuery,
    newQuery,
    oldContent,
    newContent1,
    newContent2,
    oldEntry,
    newEntry1,
    newEntry2
  };
}

function assertNewQueryWins(env, finalCheck) {
  const { controller, elements, newQuery, newContent1, newContent2, oldQuery, newEntry1, newEntry2 } = env;
  const state = controller.getState();
  H.assertEqual(state.query, newQuery, 'controller query must remain the latest query');
  H.assertEqual(elements.searchInput.value, newQuery, 'search input value must keep latest query');
  H.assert(state.exportState, 'exportState must exist after search');
  H.assertEqual(state.exportState.query, newQuery, 'exportState.query must belong to latest query');
  H.assertEqual(state.exportState.count, 2, 'exportState.count must match latest query result count');
  const expectedIds = [newEntry1.id, newEntry2.id].sort();
  H.assertEqual(
    state.exportState.entryIds.slice().sort(),
    expectedIds,
    'exportState.entryIds must match latest query results'
  );
  const entryIds = state.entries.map((entry) => entry.id);
  H.assertEqual(
    state.exportState.entryIds,
    entryIds,
    'exportState.entryIds must stay consistent with rendered entries order'
  );
  H.assertEqual(entryIds.slice().sort(), expectedIds, 'rendered entries must be latest query results');
  H.assertIncludes(elements.list.innerHTML, newContent1, 'list DOM must render new result one');
  H.assertIncludes(elements.list.innerHTML, newContent2, 'list DOM must render new result two');
  H.assertNotIncludes(elements.list.innerHTML, oldQuery, 'list DOM must not contain stale old result');
  H.assertEqual(H.countSnippetRows(elements.list.innerHTML), 2, 'list DOM must render exactly two rows');
  H.assertIncludes(elements.exportStatus.textContent, newQuery, 'export status DOM must show latest query');
  H.assertIncludes(elements.exportStatus.textContent, '2 条', 'export status DOM must show latest count');
  H.assertIncludes(elements.resultCount.textContent, '2 条结果', 'result count DOM must show 2 results');
  H.assertEqual(state.lastAppliedQuery, newQuery, 'lastAppliedQuery must be the latest query');
  if (finalCheck) finalCheck(state);
}

async function deleteSelected(ctx) {
  const { controller, elements, newQuery, newEntry1, newContent1 } = await setupRace(ctx, 'selected');
  try {
    elements.searchInput.value = newQuery;
    elements.searchInput.dispatch('input');
    H.assert(await H.waitFor(() => controller.getState().lastAppliedQuery === newQuery), 'input event applied');
    H.assertIncludes(elements.list.innerHTML, 'data-action="delete"', 'delete control rendered');
    const row = H.createFakeElement();
    row.setAttribute('class', 'snippet-row');
    row.setAttribute('data-id', newEntry1.id);
    const child = H.createFakeElement();
    child.parentElement = row;
    elements.list.dispatch('click', { target: child });
    H.assertEqual(controller.getState().selectedId, newEntry1.id, 'click selects row');
    H.assertIncludes(elements.detail.innerHTML, newContent1, 'selected detail rendered');
    const button = H.createFakeElement();
    button.parentElement = row;
    button.setAttribute('data-action', 'delete');
    button.setAttribute('data-id', newEntry1.id);
    child.parentElement = button;
    elements.list.dispatch('click', { target: child });
    H.assert(await H.waitFor(() => controller.getState().entries.length === 1), 'delegated click deletes filtered row');
    H.assertEqual(controller.getState().selectedId, null, 'deleted selection cleared');
    H.assertNotIncludes(elements.detail.innerHTML, newEntry1.id, 'deleted id cleared');
    H.assertNotIncludes(elements.detail.innerHTML, newContent1, 'deleted detail cleared');
    return { selectedId: controller.getState().selectedId, rows: H.countSnippetRows(elements.list.innerHTML) };
  } finally {
    controller.dispose();
  }
}

async function deleteDuringDebounce(ctx) {
  const { controller, elements, newQuery } = await setupRace(ctx, 'pending');
  try {
    elements.searchInput.value = newQuery;
    elements.searchInput.dispatch('input');
    await controller.deleteEntry('seed-08');
    await H.sleep(120); // Cross the original 40 ms debounce and 25 ms response delay.
    const state = controller.getState();
    H.assertEqual(state.lastAppliedQuery, newQuery, 'delete applies pending filter');
    H.assertEqual(state.loading, false, 'obsolete timer must not keep loading true');
    return { loading: state.loading };
  } finally {
    controller.dispose();
  }
}

module.exports = [
  {
    id: 'bug2.stale_slow_response_discarded',
    category: 'bug2_search_race',
    title: '高延迟旧搜索词回调不得覆盖低延迟新搜索词结果与导出状态',
    run(ctx) {
      return H.runScenarios(ctx, {
        deleteSelected,
        deleteDuringDebounce,
        async slowResponse(ctx) {
          const env = await setupRace(ctx, 'stale-slow');
          const { controller, core, userDataDir, oldQuery, newQuery, newEntry1, newEntry2 } = env;

          controller.handleSearchInput(oldQuery);
          await H.sleep(200); // debounce elapsed, slow legacy request is in flight
          controller.handleSearchInput(newQuery);
          await H.sleep(850); // new resolves fast, old resolves ~490ms

          assertNewQueryWins(env);

          const exported = await controller.exportCurrent();
          H.assertEqual(exported.query, newQuery, 'exportCurrent must export latest query');
          const { absolute, payload } = H.readExportPayload(userDataDir, exported);
          H.assert(
            absolute.startsWith(path.join(userDataDir, 'exports')),
            'export file must live under userData/exports'
          );
          H.assertEqual(payload.query, newQuery, 'exported file query must be latest query');
          H.assertEqual(payload.count, 2, 'exported file count must be latest count');
          H.assertEqual(
            payload.entries.map((entry) => entry.id).sort(),
            [newEntry1.id, newEntry2.id].sort(),
            'exported entries must belong to latest query'
          );
          H.assertEqual(controller.getState().exportState.query, newQuery, 'export state after export');

          return {
            finalStateQuery: controller.getState().exportState.query,
            count: controller.getState().exportState.count,
            exportFile: exported.file,
            exportedIds: payload.entries.map((entry) => entry.id)
          };
        }
      });
    }
  },
  {
    id: 'bug2.blur_refocus_uses_current_query',
    category: 'bug2_search_race',
    title: '窗口失焦再唤起时不得恢复旧关键词或让旧回调覆盖最新结果',
    async run(ctx) {
      const env = await setupRace(ctx, 'blur-refocus');
      const { controller, elements, oldQuery, newQuery } = env;

      controller.handleSearchInput(oldQuery);
      await H.sleep(200); // old slow request in flight
      controller.handleBlur();
      controller.handleSearchInput(newQuery);
      await H.sleep(15);
      controller.handleFocus();
      await H.sleep(850);

      assertNewQueryWins(env);

      return {
        inputAfterFocus: elements.searchInput.value,
        finalStateQuery: controller.getState().exportState.query,
        exportStatusText: elements.exportStatus.textContent
      };
    }
  },
  {
    id: 'bug2.late_stale_response_after_export',
    category: 'bug2_search_race',
    title: '导出之后才返回的旧请求也不得回写界面与导出状态',
    async run(ctx) {
      const env = await setupRace(ctx, 'late-stale');
      const { controller, userDataDir, oldQuery, newQuery } = env;

      controller.handleSearchInput(oldQuery);
      await H.sleep(200);
      controller.handleSearchInput(newQuery);
      const applied = await H.waitFor(
        () => controller.getState().lastAppliedQuery === newQuery && controller.getState().exportState && controller.getState().exportState.query === newQuery,
        1200
      );
      H.assert(applied, 'new fast query should resolve before slow legacy query');
      const exported = await controller.exportCurrent();
      H.assertEqual(exported.query, newQuery, 'export before stale resolution must use latest query');
      const beforePayload = H.readExportPayload(userDataDir, exported).payload;
      H.assertEqual(beforePayload.query, newQuery, 'exported payload before stale resolution');

      await H.sleep(650); // slow legacy response resolves afterwards

      assertNewQueryWins(env);
      const afterPayload = H.readExportPayload(userDataDir, exported).payload;
      H.assertEqual(afterPayload.query, newQuery, 'exported payload must remain latest query');
      H.assertEqual(afterPayload.count, 2, 'exported payload count must remain latest count');
      H.assert(!fs.readFileSync(path.join(userDataDir, exported.file), 'utf8').includes(oldQuery), 'export file must not leak stale old query');

      return {
        finalStateQuery: controller.getState().exportState.query,
        exportFile: exported.file,
        rows: H.countSnippetRows(env.elements.list.innerHTML)
      };
    }
  }
];
