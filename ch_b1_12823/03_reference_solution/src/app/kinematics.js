/**
 * 折叠台灯选型台 · 纯几何与运动学模块
 *
 * 坐标约定（与 02_inputs/README.md 一致）：
 *   - 场景单位：1 unit = 1 cm
 *   - X 向右，Y 竖直向上，Z 朝向主视角；桌面上表面 y = 0，桌面几何中心为原点
 *   - 灯臂在 z = 0 的 X–Y 平面内运动
 *   - 下臂角 θ1、上臂角 θ2：在 X–Y 平面内自 +X 轴逆时针量取（度）
 *   - 灯头俯仰 φ：光轴绝对方向角（度），指向下方时为负
 *
 * 本模块不依赖 Three.js 或任何浏览器 API，可在 Node 中直接单测。
 */

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;
export const EPS = 1e-9;

// 旋转体的局部轴向坐标、半径及叉架尺寸（cm），供渲染和碰撞测试共用。
export const HEAD_GEOMETRY = Object.freeze({
  s0: -1.3, s1: 1.5, r0: 1.15, r1: 2.45, capDepth: 0.55,
  stemRadius: 0.5, forkRadius: 0.22, forkZ: 3.05,
});

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function wrapDeg180(deg) {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (a === -180) a = 180;
  return a;
}

export function roundTo(value, digits = 2) {
  const f = 10 ** digits;
  return Math.round((value + Number.EPSILON) * f) / f;
}

export function formatSignedDeg(deg, digits = 1) {
  const v = roundTo(deg, digits);
  const s = Math.abs(v).toFixed(digits);
  if (v < 0) return `−${s}°`;
  return `${s}°`;
}

export function formatDeg(deg, digits = 1) {
  return `${roundTo(deg, digits).toFixed(digits)}°`;
}

export function formatNumber(value, digits = 1) {
  return roundTo(value, digits).toFixed(digits);
}

