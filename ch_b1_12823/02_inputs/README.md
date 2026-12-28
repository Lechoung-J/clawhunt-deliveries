# 02_inputs · 输入数据与字段说明

本目录只包含自制的程序化参数数据与说明文档，没有任何第三方素材、真实品牌或外链资源。两份预设都通过 `03_reference_solution` 页面右上角的「输入预设」入口加载，评测者无需改源码。

| 文件 | 用途 |
| --- | --- |
| `default_lamp.json` | 默认输入：标准杆长、桌面 124×72 cm、暖白为默认色温，初始光轴落点在桌面内，光斑右缘被裁切 |
| `boundary_lamp.json` | 边界测试输入：28/26 cm 长臂、桌面 80×52 cm、光锥半角 32°、冷白为默认色温，初始覆盖区即超出桌面右侧并被裁切 |
| `schema.json` | JSON Schema（draft 2020-12）结构描述，供实现方做输入校验参考 |
| `schematic.svg` | 坐标约定与几何参数示意图（原创 SVG，可离线打开） |

## 1. 单位与坐标约定

- **长度单位**：`cm`；**场景单位**：`1 scene unit = 1 cm`。
- **角度单位**：`deg`（度）。
- **面积单位**：`cm²`。
- **坐标系**：右手系，X 向右（桌面宽度方向），Y 竖直向上，Z 朝向主视角（桌面深度方向）；桌面上表面为 `y = 0`，台灯底座中心位于桌面几何中心（原点）。
- **运动平面**：两节灯臂与灯头光轴都在 `z = 0` 的 X–Y 竖直平面内运动。
- **角度量取**：
  - `lowerArm`（下臂 θ₁）与 `upperArm`（上臂 θ₂）都是**自 +X 轴逆时针量取**的绝对方向角。
  - `headTilt`（灯头俯仰 φ）是光轴方向的绝对方向角；光轴指向桌面下方时为负值（例如 −90° 表示竖直向下）。
  - 两节机械夹角（included angle）= 两臂方向之间的最小夹角，取值 0°–180°，即 `|wrap(θ₂ − θ₁)|`。
- **几何链路**：
  - 肩关节 `P0 = (0, baseHeightCm)`；
  - 肘关节 `P1 = P0 + lowerArmLengthCm · (cos θ₁, sin θ₁)`；
  - 腕关节 `P2 = P1 + upperArmLengthCm · (cos θ₂, sin θ₂)`；
  - 颈杆方向 `α = θ₂ + neckAngleOffsetDeg = θ₂ + 14°`，单位向量 `n = (cos α, sin α)`。
  - 分叉点 `F = P2 + neckStemLengthCm · n`（`neckStemEnd`）。
  - 俯仰枢轴 `P3 = P2 + neckLengthCm · n`（`headPivot`）。拖动灯头时，双臂联动使 P3 跟随目标。调节俯仰时，P3 保持不动。
  - 发光面中心（光锥顶点）`A = P3 + lensOffsetCm · (cos φ, sin φ)`；
  - 光锥半角 `β = beam.coneHalfAngleDeg`，轴线方向 `d = (cos φ, sin φ)`。
- **光斑几何**：
  - 外接椭圆：光锥（半角 β）与平面 `y = 0` 的严格相交椭圆；
  - 覆盖区：外接椭圆与桌面矩形 `x ∈ [−width/2, width/2]`、`z ∈ [−depth/2, depth/2]` 的交集；
  - **光斑中心**：光轴射线与桌面 `y = 0` 的交点（光轴落点），即
    `O = A + d · (−A_y / d_y)`（要求 `d_y < 0`）。
  - 说明：当灯头倾斜时，圆锥与水平面的椭圆几何中心会向倾角方向偏移，与光轴落点不重合；本题的「光斑中心 / 中心坐标」统一指**光轴落点**，几何椭圆中心作为附加调试信息可单独提供。

### 灯头结构与校核点

从 P2 到 F 的主干长 2.5 cm，半径不超过 0.55 cm。U 形叉架在 F 处分向两侧，两支臂沿 `z = ±3.05 cm` 延伸到 P3 两侧的轴孔。P2 到 P3 的 8.5 cm 已包含主干。F 到 P3 的 6 cm 是中心线距离。

以 P3 为原点，沿光轴向前量取 `s`。灯罩后端位于 `s = −1.3 cm`，外半径为 1.15 cm，后盖向后最多再延伸 0.55 cm。前端位于 `s = 1.5 cm`，开口和装饰环的最大外半径为 2.45 cm。发光面中心 A（`lensApex`）位于 `s = 1.4 cm`，比前缘内收 0.1 cm。

