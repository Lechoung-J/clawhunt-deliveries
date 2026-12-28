# 参考解说明（03_reference_solution）

- `fix.patch`：相对于 `02_workspace_starter/` 的最小必要 unified diff（`git apply -p1` / `patch -p1` 均可）。
- `workspace/`：对初始工作区应用 `fix.patch` 后的完整源码与锁文件，可直接 `npm ci` 运行。
- 仅修改 5 个源码文件，未改动夹具、IPC 通道、公开导出、页面 DOM ID 与依赖。

应用方式：

```bash
cp -R 02_workspace_starter /tmp/snippet-fixed
cd /tmp/snippet-fixed
git apply --verbose /path/to/03_reference_solution/fix.patch
npm ci
node scripts/repro-bugs.js --user-data-dir=/tmp/snippet-fixed-repro
```

## 根因与修复对照

### 缺陷 1：复制去重失效与置顶顺序错乱

**根因**

1. `src/shared/normalize.js` 的 `clipFingerprint` 对原始剪贴板信封（含 `text/html/image/source`）
   直接做 JSON 哈希：同一内容经不同来源或带首尾空白/CRLF/全角变体时指纹不同，导致重复入库。
2. `src/main/core.js` 的 `ingestClipboard` 在首次读取索引快照后经过异步缩略图步骤再“读取最新索引并
   unshift”，没有串行化与二次去重检查；两个并发入库同时通过快照查重后各自追加，产生重复条目。
3. `src/main/order.js` 只按 `createdAt` 排序：去重命中时仅更新 `updatedAt`，因此旧条目不会置顶。
4. 上限裁剪发生在 `unshift` 之前且只在新条目分支执行：索引可达到 51 条，去重分支不裁剪，
   被淘汰条目的缩略图也从未移除。
5. 去重更新使用 `Date.now()`，同一毫秒内的连续事件无法保证确定的先后顺序。

**修复**

- `clipFingerprint` 改为按规范化可见文本哈希（`NFKC + 统一换行 + trim`，前缀 `text:`），
  图片片段按图片字节 SHA-256（前缀 `image:`）；与捕获来源无关。
- `core.js` 引入模块内 Promise 变更队列 `withMutationLock`，将 `init / ingestClipboard / deleteEntry`
  串行化；在锁内重新读取索引并二次查重。命中后保留原 ID、创建时间和缩略图，记录 `lastSource`，将 `updatedAt` 推进到
  `max(Date.now(), 全索引最大时间戳 + 1)` 并置顶。
- `order.js` 改为 `updatedAt` 倒序、`createdAt` 倒序、`id` 升序兜底。
- 新增 `commitEntries`：统一排序并截断到 `MAX_HISTORY`，对淘汰条目的缩略图先改名暂存、索引原子写入成功后
  再删除；索引写入失败则回滚暂存文件。去重、入库、上限淘汰都走同一提交路径。

### 缺陷 2：历史搜索防抖竞态与失焦唤起覆盖

**根因**

- `src/renderer/controller.js` 的 `performSearch` 在 `await api.search(query)` 返回后无条件调用
  `applySearchResponse`，没有请求序号或取消校验；旧慢请求返回时覆盖新结果与 `exportState`。
- `handleFocus` 使用 `blur` 时记录的旧关键词重新搜索并回填输入框；`exportCurrent` 使用可能已过期的
  `state.exportState.query`。

**修复**

- 引入单调递增 `requestSeq`：每次输入/调度、失焦唤起、删除刷新都使旧请求失效；`performSearch`
  携带 token，响应返回时校验 token 仍为最新且响应 `query` 与当前 `state.query.trim()` 一致，否则丢弃
  （过期错误同样不落 UI）。
- `handleFocus` 按当前输入重新调度。删除开始时清除防抖计时器，旧请求失效并释放加载状态。过期回调在设置 `loading` 前退出。列表更新后若选中项已消失，清空 `selectedId` 和详情。
- `exportCurrent` 使用当前 `state.query`；搜索响应与导出状态保持来自同一最新请求。

### 缺陷 3：附件图片路径漂移与删除条目缩略图残留

**根因**

- `src/main/thumbnail.js` 的 `toStoredThumbnailPath` 直接返回绝对路径，种子初始化与入库都把绝对路径
  写入 `index.json`；迁移 `userData` 后旧绝对路径失效。
- `core.js` 的 `deleteEntry` 只过滤并保存索引，不处理缩略图文件；上限淘汰同样不清理文件。
- `init` 不做一致性整理，孤儿文件与悬空引用会一直保留。

**修复**

- `toStoredThumbnailPath` 返回相对 `userData` 的 POSIX 路径（`thumbnails/<file>.png`）；
  `resolveAbsolute` 对相对路径检查解析结果是否越出 `userData`，对绝对路径直接返回原值。启动时先用 `normalizeStoredPath`
  将旧绝对路径（含外部路径但 `thumbnails/` 下存在同名文件的情况）迁移为相对路径，缺失文件返回 `null`。
- `deleteEntry` 在变更队列内执行：将待删缩略图原子改名为 `.deleting-*` 暂存文件 → 原子写入索引 →
  删除暂存文件；若改名或索引写入失败则回滚暂存文件并抛出错误，保证索引与文件同时成功或同时保留。
- `commitEntries` 在淘汰条目时复用同一暂存/提交/回滚机制清理不再被引用的缩略图。
- `init` 在锁内完成：修复/迁移条目路径，清理缺失缩略图的悬空引用（保留条目文本），排序并截断超限索引，
  扫描 `thumbnails/` 删除所有未被最终索引引用的文件（包括遗留 `.deleting-*`）。

## 修改文件清单

| 文件 | 变更摘要 |
| --- | --- |
| `src/shared/normalize.js` | 规范化内容指纹（文本 NFKC/换行/trim；图片字节哈希；来源无关） |
| `src/main/order.js` | `updatedAt` 倒序置顶 + 确定性兜底排序 |
| `src/main/thumbnail.js` | 相对 POSIX 存储路径、解析约束、旧路径迁移归一化 |
| `src/main/core.js` | 变更队列、锁内二次去重、单调时间戳、上限裁剪与缩略图清理、事务删除、启动一致性整理 |
| `src/renderer/controller.js` | 请求序号过期校验、focus 使用当前输入、导出使用当前关键词 |
