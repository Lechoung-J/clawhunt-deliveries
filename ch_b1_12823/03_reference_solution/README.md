# 03_reference_solution · 折叠台灯选型台参考实现

本目录是《折叠台灯选型台》的原创参考成品：Three.js `0.187.0` + WebGL2 的 3D 产品展示与双关节限位交互页面。所有几何、材质、纹理与颜色均由代码程序化生成，不包含任何外部图片、字体、品牌或联网请求。

## 1. 快速开始

环境：Node.js 26.12.1 / npm 11.20.0（其他 Node 20+ 与 npm 10+ 亦可）；验收使用本机 `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` 无头模式。

```bash
# 在 03_reference_solution/ 目录
npm ci                 # 按 package-lock.json 安装依赖
npm run build          # 构建纯离线 dist/
npm test               # 16 项运动学/状态机单元测试
npm run serve          # 启动独立 Node 标准库静态服务器（默认 http://127.0.0.1:8787）
```

> 仅复制 `03_reference_solution/` 到干净目录也能独立构建与测试：当缺少同级 `../02_inputs/` 时，构建脚本与测试会自动回退读取 `inputs/` 中与 `02_inputs/` 同字节的构建快照；存在 `../02_inputs/` 时始终优先读取它。

`dist/` 是完全自包含的纯离线产物，可以单独复制到任意空目录运行，不依赖本目录的 `node_modules`：

```bash
cp -R dist /tmp/lamp-dist-alone
cd /tmp/lamp-dist-alone
node serve.mjs --dir . --port 8787    # 或 node serve.mjs --port 0 自动选端口
# 浏览器打开 http://127.0.0.1:8787/
```

`dist/` 内容：

| 路径 | 说明 |
| --- | --- |
| `index.html` | 页面结构（无外部资源引用） |
| `assets/app.js` | esbuild 打包的 ESM（含 Three.js r187 与全部业务源码） |
| `assets/styles.css` | 界面样式 |
| `data/default_lamp.json`、`data/boundary_lamp.json` | 与 `../02_inputs/` 同字节的输入预设，页面入口直接切换 |
| `serve.mjs` | 独立 Node 标准库静态服务器（仅回环地址，零第三方依赖） |
| `THIRD_PARTY_NOTICES.txt` | 随 dist 附带的 Three.js MIT 声明 |
| `BUILD_MANIFEST.json` | dist 文件大小与 SHA-256 清单 |

## 2. 无头自动化验收

```bash
# 使用随附静态服务器 + 无头 Chrome，在 1280×720 与 1440×900 下跑完整预设操作序列
node scripts/verify_headless.js \
  --dist dist \
  --log-dir ../../04_rubric/evidence \
  --shot-dir ../../04_rubric/screenshots \
  --shot-copy ../../evidence_screenshots \
  --resolutions 1280x720,1440x900
```

- 脚本通过 `dist/serve.mjs` 在 `127.0.0.1` 随机端口提供页面；
- Chrome 以 `--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"` 启动，并通过 Playwright 路由守卫阻断并记录一切非本地请求；
- 所有拖拽/点击/键盘操作均为真实浏览器输入事件，不使用修改状态的调试方法；
- 脚本输出 `assertion_log.json`、`requests_log.json`、`console_log.json` 与双分辨率截图；
- 可用 `--chrome <path>` 指定浏览器，或设置环境变量 `CHROME_PATH`。

## 3. 代码结构

```
src/
  index.html              页面结构与无障碍属性
  styles.css              深色选型台界面样式（两档分辨率适配）
  main.js                 入口：事件绑定、动画帧、DOM 同步、只读调试接口
  app/
    kinematics.js         纯几何：正/逆运动学（带限位连续求解）、光锥-平面求交、多边形裁切
    state.js              单一事实来源状态机：拖拽/色温/俯仰/折叠/展开/重置/派生
    inputs.js             预设加载：fetch data/*.json，失败回退构建期内联副本
    renderer.js           Three.js 场景：程序化台灯/桌面、照度光斑着色器、3D 覆盖标注、三相机
    overlays.js           侧视图/俯视图 2D 标注叠加层（角度弧、限位徽标、覆盖区、中心坐标）
scripts/
  build.js                校验输入 → esbuild 打包（内联同源输入副本）→ 复制资源 → dist 清单
  serve.js                独立 Node 标准库静态服务器（构建时复制为 dist/serve.mjs）
  verify_headless.js      双分辨率无头 Chrome 验收脚本
test/
  kinematics.test.js      运动学、覆盖区、折叠路径、重置、色温保留等单元测试
```