初态下，标准预设的光轴落点在桌面内，边界预设的光轴落点在桌面外。两者都有一部分光斑照在桌面上。裁切只影响覆盖区和面积，光轴落点仍按射线与 `y = 0` 的交点计算。

![几何示意](schematic.svg)

## 2. 字段说明

### 2.1 顶层字段

| 字段 | 类型 | 单位 | 说明 / 取值范围 |
| --- | --- | --- | --- |
| `schemaVersion` | string | – | 固定 `"1.0.0"` |
| `id` | string | – | 预设唯一标识，`^[a-z][a-z0-9_]*$`；文件名与 `id` 必须一致 |
| `label` | string | – | 页面入口显示名（「标准选型」/「边界测试」） |
| `displayName` | string | – | 产品展示副标题 |
| `description` | string | – | 工况说明，可显示在状态提示中 |
| `units` | object | – | 单位声明，四项均固定为 `cm` / `deg` / `cm2` / `1 scene unit = 1 cm` |
| `coordinateSystem` | object | – | 坐标与角度约定说明文本（origin/x/y/z/angleConvention） |
| `lamp` | object | – | 台灯机械与光学参数，见 2.2 |
| `table` | object | – | 桌面尺寸，见 2.3 |
| `colorTemperatures` | object | – | 至少包含 `warm`、`cool` 两种色温配置，见 2.4 |
| `defaultColorTemp` | string | – | 该预设的初始色温：`"warm"` 或 `"cool"` |

### 2.2 `lamp` 字段

| 字段 | 类型 | 单位 | 取值范围 | 示例（默认） | 说明 |
| --- | --- | --- | --- | --- | --- |
| `baseHeightCm` | number | cm | 1–20 | 4.0 | 桌面到肩关节中心的竖直高度 |
| `lowerArmLengthCm` | number | cm | 8–60 | 26.0 | 下臂杆长（肩关节中心到肘关节中心） |
| `upperArmLengthCm` | number | cm | 8–60 | 24.0 | 上臂杆长（肘关节 P1 到腕关节 P2） |
| `neckLengthCm` | number | cm | 固定 | 8.5 | P2 到 P3 的总长 |
| `neckAngleOffsetDeg` | number | deg | 固定 | 14.0 | 颈杆相对上臂的逆时针偏角 |
| `neckStemLengthCm` | number | cm | 固定 | 2.5 | P2 到 F 的主干长度 |
| `lensOffsetCm` | number | cm | 固定 | 1.4 | P3 沿光轴到 A 的距离 |
| `joints.lowerArm` | object | deg | `minDeg < maxDeg`，`minDeg ≤ initialDeg ≤ maxDeg` | `{35, 100, 72}` | 下臂机械限位与初始角 |
| `joints.upperArm` | object | deg | 同上；**上臂上限必须覆盖 120° 验收点**（两份预设 `maxDeg = 120`） | `{-30, 120, 18}` | 上臂机械限位与初始角 |
| `joints.headTilt` | object | deg | 同上，取值应为负且 `maxDeg ≤ -30` | `{-116, -64, -84}` | 灯头俯仰限位与初始角 |
| `joints.*.minDeg / maxDeg / initialDeg` | number | deg | −360–360 | – | 关节限位与初始值 |
| `foldPose.lowerArmDeg` | number | deg | −90–180 | 18.0 / 16.0 | 折叠停靠姿态：下臂角（独立停靠位，不受拖拽限位限制） |
| `foldPose.upperArmDeg` | number | deg | −360–360 | −174.0 / −172.0 | 折叠停靠姿态：上臂角（分别等价于 +186° 和 +188°） |
| `foldPose.headTiltDeg` | number | deg | −360–360 | −165.0 / −158.0 | 折叠停靠姿态：灯头俯仰 |
| `beam.coneHalfAngleDeg` | number | deg | 5–60（不含 5） | 30.0 | 光锥半角 β（全锥角 = 2β） |
| `beam.softEdge` | number | – | 0.1–1 | 0.78 | 照度光斑边缘柔化比例：`softEdge·β` 以内为亮芯，到 β 平滑衰减到 0 |
| `beam.nominalLumens` | number | lm | 100–5000 | 720 | 标称光通量，仅用于照度强度缩放与读数展示 |

> 几何有效条件：灯头光轴需指向桌面下方（`d_y < 0`）且光锥不与桌面平行（`γ + β < 90°`，其中 `γ = arccos(−d_y)` 为光轴与竖直向下方向的夹角），否则外接椭圆退化为无界区域。两份预设在展开限位内的所有俯仰角都满足该条件，实现仍应处理退化情况（如显示「光锥未形成封闭光斑」）。