/** 输入预设的静态校验（与 02_inputs/schema.json 对齐的轻量运行时校验）。 */
export function validateInputPreset(input) {
  const errors = [];
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const isStr = (v) => typeof v === 'string' && v.length > 0;

  if (!input || typeof input !== 'object') {
    return { ok: false, errors: ['输入预设不是 JSON 对象'] };
  }
  if (input.schemaVersion !== '1.0.0') errors.push('schemaVersion 必须为 1.0.0');
  if (!isStr(input.id) || !/^[a-z][a-z0-9_]*$/.test(input.id)) errors.push('id 非法');
  if (!isStr(input.label)) errors.push('label 缺失');

  const lamp = input.lamp;
  if (!lamp || typeof lamp !== 'object') {
    errors.push('lamp 缺失');
  } else {
    const positive = [
      ['baseHeightCm', 1, 20],
      ['lowerArmLengthCm', 8, 60],
      ['upperArmLengthCm', 8, 60],
    ];
    for (const [key, min, max] of positive) {
      if (!isNum(lamp[key]) || lamp[key] < min || lamp[key] > max) {
        errors.push(`lamp.${key} 需在 [${min}, ${max}] 内`);
      }
    }
    const fixed = { neckLengthCm: 8.5, neckAngleOffsetDeg: 14, neckStemLengthCm: 2.5, lensOffsetCm: 1.4 };
    for (const [key, value] of Object.entries(fixed)) {
      if (lamp[key] !== value) errors.push(`lamp.${key} 必须为 ${value}`);
    }
    const joints = lamp.joints;
    if (!joints || typeof joints !== 'object') {
      errors.push('lamp.joints 缺失');
    } else {
      for (const key of ['lowerArm', 'upperArm', 'headTilt']) {
        const j = joints[key];
        if (!j || typeof j !== 'object') {
          errors.push(`lamp.joints.${key} 缺失`);
          continue;
        }
        if (![j.minDeg, j.maxDeg, j.initialDeg].every(isNum)) {
          errors.push(`lamp.joints.${key} 角度必须为有限数值`);
          continue;
        }
        if (!(j.minDeg < j.maxDeg)) errors.push(`lamp.joints.${key} 需满足 minDeg < maxDeg`);
        if (j.initialDeg < j.minDeg || j.initialDeg > j.maxDeg) {
          errors.push(`lamp.joints.${key}.initialDeg 超出限位范围`);
        }
      }
    }
    const fold = lamp.foldPose;
    if (!fold || !['lowerArmDeg', 'upperArmDeg', 'headTiltDeg'].every((k) => isNum(fold[k]))) {
      errors.push('lamp.foldPose 缺失或含非数值');
    }
    const beam = lamp.beam;
    if (!beam || !isNum(beam.coneHalfAngleDeg) || beam.coneHalfAngleDeg <= 5 || beam.coneHalfAngleDeg > 60) {
      errors.push('lamp.beam.coneHalfAngleDeg 需在 (5, 60] 内');
    } else {
      if (!isNum(beam.softEdge) || beam.softEdge <= 0.1 || beam.softEdge > 1) {
        errors.push('lamp.beam.softEdge 需在 (0.1, 1] 内');
      }
      if (!isNum(beam.nominalLumens) || beam.nominalLumens < 100 || beam.nominalLumens > 5000) {
        errors.push('lamp.beam.nominalLumens 需在 [100, 5000] 内');
      }
    }
  }

  const table = input.table;
  if (!table || typeof table !== 'object') {
    errors.push('table 缺失');
  } else {
    if (!isNum(table.widthCm) || table.widthCm < 30 || table.widthCm > 300) errors.push('table.widthCm 非法');
    if (!isNum(table.depthCm) || table.depthCm < 30 || table.depthCm > 300) errors.push('table.depthCm 非法');
    if (!isNum(table.thicknessCm) || table.thicknessCm < 0.5 || table.thicknessCm > 20) {
      errors.push('table.thicknessCm 非法');
    }
    if (table.surfaceY !== 0) errors.push('table.surfaceY 必须为 0');
  }

  const temps = input.colorTemperatures;
  if (!temps || typeof temps !== 'object' || !temps.warm || !temps.cool) {
    errors.push('colorTemperatures 需包含 warm 与 cool');
  } else {
    for (const key of ['warm', 'cool']) {
      const c = temps[key];
      if (!isStr(c.label)) errors.push(`colorTemperatures.${key}.label 缺失`);
      if (!isNum(c.kelvin) || c.kelvin < 1000 || c.kelvin > 12000) errors.push(`colorTemperatures.${key}.kelvin 非法`);
      if (!isStr(c.colorHex) || !/^#[0-9A-Fa-f]{6}$/.test(c.colorHex)) {
        errors.push(`colorTemperatures.${key}.colorHex 非法`);
      }
      if (!isNum(c.intensity) || c.intensity <= 0 || c.intensity > 4) {
        errors.push(`colorTemperatures.${key}.intensity 非法`);
      }
    }
  }
  if (!['warm', 'cool'].includes(input.defaultColorTemp)) {
    errors.push('defaultColorTemp 必须为 warm 或 cool');
  }
  if (!input.units || !input.coordinateSystem) errors.push('units / coordinateSystem 缺失');

  return { ok: errors.length === 0, errors };
}

/** 正运动学：由双关节角与灯头俯仰得到所有关节、发光面与光轴。 */
export function forwardKinematics(pose, input) {
  const { lamp } = input;
  const theta1 = pose.lowerArmDeg;
  const theta2 = pose.upperArmDeg;
  const phi = pose.headTiltDeg;
  const r1 = theta1 * DEG2RAD;
  const r2 = theta2 * DEG2RAD;
  const rp = phi * DEG2RAD;

  const shoulder = { x: 0, y: lamp.baseHeightCm, z: 0 };
  const elbow = {
    x: shoulder.x + lamp.lowerArmLengthCm * Math.cos(r1),
    y: shoulder.y + lamp.lowerArmLengthCm * Math.sin(r1),
    z: 0,
  };
  const wrist = {
    x: elbow.x + lamp.upperArmLengthCm * Math.cos(r2),
    y: elbow.y + lamp.upperArmLengthCm * Math.sin(r2),
    z: 0,
  };
  const axis = { x: Math.cos(rp), y: Math.sin(rp), z: 0 };
  const neck = (theta2 + lamp.neckAngleOffsetDeg) * DEG2RAD;
  const alongNeck = (length) => ({
    x: wrist.x + length * Math.cos(neck),
    y: wrist.y + length * Math.sin(neck), z: 0,
  });
  const neckStemEnd = alongNeck(lamp.neckStemLengthCm);
  const headPivot = alongNeck(lamp.neckLengthCm);
  const lensApex = {
    x: headPivot.x + lamp.lensOffsetCm * axis.x,
    y: headPivot.y + lamp.lensOffsetCm * axis.y,
    z: 0,
  };

  const includedAngleDeg = Math.abs(wrapDeg180(theta2 - theta1));

  return {
    shoulder,
    elbow,
    wrist,
    neckStemEnd,
    headPivot,
    lensApex,
    axis,
    lowerArmDeg: theta1,
    upperArmDeg: theta2,
    headTiltDeg: phi,
    includedAngleDeg,
    limits: {
      lowerArm: { ...lamp.joints.lowerArm },
      upperArm: { ...lamp.joints.upperArm },
      headTilt: { ...lamp.joints.headTilt },
    },
  };
}

