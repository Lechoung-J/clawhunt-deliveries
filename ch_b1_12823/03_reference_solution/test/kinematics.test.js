import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  HEAD_GEOMETRY,
  validateInputPreset,
  forwardKinematics,
  solveConstrainedIK,
  computeCoverage,
  computeAxisLanding,
  clipPolygonToRect,
  polygonArea,
  wrapDeg180,
  easeInOutCubic,
  DEG2RAD,
} from '../src/app/kinematics.js';
import {
  createInitialState,
  deriveState,
  withDragTarget,
  withColorTemp,
  withHeadTilt,
  beginFold,
  beginUnfold,
  withFoldProgress,
  resetState,
  initialPoseFromInput,
  FOLD_DURATION_MS,
} from '../src/app/state.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packageInputs = path.resolve(__dirname, '..', '..', '02_inputs');
const snapshotInputs = path.resolve(__dirname, '..', 'inputs');
const inputsDir = fs.existsSync(path.join(packageInputs, 'default_lamp.json'))
  ? packageInputs
  : snapshotInputs;
const loadInput = (id) => JSON.parse(fs.readFileSync(path.join(inputsDir, `${id}.json`), 'utf8'));
const defaultInput = loadInput('default_lamp');
const boundaryInput = loadInput('boundary_lamp');

function canonical(state) {
  return {
    inputId: state.inputId,
    pose: state.pose,
    colorTemp: state.colorTemp,
    foldPhase: state.foldPhase,
    preFoldPose: state.preFoldPose,
    preFoldUnwrapped: state.preFoldUnwrapped,
    foldedUnwrapped: state.foldedUnwrapped,
    foldTween: state.foldTween ? { ...state.foldTween, progress: 0 } : null,
    clamp: state.clamp,
    lastSolve: state.lastSolve,
  };
}

test('输入预设通过校验，且非法变体会被拒绝', () => {
  assert.equal(validateInputPreset(defaultInput).ok, true);
  assert.equal(validateInputPreset(boundaryInput).ok, true);
  assert.equal(defaultInput.lamp.joints.upperArm.maxDeg, 120);
  assert.equal(boundaryInput.lamp.joints.upperArm.maxDeg, 120);

  for (const key of ['neckLengthCm', 'neckAngleOffsetDeg', 'neckStemLengthCm', 'lensOffsetCm']) {
    for (const value of [undefined, NaN, '1', -1, defaultInput.lamp[key] + 0.1]) {
      const copy = structuredClone(defaultInput);
      copy.lamp[key] = value;
      assert.equal(validateInputPreset(copy).ok, false, key);
    }
  }
  const bad1 = structuredClone(defaultInput);
  bad1.lamp.joints.lowerArm.minDeg = 200;
  assert.equal(validateInputPreset(bad1).ok, false);

  const bad2 = structuredClone(defaultInput);
  bad2.lamp.joints.upperArm.initialDeg = 130;
  assert.equal(validateInputPreset(bad2).ok, false);

  const bad3 = structuredClone(defaultInput);
  bad3.defaultColorTemp = 'green';
  assert.equal(validateInputPreset(bad3).ok, false);

  const bad4 = structuredClone(defaultInput);
  bad4.lamp.lowerArmLengthCm = Number.NaN;
  assert.equal(validateInputPreset(bad4).ok, false);

  const bad5 = structuredClone(defaultInput);
  bad5.table.widthCm = 5;
  assert.equal(validateInputPreset(bad5).ok, false);
});