### 2.3 `table` 字段

| 字段 | 类型 | 单位 | 取值范围 | 示例（默认 / 边界） | 说明 |
| --- | --- | --- | --- | --- | --- |
| `widthCm` | number | cm | 30–300 | 124.0 / 80.0 | 桌面 X 方向宽度，范围 `[−width/2, +width/2]` |
| `depthCm` | number | cm | 30–300 | 72.0 / 52.0 | 桌面 Z 方向深度，范围 `[−depth/2, +depth/2]` |
| `thicknessCm` | number | cm | 0.5–20 | 3.0 / 3.0 | 桌面厚度（仅用于展示建模，桌面上表面仍为 y=0） |
| `surfaceY` | number | cm | 固定 0 | 0.0 | 桌面上表面高度 |

### 2.4 `colorTemperatures` 字段

键名为色温标识（`warm` / `cool`），每个值包含：

| 字段 | 类型 | 单位 | 取值范围 | 暖白示例 | 冷白示例 |
| --- | --- | --- | --- | --- | --- |
| `label` | string | – | 非空 | `暖白` | `冷白` |
| `kelvin` | number | K | 1000–12000 | 2700 | 5600 |
| `colorHex` | string | – | `#RRGGBB` | `#FFB067` | `#9CC8FF` |
| `intensity` | number | – | >0，≤4 | 1.0 | 1.0 |

## 3. 两份预设对比

| 参数 | `default_lamp`（标准选型） | `boundary_lamp`（边界测试） |
| --- | --- | --- |
| 下臂 / 上臂杆长 | 26 / 24 cm | 28 / 26 cm |
| 底座高度 | 4.0 cm | 4.4 cm |
| 下臂限位 / 初始 | 35°–100° / 72° | 30°–100° / 74° |
| 上臂限位 / 初始 | −30°–120° / 18° | −20°–120° / 24° |
| 灯头俯仰限位 / 初始 | −116°–−64° / −84° | −132°–−48° / −80° |
| 光锥半角 | 30° | 32° |
| 桌面尺寸 | 124 × 72 cm | 80 × 52 cm |
| 默认色温 | 暖白（2700 K） | 冷白（5600 K） |
| 初始 P3 的 (x, y) / cm | (38.07, 40.65) | (38.17, 47.12) |
| 初始 A 的 (x, y) / cm | (38.21, 39.26) | (38.41, 45.74) |
| 初始光轴落点 (x, z) / cm | (42.34, 0) | (46.48, 0) |
| 椭圆最右端 x / 桌面右缘 x（cm） | 66.74 / 62 | 79.60 / 40 |
| 预期边界现象 | 右侧裁切，光轴落点在桌面内 | 右侧裁切，光轴落点在桌面外 |

## 4. 样例数据（节选 `default_lamp.json`）

```json
{
  "id": "default_lamp",
  "lamp": {
    "baseHeightCm": 4.0,
    "lowerArmLengthCm": 26.0,
    "upperArmLengthCm": 24.0,
    "neckLengthCm": 8.5,
    "neckAngleOffsetDeg": 14.0,
    "neckStemLengthCm": 2.5,
    "lensOffsetCm": 1.4,
    "joints": {
      "lowerArm": { "minDeg": 35.0, "maxDeg": 100.0, "initialDeg": 72.0 },
      "upperArm": { "minDeg": -30.0, "maxDeg": 120.0, "initialDeg": 18.0 },
      "headTilt": { "minDeg": -116.0, "maxDeg": -64.0, "initialDeg": -84.0 }
    },
    "foldPose": { "lowerArmDeg": 18.0, "upperArmDeg": -174.0, "headTiltDeg": -165.0 },
    "beam": { "coneHalfAngleDeg": 30.0, "softEdge": 0.78, "nominalLumens": 720 }
  },
  "table": { "widthCm": 124.0, "depthCm": 72.0, "thicknessCm": 3.0, "surfaceY": 0.0 },
  "defaultColorTemp": "warm"
}
```

## 5. 异常与校验约定

- 加载预设时若文件缺失、网络失败、JSON 语法错误或字段校验不通过，页面应回退到内置的同名副本，并在界面给出非阻塞提示；不得白屏。
- 若输入中的限位、杆长或色温配置非法（例如 `minDeg ≥ maxDeg`、`initialDeg` 超出限位、未知色温键），应视为无效预设。
- 拖拽目标超出可达范围或触及关节限位时，灯头停在可达的最近可行位姿并给出限位反馈，不得越界或让页面卡死。
- 光轴不指向桌面或光锥与桌面不形成封闭交点时，不绘制错误的椭圆，显示明确的无数值提示。