/**
 * 带箱式关节限位的双连杆平面逆运动学。
 *
 * 输入目标点 target={x,y}，求解使灯头关节 P3 尽量接近 target 的
 * (θ1, θ2)，并严格满足 θ1 ∈ [min1,max1]、θ2 ∈ [min2,max2]。
 *
 * 方法：目标函数 |P3(θ1,θ2) − T|² 在矩形约束域上的全局极小点只可能出现在：
 *   1) 内部驻点（两连杆解析 IK 的两支解）；
 *   2) 四条边上的 1D 驻点（固定一关节，另一关节指向目标）；
 *   3) 四个角点。
 * 枚举所有候选并比较残差；当多个解残差相同（如双支 IK 均可行）时，
 * 取与当前姿态角距离最近者，从而在连续拖拽时保持分支稳定、不跳变。
 */
export function solveConstrainedIK(target, currentPose, input) {
  const { lamp } = input;
  const P0 = { x: 0, y: lamp.baseHeightCm };
  const L1 = lamp.lowerArmLengthCm;
  // P1→P3 是随 θ₂ 刚性转动的向量。用它的长度和方向求解，再换回上臂角。
  const offset = lamp.neckAngleOffsetDeg * DEG2RAD;
  const vx = lamp.upperArmLengthCm + lamp.neckLengthCm * Math.cos(offset);
  const vy = lamp.neckLengthCm * Math.sin(offset);
  const L2 = Math.hypot(vx, vy);
  const bias = Math.atan2(vy, vx) * RAD2DEG;
  const lim1 = lamp.joints.lowerArm;
  const lim2 = lamp.joints.upperArm;
  const min1 = lim1.minDeg;
  const max1 = lim1.maxDeg;
  const min2 = lim2.minDeg + bias;
  const max2 = lim2.maxDeg + bias;
  const T = { x: target.x, y: target.y };

  const candidates = [];
  const add = (a, b, kind) => {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return;
    const aIn = a >= min1 - 1e-7 && a <= max1 + 1e-7;
    const bIn = b >= min2 - 1e-7 && b <= max2 + 1e-7;
    if (!aIn || !bIn) return;
    const ca = clamp(a, min1, max1);
    const cb = clamp(b, min2, max2);
    const p1x = P0.x + L1 * Math.cos(ca * DEG2RAD);
    const p1y = P0.y + L1 * Math.sin(ca * DEG2RAD);
    const p3x = p1x + L2 * Math.cos(cb * DEG2RAD);
    const p3y = p1y + L2 * Math.sin(cb * DEG2RAD);
    const residual = Math.hypot(p3x - T.x, p3y - T.y);
    const dx = T.x - P0.x;
    const dy = T.y - P0.y;
    const r = Math.hypot(dx, dy);
    let axial = 0;
    if (r > 1e-9) {
      axial = (dx * (p3x - P0.x) + dy * (p3y - P0.y)) / r;
    }
    const curA = currentPose ? currentPose.lowerArmDeg : lim1.initialDeg;
    const curB = currentPose ? currentPose.upperArmDeg : lim2.initialDeg;
    const travel = Math.abs(wrapDeg180(ca - curA)) + Math.abs(wrapDeg180(cb - bias - curB));
    candidates.push({ a: ca, b: cb, kind, residual, travel, axial });
  };

  // 1) 内部驻点：解析两连杆 IK（两支）
  const dx = T.x - P0.x;
  const dy = T.y - P0.y;
  const r = Math.hypot(dx, dy);
  if (r > 1e-9) {
    const base = Math.atan2(dy, dx);
    const rClamped = clamp(r, Math.abs(L1 - L2), L1 + L2);
    const cosA = clamp((L1 * L1 + rClamped * rClamped - L2 * L2) / (2 * L1 * rClamped), -1, 1);
    const A = Math.acos(cosA);
    for (const s of [1, -1]) {
      const t1 = base + s * A;
      const ex = P0.x + L1 * Math.cos(t1);
      const ey = P0.y + L1 * Math.sin(t1);
      const t2 = Math.atan2(rClamped * Math.sin(base) + P0.y - ey, rClamped * Math.cos(base) + P0.x - ex);
      add(t1 * RAD2DEG, t2 * RAD2DEG, 'interior');
    }
  }

  // 2) 四条边上的 1D 驻点
  for (const a of [min1, max1]) {
    const p1x = P0.x + L1 * Math.cos(a * DEG2RAD);
    const p1y = P0.y + L1 * Math.sin(a * DEG2RAD);
    const t2 = Math.atan2(T.y - p1y, T.x - p1x);
    add(a, clamp(t2 * RAD2DEG, min2, max2), 'edge-lower');
  }
  for (const b of [min2, max2]) {
    const tx = T.x - P0.x - L2 * Math.cos(b * DEG2RAD);
    const ty = T.y - P0.y - L2 * Math.sin(b * DEG2RAD);
    const t1 = Math.atan2(ty, tx);
    add(clamp(t1 * RAD2DEG, min1, max1), b, 'edge-upper');
  }

  // 3) 四个角点
  for (const a of [min1, max1]) {
    for (const b of [min2, max2]) add(a, b, 'corner');
  }

  if (candidates.length === 0) {
    return {
      lowerArmDeg: lim1.initialDeg,
      upperArmDeg: lim2.initialDeg,
      residual: Infinity,
      reachable: false,
      clamped: { lowerArm: false, upperArm: false },
      solutionKind: 'none',
      candidatesEvaluated: 0,
    };
  }

  // 连续性优先评分：残差（cm）+ λ·关节角位移（deg）。
  // 当同一目标的两支 IK 都可行（残差均为 0）或某支被限位截断时，
  // 优先保持当前装配分支，避免拖拽过程中灯臂突然翻转；目标远离且另一支明显更优时才切换。
  const TRAVEL_WEIGHT_CM_PER_DEG = 0.14;
  for (const c of candidates) {
    c.cost = c.residual + TRAVEL_WEIGHT_CM_PER_DEG * c.travel;
  }
  candidates.sort((a, b) => {
    if (Math.abs(a.cost - b.cost) > 1e-6) return a.cost - b.cost;
    if (Math.abs(a.residual - b.residual) > 1e-6) return a.residual - b.residual;
    if (Math.abs(a.travel - b.travel) > 1e-6) return a.travel - b.travel;
    return 0;
  });
  const best = candidates[0];
  const atBoundary1 = Math.abs(best.a - min1) < 1e-3 || Math.abs(best.a - max1) < 1e-3;
  const atBoundary2 = Math.abs(best.b - min2) < 1e-3 || Math.abs(best.b - max2) < 1e-3;
  const limited = best.residual > 0.05;
  const EPS_CLAMP = 0.02;

  return {
    lowerArmDeg: roundTo(best.a, 6),
    upperArmDeg: roundTo(best.b - bias, 6),
    residual: best.residual,
    reachable: best.residual <= EPS_CLAMP,
    clamped: {
      lowerArm: atBoundary1 && limited,
      upperArm: atBoundary2 && limited,
    },
    solutionKind: best.kind,
    candidatesEvaluated: candidates.length,
  };
}