test('正运动学与初始姿态数值正确', () => {
  const pose = initialPoseFromInput(defaultInput);
  const fk = forwardKinematics(pose, defaultInput);
  assert.ok(Math.abs(fk.elbow.x - 26 * Math.cos(72 * DEG2RAD)) < 1e-9);
  assert.ok(Math.abs(fk.elbow.y - (4 + 26 * Math.sin(72 * DEG2RAD))) < 1e-9);
  assert.ok(Math.abs(fk.wrist.x - 30.859798) < 1e-4);
  assert.ok(Math.abs(fk.wrist.y - 36.143877) < 1e-4);
  assert.ok(Math.abs(fk.neckStemEnd.x - fk.wrist.x - 2.5 * Math.cos(32 * DEG2RAD)) < 1e-9);
  assert.ok(Math.hypot(fk.headPivot.x - 38.068207, fk.headPivot.y - 40.648191) < 1e-5);
  assert.ok(Math.hypot(fk.lensApex.x - 38.2145, fk.lensApex.y - 39.2559) < 1e-4);
  assert.ok(Math.abs(fk.includedAngleDeg - 54) < 1e-9);
});

test('拖拽目标越过上臂 120° 限位时严格停在 120°', () => {
  for (const input of [defaultInput, boundaryInput]) {
    const initial = createInitialState(input);
    const solved = solveConstrainedIK({ x: -30, y: 55 }, initial.pose, input);
    assert.equal(solved.upperArmDeg, 120, '上臂应停在 120.000000');
    assert.equal(solved.clamped.upperArm, true);
    assert.ok(solved.lowerArmDeg >= input.lamp.joints.lowerArm.minDeg);
    assert.ok(solved.lowerArmDeg <= input.lamp.joints.lowerArm.maxDeg);
    assert.equal(solved.reachable, false, '目标点超出受限可达空间');
    assert.ok(solved.residual > 0.05);

    // 不带上臂限位时，该目标需要 θ2 > 120°（证明确实“拖过 120° 限位”）
    const loose = structuredClone(input);
    loose.lamp.joints.upperArm.maxDeg = 170;
    loose.lamp.joints.lowerArm.minDeg = 0;
    const unconstrained = solveConstrainedIK({ x: -30, y: 55 }, initial.pose, loose);
    assert.ok(unconstrained.upperArmDeg > 120, `无限制解应超过 120°，实际 ${unconstrained.upperArmDeg}`);
  }
});

test('可达目标精确到达且角度均位于限位内', () => {
  for (const input of [defaultInput, boundaryInput]) {
    const st = createInitialState(input);
    for (const target of [{ x: 32, y: 34 }, { x: 34, y: 36 }, { x: 36, y: 34 }]) {
      const solved = solveConstrainedIK(target, st.pose, input);
      assert.ok(solved.residual < 1e-6, `目标 ${JSON.stringify(target)} 残差 ${solved.residual}`);
      assert.equal(solved.reachable, true);
      const p = forwardKinematics({ ...st.pose, ...solved }, input).headPivot;
      assert.ok(Math.hypot(p.x - target.x, p.y - target.y) < 1e-6);
      const lim1 = input.lamp.joints.lowerArm;
      const lim2 = input.lamp.joints.upperArm;
      assert.ok(solved.lowerArmDeg >= lim1.minDeg - 1e-9 && solved.lowerArmDeg <= lim1.maxDeg + 1e-9);
      assert.ok(solved.upperArmDeg >= lim2.minDeg - 1e-9 && solved.upperArmDeg <= lim2.maxDeg + 1e-9);
    }
  }
});

