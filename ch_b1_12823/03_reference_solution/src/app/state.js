/**
 * 折叠台灯选型台 · 单一事实来源（Single Source of Truth）状态与状态转移
 *
 * 用户输入 → 状态转移函数 → 新状态 → deriveState() → 3D 场景 / 侧视 / 俯视 / DOM 读数 / 调试快照。
 * 所有渲染与验收读取都从同一个 state 派生，避免界面与记录不一致。
 */

import {
  clamp,
  wrapDeg180,
  roundTo,
  forwardKinematics,
  computeCoverage,
  solveConstrainedIK,
  easeInOutCubic,
  lerpPose,
} from './kinematics.js';

export const FOLD_DURATION_MS = 720;
export const UNFOLD_DURATION_MS = 680;

export function normalizePose(pose) {
  return {
    lowerArmDeg: roundTo(wrapDeg180(pose.lowerArmDeg), 6),
    upperArmDeg: roundTo(wrapDeg180(pose.upperArmDeg), 6),
    headTiltDeg: roundTo(wrapDeg180(pose.headTiltDeg), 6),
  };
}

export function initialPoseFromInput(input) {
  const j = input.lamp.joints;
  return normalizePose({
    lowerArmDeg: j.lowerArm.initialDeg,
    upperArmDeg: j.upperArm.initialDeg,
    headTiltDeg: j.headTilt.initialDeg,
  });
}

export function createInitialState(input, meta = {}) {
  return {
    inputId: meta.inputId || input.id,
    inputLabel: meta.inputLabel || input.label,
    inputSource: meta.inputSource || 'embedded',
    inputNotice: meta.inputNotice || null,
    input,
    pose: initialPoseFromInput(input),
    colorTemp: input.defaultColorTemp,
    foldPhase: 'open',
    preFoldPose: null,
    preFoldUnwrapped: null,
    foldedUnwrapped: null,
    foldTween: null,
    clamp: { lowerArm: false, upperArm: false, headTilt: false },
    lastSolve: null,
    revision: 0,
    poseRevision: 0,
    visualRevision: 0,
  };
}