/** 光轴与桌面 y=0 的交点（光轴落点 = 光斑中心）。 */
export function computeAxisLanding(fk) {
  const apex = fk.lensApex;
  const d = fk.axis;
  if (!(apex.y > 0) || !(d.y < -1e-6)) return null;
  const t = -apex.y / d.y;
  if (!(t > 0)) return null;
  return { x: apex.x + d.x * t, z: apex.z + d.z * t };
}

/** 多边形面积（鞋带公式，输入 [{x,z}]）。 */
export function polygonArea(points) {
  if (!points || points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.z - b.x * a.z;
  }
  return Math.abs(sum) / 2;
}

/** Sutherland–Hodgman：凸多边形对矩形 [minX,maxX]×[minZ,maxZ] 裁切。 */
export function clipPolygonToRect(points, minX, maxX, minZ, maxZ) {
  const edges = [
    { inside: (p) => p.x >= minX - 1e-9, intersect: (a, b) => intersectX(a, b, minX) },
    { inside: (p) => p.x <= maxX + 1e-9, intersect: (a, b) => intersectX(a, b, maxX) },
    { inside: (p) => p.z >= minZ - 1e-9, intersect: (a, b) => intersectZ(a, b, minZ) },
    { inside: (p) => p.z <= maxZ + 1e-9, intersect: (a, b) => intersectZ(a, b, maxZ) },
  ];
  let output = points.map((p) => ({ x: p.x, z: p.z }));
  for (const edge of edges) {
    if (output.length === 0) break;
    const input = output;
    output = [];
    for (let i = 0; i < input.length; i += 1) {
      const cur = input[i];
      const prev = input[(i + input.length - 1) % input.length];
      const curIn = edge.inside(cur);
      const prevIn = edge.inside(prev);
      if (curIn) {
        if (!prevIn) output.push(edge.intersect(prev, cur));
        output.push(cur);
      } else if (prevIn) {
        output.push(edge.intersect(prev, cur));
      }
    }
  }
  return dedupePolygon(output);
}