test('网格目标扫描：任意拖拽目标均不越限，且连续路径无跳变', () => {
  for (const input of [defaultInput, boundaryInput]) {
    const lim1 = input.lamp.joints.lowerArm;
    const lim2 = input.lamp.joints.upperArm;
    let pose = initialPoseFromInput(input);
    for (let gx = -40; gx <= 60; gx += 5) {
      for (let gy = -10; gy <= 80; gy += 5) {
        const solved = solveConstrainedIK({ x: gx, y: gy }, pose, input);
        assert.ok(solved.lowerArmDeg >= lim1.minDeg - 1e-6 && solved.lowerArmDeg <= lim1.maxDeg + 1e-6);
        assert.ok(solved.upperArmDeg >= lim2.minDeg - 1e-6 && solved.upperArmDeg <= lim2.maxDeg + 1e-6);
      }
    }
    // 从初始姿态连续拖向 (-30, 55)：保持同一装配分支，角度逐步连续变化并最终停在 120°
    pose = initialPoseFromInput(input);
    const start = forwardKinematics(pose, input).headPivot;
    let prev = pose;
    let maxJump = 0;
    for (let i = 1; i <= 40; i += 1) {
      const t = i / 40;
      const tx = start.x + (-30 - start.x) * t;
      const ty = start.y + (55 - start.y) * t;
      const solved = solveConstrainedIK({ x: tx, y: ty }, prev, input);
      const d1 = Math.abs(wrapDeg180(solved.lowerArmDeg - prev.lowerArmDeg));
      const d2 = Math.abs(wrapDeg180(solved.upperArmDeg - prev.upperArmDeg));
      maxJump = Math.max(maxJump, d1, d2);
      assert.ok(d1 < 10, `下臂单步跳变 ${d1}`);
      assert.ok(d2 < 10, `上臂单步跳变 ${d2}`);
      prev = { lowerArmDeg: solved.lowerArmDeg, upperArmDeg: solved.upperArmDeg, headTiltDeg: 0 };
    }
    assert.ok(Math.abs(prev.upperArmDeg - 120) < 1e-6, `应停在 120°，实际 ${prev.upperArmDeg}`);
    assert.ok(maxJump < 10, `最大单步变化 ${maxJump}`);
  }
});

test('光斑中心等于光轴落点，外接椭圆满足光锥方程', () => {
  for (const input of [defaultInput, boundaryInput]) {
    const st = createInitialState(input);
    for (const tilt of [input.lamp.joints.headTilt.minDeg, input.lamp.joints.headTilt.initialDeg, input.lamp.joints.headTilt.maxDeg]) {
      const state = withHeadTilt(st, tilt);
      const derived = deriveState(state);
      const cov = derived.coverage;
      assert.equal(cov.active, true, `tilt=${tilt} 应有有效覆盖区`);

      // 独立计算光轴落点
      const fk = forwardKinematics(state.pose, input);
      const tAxis = -fk.lensApex.y / fk.axis.y;
      const expected = {
        x: fk.lensApex.x + fk.axis.x * tAxis,
        z: fk.lensApex.z + fk.axis.z * tAxis,
      };
      const diff = Math.hypot(cov.spotCenter.x - expected.x, cov.spotCenter.z - expected.z);
      assert.ok(diff < 1e-9, `光斑中心与光轴落点偏差 ${diff}`);
      const axisLanding = computeAxisLanding(fk);
      assert.ok(Math.hypot(axisLanding.x - cov.spotCenter.x, axisLanding.z - cov.spotCenter.z) < 1e-9);

      // 采样椭圆边界点：与光锥顶点连线同光轴夹角应等于半角 β
      const beta = input.lamp.beam.coneHalfAngleDeg * DEG2RAD;
      const e = cov.ellipse;
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * Math.PI * 2;
        const cp = Math.cos(a) * e.semiParallelCm;
        const sp = Math.sin(a) * e.semiPerpendicularCm;
        const px = e.center.x + e.parallelDir.x * cp + e.perpDir.x * sp;
        const pz = e.center.z + e.parallelDir.z * cp + e.perpDir.z * sp;
        const v = { x: px - fk.lensApex.x, y: -fk.lensApex.y, z: pz - fk.lensApex.z };
        const len = Math.hypot(v.x, v.y, v.z);
        const cosAngle = (v.x * fk.axis.x + v.y * fk.axis.y + v.z * fk.axis.z) / len;
        const angle = Math.acos(Math.min(1, Math.max(-1, cosAngle)));
        assert.ok(Math.abs(angle - beta) < 1e-6, `锥角偏差 ${Math.abs(angle - beta)}`);
        // 几何中心不等于光轴落点是倾斜圆锥与水平面相交的正常现象
      }
    }
  }
});