/** 拖拽灯头：以 P3（灯头俯仰枢轴）为目标点，交给带限位约束的双连杆 IK。 */
export function withDragTarget(state, target) {
  if (state.foldPhase !== 'open') return state;
  if (!target || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return state;
  const solved = solveConstrainedIK(target, state.pose, state.input);
  const nextPose = {
    lowerArmDeg: solved.lowerArmDeg,
    upperArmDeg: solved.upperArmDeg,
    headTiltDeg: state.pose.headTiltDeg,
  };
  return {
    ...state,
    pose: nextPose,
    clamp: {
      lowerArm: solved.clamped.lowerArm,
      upperArm: solved.clamped.upperArm,
      headTilt: state.clamp.headTilt,
    },
    lastSolve: {
      target: { x: roundTo(target.x, 4), y: roundTo(target.y, 4) },
      residual: roundTo(solved.residual, 5),
      reachable: solved.reachable,
      solutionKind: solved.solutionKind,
      candidatesEvaluated: solved.candidatesEvaluated,
    },
    revision: state.revision + 1,
    poseRevision: state.poseRevision + 1,
  };
}

/** 切换色温：严格保留 pose 对象（双关节角度、灯头俯仰、折叠相位全部不变）。 */
export function withColorTemp(state, tempKey) {
  if (!Object.prototype.hasOwnProperty.call(state.input.colorTemperatures, tempKey)) return state;
  if (state.colorTemp === tempKey) return state;
  return {
    ...state,
    colorTemp: tempKey,
    revision: state.revision + 1,
    visualRevision: state.visualRevision + 1,
  };
}

/** 调节灯头俯仰：受输入限位约束；折叠/动画期间忽略。 */
export function withHeadTilt(state, requestedDeg) {
  if (state.foldPhase !== 'open') return state;
  if (!Number.isFinite(requestedDeg)) return state;
  const lim = state.input.lamp.joints.headTilt;
  const value = roundTo(clamp(requestedDeg, lim.minDeg, lim.maxDeg), 6);
  const untouched = value === state.pose.headTiltDeg;
  const atLimit =
    Math.abs(value - lim.minDeg) < 1e-6 ||
    Math.abs(value - lim.maxDeg) < 1e-6 ||
    requestedDeg < lim.minDeg - 1e-9 ||
    requestedDeg > lim.maxDeg + 1e-9;
  if (untouched && state.clamp.headTilt === atLimit) return state;
  return {
    ...state,
    pose: { ...state.pose, headTiltDeg: value },
    clamp: { ...state.clamp, headTilt: atLimit },
    revision: state.revision + 1,
    poseRevision: state.poseRevision + 1,
  };
}

/** 开始折叠：记录折叠前姿态，上臂向上翻越，其余关节按最短角位移平滑收拢到 foldPose。 */
export function beginFold(state) {
  if (state.foldPhase !== 'open') return state;
  const target = state.input.lamp.foldPose;
  const from = { ...state.pose };
  // 上臂沿“向上翻越”方向收拢（角度递增到折叠停靠位的等价角，如 -174° ≡ +186°），
  // 避免开放姿态接近 0° 时最短角位移把上臂甩到桌面下方。
  let foldUpperUnwrapped = target.upperArmDeg;
  while (foldUpperUnwrapped <= from.upperArmDeg + 1e-9) foldUpperUnwrapped += 360;
  const to = {
    lowerArmDeg: from.lowerArmDeg + wrapDeg180(target.lowerArmDeg - from.lowerArmDeg),
    upperArmDeg: foldUpperUnwrapped,
    headTiltDeg: from.headTiltDeg + wrapDeg180(target.headTiltDeg - from.headTiltDeg),
  };
  return {
    ...state,
    foldPhase: 'folding',
    preFoldPose: { ...from },
    preFoldUnwrapped: { ...from },
    foldTween: {
      from,
      to,
      progress: 0,
      durationMs: FOLD_DURATION_MS,
    },
    clamp: { lowerArm: false, upperArm: false, headTilt: false },
    lastSolve: null,
    revision: state.revision + 1,
    poseRevision: state.poseRevision + 1,
  };
}

/** 开始展开：沿折叠动画的逆向路径回到折叠前姿态。 */
export function beginUnfold(state) {
  if (state.foldPhase !== 'folded' || !state.preFoldPose || !state.foldedUnwrapped) return state;
  const pre = state.preFoldPose;
  const from = { ...state.foldedUnwrapped };
  // 精确沿折叠路径逆向返回（使用折叠起始的连续角，避免展开时绕远路穿过桌面）
  const base = state.preFoldUnwrapped || pre;
  const to = {
    lowerArmDeg: base.lowerArmDeg,
    upperArmDeg: base.upperArmDeg,
    headTiltDeg: base.headTiltDeg,
  };
  return {
    ...state,
    foldPhase: 'unfolding',
    foldTween: {
      from,
      to,
      progress: 0,
      durationMs: UNFOLD_DURATION_MS,
    },
    revision: state.revision + 1,
    poseRevision: state.poseRevision + 1,
  };
}

/** 推进折叠/展开动画（纯函数，progress ∈ [0,1]）；到 1 时自动结算相位。 */
export function withFoldProgress(state, progress) {
  if (state.foldPhase !== 'folding' && state.foldPhase !== 'unfolding') return state;
  if (!state.foldTween) return state;
  const p = clamp(progress, 0, 1);
  const eased = easeInOutCubic(p);
  const rawPose = lerpPose(state.foldTween.from, state.foldTween.to, eased);
  const pose = normalizePose(rawPose);
  const tween = { ...state.foldTween, progress: p };

  if (p >= 1) {
    if (state.foldPhase === 'folding') {
      return {
        ...state,
        pose,
        foldPhase: 'folded',
        foldTween: null,
        foldedUnwrapped: { ...state.foldTween.to },
        revision: state.revision + 1,
        poseRevision: state.poseRevision + 1,
      };
    }
    return {
      ...state,
      pose: { ...state.preFoldPose },
      foldPhase: 'open',
      preFoldPose: null,
      preFoldUnwrapped: null,
      foldedUnwrapped: null,
      foldTween: null,
      revision: state.revision + 1,
      poseRevision: state.poseRevision + 1,
    };
  }

  return {
    ...state,
    pose,
    foldTween: tween,
    revision: state.revision + 1,
    poseRevision: state.poseRevision + 1,
  };
}

/** 重置：无论处于拖拽、折叠中、已折叠或展开中，都回到当前预设的初始状态。 */
export function resetState(state) {
  const fresh = createInitialState(state.input, {
    inputId: state.inputId,
    inputLabel: state.inputLabel,
    inputSource: state.inputSource,
    inputNotice: state.inputNotice,
  });
  return {
    ...fresh,
    revision: state.revision + 1,
    poseRevision: state.poseRevision + 1,
    visualRevision: state.visualRevision + 1,
  };
}

export function computeBeamIntensity(state) {
  switch (state.foldPhase) {
    case 'open':
      return 1;
    case 'folded':
      return 0;
    case 'folding': {
      const t = state.foldTween ? state.foldTween.progress : 1;
      return clamp(1 - t / 0.45, 0, 1);
    }
    case 'unfolding': {
      const t = state.foldTween ? state.foldTween.progress : 0;
      return clamp((t - 0.55) / 0.45, 0, 1);
    }
    default:
      return 0;
  }
}

/** 从 state 派生所有渲染与验收共享的数据。 */
export function deriveState(state) {
  const fk = forwardKinematics(state.pose, state.input);
  const tempMeta = state.input.colorTemperatures[state.colorTemp];
  const beamIntensity = computeBeamIntensity(state);
  const coverage =
    state.foldPhase === 'open' && beamIntensity > 0
      ? computeCoverage(state.pose, state.input)
      : { active: false, reason: 'fold-transition', fk };

  return {
    pose: {
      lowerArmDeg: state.pose.lowerArmDeg,
      upperArmDeg: state.pose.upperArmDeg,
      headTiltDeg: state.pose.headTiltDeg,
      includedAngleDeg: roundTo(fk.includedAngleDeg, 6),
    },
    fk,
    beam: {
      on: state.foldPhase === 'open',
      intensity: beamIntensity,
      apex: { ...fk.lensApex },
      axis: { ...fk.axis },
      coneHalfAngleDeg: state.input.lamp.beam.coneHalfAngleDeg,
      kelvin: tempMeta.kelvin,
      colorHex: tempMeta.colorHex,
      intensityScale: tempMeta.intensity,
      nominalLumens: state.input.lamp.beam.nominalLumens,
    },
    coverage,
    colorTemp: state.colorTemp,
    tempMeta: { ...tempMeta },
    foldPhase: state.foldPhase,
    clamped: { ...state.clamp },
    includedAngleDeg: roundTo(fk.includedAngleDeg, 6),
  };
}

/** 调试/日志用：验证限位读取是否一致（侧视与俯视同样使用此函数）。 */
export function angleLimitsSummary(input) {
  return {
    lowerArm: { ...input.lamp.joints.lowerArm },
    upperArm: { ...input.lamp.joints.upperArm },
    headTilt: { ...input.lamp.joints.headTilt },
  };
}