function intersectX(a, b, x) {
  const t = (x - a.x) / (b.x - a.x || 1e-12);
  return { x, z: a.z + (b.z - a.z) * t };
}

function intersectZ(a, b, z) {
  const t = (z - a.z) / (b.z - a.z || 1e-12);
  return { x: a.x + (b.x - a.x) * t, z };
}

function dedupePolygon(points) {
  const out = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 1e-7) out.push(p);
  }
  if (out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.z - last.z) <= 1e-7) out.pop();
  }
  return out;
}

/**
 * 光锥与桌面相交：返回严格的外接椭圆参数、裁切后的覆盖区多边形、
 * 面积、光轴落点（光斑中心）等。
 *
 * 数学推导（一般三维圆锥，光轴在 X–Y 平面内）：
 *   光锥顶点 A=(ax, ay, 0)，轴线单位向量 d=(dx, dy, 0)，半角 β，H=ay>0。
 *   平面 y=0 上的点 P 在锥面上当且仅当 ((P−A)·d)² = cos²β·|P−A|²。
 *   记 γ = arccos(−dy) 为光轴与竖直向下方向的夹角，C = cos²β − sin²γ > 0 时
 *   交线是有限椭圆（γ+β<90°）：
 *     几何中心  = (A_xz) + H·(−d_y)·d_h / C
 *     沿 d_h 方向半轴  a∥ = H·sinβ·cosβ / C
 *     垂直 d_h 方向半轴 a⊥ = H·sinβ / √C
 *   光轴落点（光斑中心） O = A + d·(−A_y / d_y)，倾斜时并不等于椭圆几何中心。
 */