test('水平桌面正下方照射时覆盖区为圆，半径 = H·tanβ', () => {
  const input = structuredClone(defaultInput);
  input.lamp.joints.headTilt = { minDeg: -90, maxDeg: -90, initialDeg: -90 };
  const pose = initialPoseFromInput(input);
  const cov = computeCoverage(pose, input);
  const H = forwardKinematics(pose, input).lensApex.y;
  const radius = H * Math.tan(input.lamp.beam.coneHalfAngleDeg * DEG2RAD);
  assert.ok(Math.abs(cov.ellipse.semiParallelCm - radius) < 1e-6);
  assert.ok(Math.abs(cov.ellipse.semiPerpendicularCm - radius) < 1e-6);
  assert.ok(Math.abs(cov.ellipseCenter.x - cov.spotCenter.x) < 1e-9);
  assert.ok(Math.abs(cov.areaCm2 - Math.PI * radius * radius) < 1e-6);
  assert.equal(cov.clipped, false);
});

test('标准初态沿 X 裁切，边界初态沿 X、Z 裁切', () => {
  const state = createInitialState(defaultInput);
  const d = deriveState(state);
  assert.deepEqual(d.coverage.clippedBy, { x: true, z: false });
  assert.ok(Math.abs(d.coverage.areaCm2 - 1560.058238) < 1e-5);
  const mid = deriveState(withDragTarget(state, { x: 28, y: 30 })).coverage;
  assert.equal(mid.clipped, false);
  assert.ok(Math.abs(mid.areaCm2 - mid.fullEllipseAreaCm2) < 1e-6);

  const b = deriveState(createInitialState(boundaryInput));
  assert.equal(b.coverage.clipped, true);
  assert.deepEqual(b.coverage.clippedBy, { x: true, z: true });
  assert.ok(b.coverage.areaCm2 < b.coverage.fullEllipseAreaCm2);
  assert.ok(b.coverage.polygon.every((p) => p.x <= 40 + 1e-6 && p.x >= -40 - 1e-6));
  assert.ok(b.coverage.polygon.every((p) => p.z <= 26 + 1e-6 && p.z >= -26 - 1e-6));
  assert.ok(b.coverage.areaCm2 > 100 && b.coverage.areaCm2 < b.coverage.fullEllipseAreaCm2);
});