### 3.1 核心模型

- **坐标系**：`1 scene unit = 1 cm`；X 向右、Y 向上、Z 朝向主视角；桌面几何中心为原点，桌面上表面 `y = 0`；灯臂在 `z = 0` 的 X–Y 平面内运动。
- **双关节逆运动学**：`solveConstrainedIK` 枚举矩形限位域上的全局候选（两连杆解析解两支、四条边 1D 驻点、四个角点），按 `残差 + 0.12 cm/° × 关节位移` 评分，既严格停在限位边界，又保持当前装配分支不跳变。
- **光锥-桌面求交**：严格解析计算倾斜圆锥与水平面的椭圆（中心、长短半轴、方向），与桌面矩形做 Sutherland–Hodgman 裁切得到覆盖区多边形与面积；`spotCenter` 定义为光轴与桌面交点（光轴落点）。
- **折叠路径**：上臂沿“向上翻越”的连续角路径收拢（避免靠近 0° 时穿过桌面），展开严格沿折叠路径逆向返回；折叠前姿态（含连续角）完整保存。
- **单一事实来源**：`state` 只经状态转移函数更新；`deriveState(state)` 同时供给 Three.js 场景、侧视/俯视 2D 标注、DOM 读数、README 浮标与 `__LAMP_DEBUG__.getSnapshot()`。

### 3.2 只读调试接口（`window.__LAMP_DEBUG__`）

| 成员 | 说明 |
| --- | --- |
| `ready` | 首帧与初始预设就绪为 `true` |
| `getSnapshot()` | 当前状态与派生数据深拷贝（姿态、限位、覆盖区、标注审计、运行时计数等） |
| `getHeadClientPoint()` | P3 俯仰枢轴的客户端坐标与场景坐标 |
| `projectMainToClient(x,y,z)` | 场景点 → 主视口客户端坐标 |
| `getOverlayAudit()` | 最近一次侧视/俯视叠加层绘制记录 |
| `getListenerCounts()` | 事件监听绑定计数（重置幂等校验） |
| `getContextInfo()` | WebGL2 上下文信息 |
| `getCamera()` | 主视口相机参数 |

对象被 `Object.freeze` 冻结，不含任何修改状态的方法；快照每次返回深拷贝。

### 3.3 交互与状态机

| 状态 | 触发 | 行为 |
| --- | --- | --- |
| `open` | 初始 / 重置 / 展开完成 | 可拖拽灯头、调节俯仰、切换色温、折叠 |
| `folding` | 点击「折叠收起」 | 约 720 ms 缓动到 `foldPose`，照明前 45% 淡出，覆盖标注隐藏；禁止拖拽/俯仰/再次折叠 |
| `folded` | 折叠动画完成 | 灯灭、无覆盖；按钮变「展开台灯」；拖拽被忽略；色温可切换但姿态不变 |
| `unfolding` | 点击「展开台灯」 | 约 680 ms 沿原路径逆向展开，末段 45% 照明淡入；完成后恢复折叠前姿态 |

## 4. 测试与验收结果摘要

- 单元测试：`npm test` → 16/16 通过（限位、IK 连续性、光锥几何、裁切、折叠/展开路径不穿桌、色温保留、重置清理）。
- 无头 Chrome 验收：在 1280×720 与 1440×900 下共 208 项断言全部通过，包含：
  - 上臂拖过 `120°` 限位停在 `120.0°`（容差 ±0.05°）；
  - 切换色温前后角度差 `< 1e-9°`、覆盖区差 `< 1e-9`；
  - 俯视光斑中心与独立计算的光轴落点差 `< 0.001` 场景单位（要求 `< 1`）；
  - 折叠/展开恢复姿态误差 `< 0.001°`，重置后零动画/零定时器/零激活指针；
  - 零外部请求、零控制台 error/warning、零未捕获异常。
- 详细日志与截图见 `../04_rubric/evidence/` 与 `../04_rubric/screenshots/`。

## 灯头几何与复验

P2 是腕关节，F 是颈杆分叉点。P3 是俯仰和拖动枢轴。求解时把上臂与固定偏角颈杆合成 P1→P3，再扣除方向偏差得到上臂角。光锥从发光面中心 A 出发。标准初态光斑右缘超出桌面，拖到 (28,30) 后覆盖区完整。

两预设在展开限位网格和初态、角点出发的折叠轨迹上，灯罩及后盖到两臂、关节、主干、双侧叉架、分层底座和桌面的欧氏间隙均须严格大于 0.3 cm。转轴与轴孔的装配接触除外。