export function computeCoverage(pose, input) {
  const fk = forwardKinematics(pose, input);
  const apex = fk.lensApex;
  const d = fk.axis;
  const H = apex.y;
  const betaDeg = input.lamp.beam.coneHalfAngleDeg;
  const beta = betaDeg * DEG2RAD;

  if (!(H > 0) || !(d.y < -1e-6)) {
    return {
      active: false,
      reason: '光轴未指向桌面或发光面低于桌面',
      fk,
    };
  }

  const downCos = clamp(-d.y, -1, 1);
  const gamma = Math.acos(downCos);
  const cosB = Math.cos(beta);
  const sinB = Math.sin(beta);
  const k = cosB * cosB;
  const C = k - Math.sin(gamma) ** 2;

  if (!(C > 1e-4)) {
    return {
      active: false,
      reason: '光锥与桌面不形成封闭椭圆（γ + β ≥ 90°）',
      fk,
      gammaDeg: gamma * RAD2DEG,
    };
  }

  const axisLanding = computeAxisLanding(fk);

  const dh = { x: d.x, z: d.z };
  const dhLen = Math.hypot(dh.x, dh.z);
  let parallelDir;
  if (dhLen > 1e-9) {
    parallelDir = { x: dh.x / dhLen, z: dh.z / dhLen };
  } else {
    parallelDir = { x: 1, z: 0 };
  }
  const perpDir = { x: -parallelDir.z, z: parallelDir.x };

  const u0 = { x: (-H * d.y * dh.x) / C, z: (-H * d.y * dh.z) / C };
  const ellipseCenter = { x: apex.x + u0.x, z: apex.z + u0.z };
  const semiParallel = (H * sinB * cosB) / C;
  const semiPerpendicular = (H * sinB) / Math.sqrt(C);

  const samples = 720;
  const ellipsePoints = [];
  for (let i = 0; i < samples; i += 1) {
    const t = (i / samples) * Math.PI * 2;
    const cp = Math.cos(t) * semiParallel;
    const sp = Math.sin(t) * semiPerpendicular;
    ellipsePoints.push({
      x: ellipseCenter.x + parallelDir.x * cp + perpDir.x * sp,
      z: ellipseCenter.z + parallelDir.z * cp + perpDir.z * sp,
    });
  }

  const W = input.table.widthCm;
  const D = input.table.depthCm;
  const minX = -W / 2;
  const maxX = W / 2;
  const minZ = -D / 2;
  const maxZ = D / 2;

  const clippedPolygon = clipPolygonToRect(ellipsePoints, minX, maxX, minZ, maxZ);
  const fullEllipseAreaCm2 = Math.PI * semiParallel * semiPerpendicular;
  // 是否裁切由椭圆几何跨度直接判定，避免多边形面积采样误差导致误报
  const reachX = Math.abs(semiParallel * parallelDir.x) + Math.abs(semiPerpendicular * perpDir.x);
  const reachZ = Math.abs(semiParallel * parallelDir.z) + Math.abs(semiPerpendicular * perpDir.z);
  const clippedBy = {
    x: ellipseCenter.x + reachX > maxX + 1e-6 || ellipseCenter.x - reachX < minX - 1e-6,
    z: ellipseCenter.z + reachZ > maxZ + 1e-6 || ellipseCenter.z - reachZ < minZ - 1e-6,
  };
  const clipped = clippedBy.x || clippedBy.z;
  const areaCm2 = clipped ? polygonArea(clippedPolygon) : fullEllipseAreaCm2;

  const spotCenter = { x: axisLanding.x, z: axisLanding.z };
  const spotInsideTable =
    Math.abs(spotCenter.x) <= maxX && Math.abs(spotCenter.z) <= maxZ;

  const rel = { x: spotCenter.x - ellipseCenter.x, z: spotCenter.z - ellipseCenter.z };
  const along = (rel.x * parallelDir.x + rel.z * parallelDir.z) / semiParallel;
  const across = (rel.x * perpDir.x + rel.z * perpDir.z) / semiPerpendicular;
  const spotInsideEllipse = along * along + across * across <= 1 + 1e-9;
  const ellipseCenterToSpotDistance = Math.hypot(rel.x, rel.z);

  let polyMinX = Infinity;
  let polyMaxX = -Infinity;
  let polyMinZ = Infinity;
  let polyMaxZ = -Infinity;
  for (const p of clippedPolygon) {
    polyMinX = Math.min(polyMinX, p.x);
    polyMaxX = Math.max(polyMaxX, p.x);
    polyMinZ = Math.min(polyMinZ, p.z);
    polyMaxZ = Math.max(polyMaxZ, p.z);
  }
  if (!Number.isFinite(polyMinX)) {
    polyMinX = 0;
    polyMaxX = 0;
    polyMinZ = 0;
    polyMaxZ = 0;
  }

  return {
    active: true,
    reason: null,
    fk,
    betaDeg,
    gammaDeg: gamma * RAD2DEG,
    axis: { x: d.x, y: d.y, z: d.z },
    apex: { x: apex.x, y: apex.y, z: apex.z },
    axisLanding: { x: axisLanding.x, z: axisLanding.z },
    spotCenter,
    ellipseCenter,
    ellipse: {
      center: { x: ellipseCenter.x, z: ellipseCenter.z },
      semiParallelCm: semiParallel,
      semiPerpendicularCm: semiPerpendicular,
      parallelDir,
      perpDir,
      rotationDeg: Math.atan2(parallelDir.z, parallelDir.x) * RAD2DEG,
      fullAreaCm2: fullEllipseAreaCm2,
      samples: ellipsePoints,
    },
    polygon: clippedPolygon,
    polygonBounds: { minX: polyMinX, maxX: polyMaxX, minZ: polyMinZ, maxZ: polyMaxZ },
    areaCm2,
    fullEllipseAreaCm2,
    clipped,
    clippedBy,
    spotInsideTable,
    spotInsideEllipse,
    ellipseCenterToSpotDistance,
    table: { minX, maxX, minZ, maxZ, widthCm: W, depthCm: D },
  };
}

export function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function lerpPose(from, to, t) {
  return {
    lowerArmDeg: lerp(from.lowerArmDeg, to.lowerArmDeg, t),
    upperArmDeg: lerp(from.upperArmDeg, to.upperArmDeg, t),
    headTiltDeg: lerp(from.headTiltDeg, to.headTiltDeg, t),
  };
}