test('折叠动画路径不穿过桌面，折叠后回到折叠停靠姿态，展开精确恢复折叠前姿态', () => {
  for (const input of [defaultInput, boundaryInput]) {
    let state = createInitialState(input);
    // 先拖到一个非初始可达姿态
    state = withDragTarget(state, { x: 28, y: 30 });
    const before = { ...state.pose };
    assert.notDeepEqual(before, initialPoseFromInput(input));

    state = beginFold(state);
    assert.equal(state.foldPhase, 'folding');
    assert.equal(state.foldTween.durationMs, FOLD_DURATION_MS);
    let minWristY = Infinity;
    let minLensY = Infinity;
    let minRimY = Infinity;
    for (let i = 0; i <= 24; i += 1) {
      const s = withFoldProgress(state, i / 24);
      const fk = forwardKinematics(s.pose, input);
      minWristY = Math.min(minWristY, fk.wrist.y, fk.elbow.y);
      minLensY = Math.min(minLensY, fk.lensApex.y);
      const { s1, r1 } = HEAD_GEOMETRY;
      minRimY = Math.min(minRimY, fk.headPivot.y + s1 * fk.axis.y - r1 * Math.abs(fk.axis.x));
      if (i / 24 < 1) {
        assert.equal(s.foldPhase, 'folding');
        assert.equal(s.coverage ?? undefined, undefined);
      }
    }
    assert.ok(minWristY > 0, `折叠过程腕/肘最低点 ${minWristY} 应高于桌面`);
    assert.ok(minLensY > 0, `折叠过程发光面最低点 ${minLensY} 应高于桌面`);
    assert.ok(minRimY > 0, `折叠过程灯罩前缘最低点 ${minRimY} 应高于桌面`);

    const folded = withFoldProgress(state, 1);
    assert.equal(folded.foldPhase, 'folded');
    assert.deepEqual(folded.foldTween, null);
    for (const key of ['lowerArmDeg', 'upperArmDeg', 'headTiltDeg']) {
      const expected = wrapDeg180(input.lamp.foldPose[key]);
      assert.ok(Math.abs(wrapDeg180(folded.pose[key] - expected)) < 1e-6, `${key} 应到达折叠停靠角`);
    }
    const foldedDerived = deriveState(folded);
    assert.equal(foldedDerived.coverage.active, false);
    assert.equal(foldedDerived.beam.intensity, 0);
    assert.equal(foldedDerived.beam.on, false);

    // 折叠期间忽略拖拽与俯仰调节
    assert.equal(withDragTarget(folded, { x: 30, y: 30 }), folded);
    assert.equal(withHeadTilt(folded, -70), folded);

    // 折叠期间允许切换色温但姿态不变
    const cooled = withColorTemp(folded, input.defaultColorTemp === 'warm' ? 'cool' : 'warm');
    assert.deepEqual(cooled.pose, folded.pose);
    assert.equal(cooled.foldPhase, 'folded');

    // 展开沿原路径恢复，且不穿过桌面
    const unfolding = beginUnfold(cooled);
    assert.equal(unfolding.foldPhase, 'unfolding');
    let minUnfoldY = Infinity;
    for (let i = 0; i <= 24; i += 1) {
      const s = withFoldProgress(unfolding, i / 24);
      const fk = forwardKinematics(s.pose, input);
      minUnfoldY = Math.min(minUnfoldY, fk.wrist.y, fk.elbow.y, fk.lensApex.y);
    }
    assert.ok(minUnfoldY > 0, `展开过程最低点 ${minUnfoldY} 应高于桌面`);
    const restored = withFoldProgress(unfolding, 1);
    assert.equal(restored.foldPhase, 'open');
    assert.deepEqual(restored.pose, before);
    assert.equal(restored.preFoldPose, null);
    assert.equal(restored.colorTemp, cooled.colorTemp);
    const restoredDerived = deriveState(restored);
    assert.equal(restoredDerived.coverage.active, true);
    assert.equal(restoredDerived.beam.on, true);
    assert.equal(restoredDerived.beam.intensity, 1);
  }
});

test('切换色温严格保留双关节姿态、灯头俯仰与覆盖区几何', () => {
  let state = createInitialState(defaultInput);
  state = withDragTarget(state, { x: 25, y: 34 });
  state = withHeadTilt(state, -104);
  const beforePose = { ...state.pose };
  const beforeCoverage = deriveState(state).coverage;
  const cool = withColorTemp(state, 'cool');
  assert.deepEqual(cool.pose, beforePose);
  assert.equal(cool.pose, state.pose, 'pose 对象不应被替换或改写');
  assert.equal(cool.colorTemp, 'cool');
  const after = deriveState(cool);
  assert.equal(after.tempMeta.kelvin, 5600);
  assert.equal(after.beam.colorHex, defaultInput.colorTemperatures.cool.colorHex);
  assert.ok(Math.abs(after.coverage.spotCenter.x - beforeCoverage.spotCenter.x) < 1e-12);
  assert.ok(Math.abs(after.coverage.spotCenter.z - beforeCoverage.spotCenter.z) < 1e-12);
  assert.ok(Math.abs(after.coverage.areaCm2 - beforeCoverage.areaCm2) < 1e-9);
  // 重复切换同一色温不产生新 revision
  const again = withColorTemp(cool, 'cool');
  assert.equal(again, cool);
  // 非法色温键被忽略
  const invalid = withColorTemp(cool, 'green');
  assert.equal(invalid, cool);
});

test('灯头俯仰受输入限位约束并给出限位标记', () => {
  const state = createInitialState(defaultInput);
  const lim = defaultInput.lamp.joints.headTilt;
  const low = withHeadTilt(state, -400);
  assert.equal(low.pose.headTiltDeg, lim.minDeg);
  assert.equal(low.clamp.headTilt, true);
  const high = withHeadTilt(state, 50);
  assert.equal(high.pose.headTiltDeg, lim.maxDeg);
  assert.equal(high.clamp.headTilt, true);
  const mid = withHeadTilt(state, -100);
  assert.equal(mid.pose.headTiltDeg, -100);
  assert.equal(mid.clamp.headTilt, false);
  assert.equal(withHeadTilt(state, Number.NaN), state);
});

test('重置在任意阶段取消折叠动画并回到当前预设初始状态', () => {
  let state = createInitialState(boundaryInput);
  state = withDragTarget(state, { x: 28, y: 30 });
  state = withColorTemp(state, 'warm');
  state = beginFold(state);
  state = withFoldProgress(state, 0.4);
  assert.equal(state.foldPhase, 'folding');
  assert.equal(deriveState(state).coverage.active, false);

  const reset = resetState(state);
  assert.deepEqual(canonical(reset), canonical(createInitialState(boundaryInput)));
  assert.equal(reset.foldPhase, 'open');
  assert.equal(reset.colorTemp, boundaryInput.defaultColorTemp);
  assert.deepEqual(reset.pose, initialPoseFromInput(boundaryInput));
  assert.ok(reset.revision > state.revision);

  // 已折叠状态重置也恢复初始
  let folded = withFoldProgress(beginFold(createInitialState(defaultInput)), 1);
  assert.equal(folded.foldPhase, 'folded');
  assert.deepEqual(canonical(resetState(folded)), canonical(createInitialState(defaultInput)));

  // 展开中途重置同样干净
  let unfolding = beginUnfold(folded);
  unfolding = withFoldProgress(unfolding, 0.5);
  assert.equal(unfolding.foldPhase, 'unfolding');
  assert.deepEqual(canonical(resetState(unfolding)), canonical(createInitialState(defaultInput)));
});

test('拖拽在限位处仍更新状态修订与求解记录；折叠态忽略拖拽', () => {
  let state = createInitialState(defaultInput);
  const r0 = state.revision;
  state = withDragTarget(state, { x: -15, y: 50 });
  assert.ok(state.revision > r0);
  assert.equal(state.pose.upperArmDeg, 120);
  assert.equal(state.lastSolve.reachable, false);
  assert.equal(state.clamp.upperArm, true);
  const folded = withFoldProgress(beginFold(createInitialState(defaultInput)), 1);
  assert.equal(withDragTarget(folded, { x: 30, y: 30 }), folded);
});

test('多边形裁切与面积辅助函数正确', () => {
  const square = [{ x: -5, z: -5 }, { x: 5, z: -5 }, { x: 5, z: 5 }, { x: -5, z: 5 }];
  assert.equal(polygonArea(square), 100);
  const clipped = clipPolygonToRect(square, -2, 3, -1, 4);
  assert.ok(Math.abs(polygonArea(clipped) - 5 * 5) < 1e-9);
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(1), 1);
  assert.ok(Math.abs(easeInOutCubic(0.5) - 0.5) < 1e-12);
});

// 三维实体投影到 XY 后距离只能缩短。沿从 P3 指向障碍物最近点的
// 单位向量再投影，得到欧氏间隙的保守下界。罩壳取两端圆盘的凸包，
// 后盖取半椭球的支撑函数，前缘、发光面与内衬均处于该包络内。
function measureClearances(fk, minima) {
  const { s0, s1, r0, r1, capDepth, forkRadius, forkZ, stemRadius } = HEAD_GEOMETRY;
  const { shoulder, elbow, wrist, neckStemEnd, headPivot: p, axis } = fk;
  function record(key, value) {
    minima[key] = Math.min(minima[key] ?? Infinity, value);
  }
  function gap(key, x, y, radius = 0) {
    const dx = x - p.x, dy = y - p.y;
    const distance = Math.hypot(dx, dy);
    const c = (axis.x * dx + axis.y * dy) / distance;
    const t = Math.abs(axis.x * dy - axis.y * dx) / distance;
    const front = s1 * c + r1 * t;
    const rear = s0 * c + Math.hypot(capDepth * Math.min(c, 0), r0 * t);
    record(key, distance - radius - Math.max(front, rear));
  }
  function capsule(key, a, b, radius) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const u = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
    const f = Math.max(0, Math.min(1, u));
    gap(key, a.x + dx * f, a.y + dy * f, radius);
  }
  capsule('lowerArm', shoulder, elbow, 1.275);
  capsule('upperArm', elbow, wrist, 1.15);
  gap('shoulder', shoulder.x, shoulder.y, 2.65);
  gap('elbow', elbow.x, elbow.y, 2.1);
  gap('wrist', wrist.x, wrist.y, 2.05);
  capsule('stem', wrist, neckStemEnd, stemRadius);
  gap('forkBridge', neckStemEnd.x, neckStemEnd.y, forkRadius);
  // 两叉臂、弯头和端盖沿 Z 的最内侧相同。轴销与轴孔为装配接触面。
  for (const sign of [-1, 1]) {
    const z = sign * forkZ;
    record(sign < 0 ? 'forkMinusZ' : 'forkPlusZ', Math.abs(z) - forkRadius - Math.max(r0, r1));
  }
  // 以每层最大外径和实际高度的外接矩形包住旋转体，含两道装饰环。
  function layer(key, radius, bottom, top) {
    gap(key, Math.min(radius, Math.max(-radius, p.x)), Math.min(top, Math.max(bottom, p.y)));
  }
  layer('plate', 9, 0, 1.5);
  layer('baseTop', 7.4, 1.46, 1.78);
  layer('outerRing', 6.16, 1.64, 1.96);
  layer('innerRing', 2.5, 1.72, 1.92);
  layer('shaft', 2.2, 1.8, shoulder.y - 0.1);
  layer('collar', 2.5, shoulder.y - 1.05, shoulder.y + 0.25);
  assert.ok(p.y > 0);
  gap('desk', p.x, 0);
}

for (const input of [defaultInput, boundaryInput]) {
  test(`${input.id} 零穿模：展开限位网格及完整折叠路径各部件间隙 > 0.3 cm`, () => {
    const initial = createInitialState(input);
    const { lowerArm, upperArm, headTilt } = input.lamp.joints;
    const range = ({ minDeg, maxDeg }) => Array.from({ length: maxDeg - minDeg + 1 }, (_, i) => minDeg + i);
    const tilts = range(headTilt);
    const starts = [initial.pose];
    const open = {}, fold = {};
    let samples = 0;
    for (const lowerArmDeg of range(lowerArm)) {
      for (const upperArmDeg of range(upperArm)) {
        for (const headTiltDeg of tilts) {
          const pose = { lowerArmDeg, upperArmDeg, headTiltDeg };
          measureClearances(forwardKinematics(pose, input), open);
          samples++;
          if ([lowerArm.minDeg, lowerArm.maxDeg].includes(lowerArmDeg) &&
              [upperArm.minDeg, upperArm.maxDeg].includes(upperArmDeg) &&
              [headTilt.minDeg, headTilt.maxDeg].includes(headTiltDeg)) starts.push(pose);
        }
      }
    }
    assert.equal(starts.length, 9);
    for (const pose of starts) {
      const state = beginFold({ ...initial, pose });
      for (let i = 0; i <= FOLD_DURATION_MS; i++) {
        const current = withFoldProgress(state, i / FOLD_DURATION_MS);
        measureClearances(forwardKinematics(current.pose, input), fold);
      }
    }
    for (const [phase, minima] of Object.entries({ open, fold })) {
      console.log(input.id, phase, phase === 'open' ? samples : starts.length * (FOLD_DURATION_MS + 1),
        'samples, lower bounds (cm)', JSON.stringify(minima));
      for (const [key, value] of Object.entries(minima)) {
        assert.ok(Number.isFinite(value) && value > 0.3, `${phase} ${key} 间隙下界 ${value} cm`);
      }
    }
  });
}
