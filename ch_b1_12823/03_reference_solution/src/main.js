/**
 * 折叠台灯选型台 · 应用入口
 * 输入事件 → 状态转移（state.js）→ 派生（deriveState）→ 3D 舞台 / 2D 标注 / DOM 读数 / 调试接口
 * 所有界面与日志均读取同一份 state 及其派生结果。
 */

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
} from './app/state.js';
import {
  formatSignedDeg,
  formatDeg,
  formatNumber,
  clamp,
  roundTo,
} from './app/kinematics.js';
import { createStage } from './app/renderer.js';
import { prepareOverlay, drawSideOverlay, drawTopOverlay } from './app/overlays.js';
import { loadInputPreset, PRESET_CATALOG } from './app/inputs.js';

const $ = (id) => document.getElementById(id);

const dom = {
  app: $('app'),
  vpMain: $('vp-main'),
  vpSide: $('vp-side'),
  vpTop: $('vp-top'),
  mainCanvas: $('main-canvas'),
  sideCanvas: $('side-canvas'),
  topCanvas: $('top-canvas'),
  sideOverlay: $('side-overlay'),
  topOverlay: $('top-overlay'),
  presetButtons: Array.from(document.querySelectorAll('[data-preset]')),
  tempButtons: Array.from(document.querySelectorAll('[data-temp]')),
  foldToggle: $('fold-toggle'),
  resetBtn: $('reset-btn'),
  headTiltSlider: $('head-tilt-slider'),
  tiltOutput: $('tilt-output'),
  readoutLower: $('readout-lower'),
  readoutUpper: $('readout-upper'),
  readoutIncluded: $('readout-included'),
  readoutTilt: $('readout-tilt'),
  readoutHeight: $('readout-height'),
  limitLower: $('limit-lower'),
  limitUpper: $('limit-upper'),
  sliderRange: $('slider-range'),
  clampNote: $('clamp-note'),
  readoutSpotX: $('readout-spot-x'),
  readoutSpotZ: $('readout-spot-z'),
  readoutArea: $('readout-area'),
  readoutAxes: $('readout-axes'),
  coverageNotice: $('coverage-notice'),
  coverageBadge: $('coverage-badge'),
  hudInputName: $('hud-input-name'),
  hudTemp: $('hud-temp'),
  statusText: $('status-text'),
  badgeFold: $('badge-fold'),
  spotLabel: $('spot-label'),
  hintChip: $('hint-chip'),
  spotLabelCoord: $('spot-label-coord'),
  spotLabelArea: $('spot-label-area'),
  toast: $('toast'),
  fatal: $('fatal'),
  fatalText: $('fatal-text'),
};

const runtime = {
  ready: false,
  fatalError: null,
  animation: null,
  rafActive: false,
  rafId: null,
  drag: null,
  hoverHead: false,
  activePointers: new Set(),
  bindings: {
    pointerdown: 0,
    pointermove: 0,
    pointerup: 0,
    pointercancel: 0,
    lostpointercapture: 0,
    windowResize: 0,
    presetClick: 0,
    tempClick: 0,
    foldClick: 0,
    resetClick: 0,
    tiltInput: 0,
    resizeObserver: 0,
  },
  dragUpdateCount: 0,
  toastTimer: null,
  loadingPreset: false,
  diagnostics: {
    requestedPresets: [],
    loadedSource: null,
    fallbackNotice: null,
    lastPresetError: null,
    presetFetches: [],
  },
  overlayAudit: { side: null, top: null },
  domAudit: { spotLabel: null },
};

let stage = null;
let state = null;
let derived = null;
let snapshotCache = null;
let resizeObserver = null;
let contextInfo = { webgl2: false, version: 'unavailable' };

function clampNumber(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function invalidateSnapshot() {
  snapshotCache = null;
}

function accentHex() {
  if (!state) return '#FFB067';
  return state.input.colorTemperatures[state.colorTemp].colorHex;
}

function bind(target, type, handler, key) {
  target.addEventListener(type, handler);
  runtime.bindings[key] += 1;
}

function setStatus(text) {
  dom.statusText.textContent = text;
}

function showToast(message, tone = 'info', durationMs = 4600) {
  clearToastTimer();
  dom.toast.textContent = message;
  dom.toast.dataset.tone = tone;
  dom.toast.hidden = false;
  runtime.toastTimer = window.setTimeout(() => {
    runtime.toastTimer = null;
    dom.toast.hidden = true;
  }, durationMs);
}

function clearToastTimer() {
  if (runtime.toastTimer !== null) {
    window.clearTimeout(runtime.toastTimer);
    runtime.toastTimer = null;
  }
}

function hideToast() {
  dom.toast.hidden = true;
}

function showFatal(message) {
  runtime.fatalError = message;
  dom.fatal.hidden = false;
  dom.fatalText.textContent = message;
  dom.app.dataset.ready = 'error';
  setStatus('不可用');
}

/* ----------------------------- 动画控制 ----------------------------- */

function startAnimation(kind, durationMs) {
  runtime.animation = {
    kind,
    durationMs,
    start: performance.now(),
  };
  if (!runtime.rafActive) {
    runtime.rafActive = true;
    runtime.rafId = window.requestAnimationFrame(frame);
  }
}

function cancelAnimation() {
  runtime.animation = null;
  if (runtime.rafId !== null) {
    window.cancelAnimationFrame(runtime.rafId);
    runtime.rafId = null;
  }
  runtime.rafActive = false;
}

function frame(now) {
  if (!runtime.animation) {
    runtime.rafActive = false;
    runtime.rafId = null;
    return;
  }
  const anim = runtime.animation;
  const p = clamp((now - anim.start) / anim.durationMs, 0, 1);
  state = withFoldProgress(state, p);
  if (p >= 1) {
    runtime.animation = null;
  }
  refreshAll();
  if (runtime.animation) {
    runtime.rafId = window.requestAnimationFrame(frame);
  } else {
    runtime.rafActive = false;
    runtime.rafId = null;
  }
}

/* ----------------------------- 交互控制 ----------------------------- */

function cancelInteraction() {
  if (runtime.drag) {
    const pointerId = runtime.drag.pointerId;
    try {
      if (dom.mainCanvas.hasPointerCapture(pointerId)) {
        dom.mainCanvas.releasePointerCapture(pointerId);
      }
    } catch {
      /* noop */
    }
    runtime.drag = null;
  }
  runtime.activePointers.clear();
  runtime.hoverHead = false;
  dom.mainCanvas.style.cursor = 'default';
  dom.app.dataset.dragging = 'false';
  if (stage) stage.setHoverOrDrag(false);
}

function applyDragFromPointer(e) {
  const point = stage.pointerToArmPlane(e.clientX, e.clientY);
  if (!point) return;
  const before = state;
  state = withDragTarget(state, point);
  if (state !== before) {
    runtime.dragUpdateCount += 1;
    refreshAll();
  }
}

function onPointerDown(e) {
  if (!state || runtime.fatalError) return;
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  if (!stage.hitTestHead(e.clientX, e.clientY)) return;
  e.preventDefault();
  if (state.foldPhase !== 'open') {
    showToast('台灯处于折叠状态，请先点击「展开台灯」或「重置」', 'info', 2600);
    return;
  }
  try {
    dom.mainCanvas.setPointerCapture(e.pointerId);
  } catch {
    /* pointer capture 在部分环境不可用，不影响事件流 */
  }
  runtime.activePointers.add(e.pointerId);
  runtime.drag = { pointerId: e.pointerId };
  runtime.hoverHead = true;
  dom.mainCanvas.style.cursor = 'grabbing';
  dom.app.dataset.dragging = 'true';
  if (stage) stage.setHoverOrDrag(true);
  applyDragFromPointer(e);
  refreshStatus();
}

function onPointerMove(e) {
  if (!state || runtime.fatalError) return;
  if (runtime.drag && runtime.drag.pointerId === e.pointerId) {
    e.preventDefault();
    applyDragFromPointer(e);
    return;
  }
  if (runtime.drag) return;
  if (state.foldPhase !== 'open') {
    if (runtime.hoverHead) {
      runtime.hoverHead = false;
      stage.setHoverOrDrag(false);
      dom.mainCanvas.style.cursor = 'default';
    }
    return;
  }
  const hit = stage.hitTestHead(e.clientX, e.clientY);
  if (hit !== runtime.hoverHead) {
    runtime.hoverHead = hit;
    stage.setHoverOrDrag(hit);
    dom.mainCanvas.style.cursor = hit ? 'grab' : 'default';
  }
}

function endDrag(e, cancelled = false) {
  if (!runtime.drag || (e && runtime.drag.pointerId !== e.pointerId)) {
    if (e) runtime.activePointers.delete(e.pointerId);
    return;
  }
  const pointerId = runtime.drag.pointerId;
  runtime.drag = null;
  runtime.activePointers.delete(pointerId);
  try {
    if (dom.mainCanvas.hasPointerCapture(pointerId)) {
      dom.mainCanvas.releasePointerCapture(pointerId);
    }
  } catch {
    /* noop */
  }
  dom.app.dataset.dragging = 'false';
  if (state && state.foldPhase === 'open' && !cancelled) {
    const hit = stage.hitTestHead(e.clientX, e.clientY);
    runtime.hoverHead = hit;
    stage.setHoverOrDrag(hit);
    dom.mainCanvas.style.cursor = hit ? 'grab' : 'default';
  } else {
    runtime.hoverHead = false;
    stage.setHoverOrDrag(false);
    dom.mainCanvas.style.cursor = 'default';
  }
  refreshStatus();
}

function onPointerUp(e) {
  endDrag(e, false);
}

function onPointerCancel(e) {
  endDrag(e, true);
}

function onLostPointerCapture(e) {
  if (runtime.drag && runtime.drag.pointerId === e.pointerId) {
    endDrag(e, true);
  }
  runtime.activePointers.delete(e.pointerId);
}

function onTempClick(tempKey) {
  if (!state || runtime.fatalError) return;
  clearToastTimer();
  hideToast();
  const before = state;
  state = withColorTemp(state, tempKey);
  if (state !== before) refreshAll();
}

function onFoldClick() {
  if (!state || runtime.fatalError) return;
  clearToastTimer();
  hideToast();
  if (state.foldPhase === 'open') {
    cancelInteraction();
    state = beginFold(state);
    startAnimation('fold', state.foldTween.durationMs);
    refreshAll();
  } else if (state.foldPhase === 'folded') {
    cancelInteraction();
    state = beginUnfold(state);
    startAnimation('unfold', state.foldTween.durationMs);
    refreshAll();
  }
}

function onResetClick() {
  if (!state || runtime.fatalError) return;
  cancelInteraction();
  cancelAnimation();
  clearToastTimer();
  hideToast();
  state = resetState(state);
  refreshAll();
}

function onTiltInput(e) {
  if (!state || runtime.fatalError) return;
  const value = Number(e.target.value);
  const before = state;
  state = withHeadTilt(state, value);
  if (state !== before) refreshAll();
}

function onPresetClick(id) {
  if (runtime.loadingPreset || !state) return;
  if (id === state.inputId && !runtime.diagnostics.fallbackNotice) {
    // 点击当前预设同样执行完整重置，保证可预期
    onResetClick();
    return;
  }
  switchPreset(id);
}

async function switchPreset(id) {
  if (runtime.loadingPreset) return;
  runtime.loadingPreset = true;
  cancelInteraction();
  cancelAnimation();
  clearToastTimer();
  hideToast();
  setStatus('加载中…');
  runtime.diagnostics.requestedPresets.push(id);
  try {
    const loaded = await loadInputPreset(id);
    runtime.diagnostics.presetFetches.push({
      id,
      source: loaded.source,
      error: loaded.diagnostics.error,
    });
    stage.setInput(loaded.input);
    state = createInitialState(loaded.input, {
      inputId: id,
      inputLabel: loaded.input.label,
      inputSource: loaded.source,
      inputNotice: loaded.notice,
    });
    runtime.diagnostics.loadedSource = loaded.source;
    runtime.diagnostics.fallbackNotice = loaded.notice;
    runtime.diagnostics.lastPresetError = loaded.diagnostics.error;
    if (loaded.notice) {
      showToast(loaded.notice, 'warn');
    } else {
      hideToast();
    }
    runtime.loadingPreset = false;
    stage.resize();
    refreshAll();
  } catch (error) {
    showFatal(`输入预设加载失败：${error.message}`);
  } finally {
    runtime.loadingPreset = false;
  }
}

function onWindowResize() {
  if (!state || !stage || runtime.fatalError) return;
  handleResize();
}

function handleResize() {
  stage.resize();
  refreshAll();
}

/* ----------------------------- 视图刷新 ----------------------------- */

function updateDom() {
  const fk = derived.fk;
  const cov = derived.coverage;
  const temp = derived.tempMeta;
  const input = state.input;
  const limLower = input.lamp.joints.lowerArm;
  const limUpper = input.lamp.joints.upperArm;
  const limTilt = input.lamp.joints.headTilt;

  dom.app.dataset.input = state.inputId;
  dom.app.dataset.colorTemp = state.colorTemp;
  dom.app.dataset.foldPhase = state.foldPhase;
  dom.app.dataset.ready = runtime.ready ? 'true' : dom.app.dataset.ready || 'false';

  // 关节读数
  dom.readoutLower.textContent = formatSignedDeg(fk.lowerArmDeg, 1);
  dom.readoutUpper.textContent = formatSignedDeg(fk.upperArmDeg, 1);
  dom.readoutIncluded.textContent = formatDeg(fk.includedAngleDeg, 1);
  dom.readoutTilt.textContent = formatSignedDeg(fk.headTiltDeg, 1);
  dom.readoutHeight.textContent = formatNumber(fk.lensApex.y, 1);
  dom.limitLower.textContent = `限位 ${formatSignedDeg(limLower.minDeg, 0)}–${formatSignedDeg(limLower.maxDeg, 0)}`;
  dom.limitUpper.textContent = `限位 ${formatSignedDeg(limUpper.minDeg, 0)}–${formatSignedDeg(limUpper.maxDeg, 0)}`;
  dom.tiltOutput.textContent = formatSignedDeg(fk.headTiltDeg, 1);
  dom.sliderRange.textContent = `${formatSignedDeg(limTilt.minDeg, 0)} – ${formatSignedDeg(limTilt.maxDeg, 0)}`;

  const clamped = derived.clamped;
  const clampTags = [];
  if (clamped.lowerArm) clampTags.push(`下臂 ${formatSignedDeg(fk.lowerArmDeg, 1)}`);
  if (clamped.upperArm) clampTags.push(`上臂 ${formatSignedDeg(fk.upperArmDeg, 1)}`);
  if (clamped.headTilt) clampTags.push(`灯头俯仰 ${formatSignedDeg(fk.headTiltDeg, 1)}`);
  if (clampTags.length > 0) {
    dom.clampNote.hidden = false;
    dom.clampNote.textContent = `机械限位生效：${clampTags.join(' · ')}`;
  } else {
    dom.clampNote.hidden = true;
    dom.clampNote.textContent = '';
  }

  // 滑杆
  dom.headTiltSlider.min = String(limTilt.minDeg);
  dom.headTiltSlider.max = String(limTilt.maxDeg);
  dom.headTiltSlider.step = '0.5';
  const sliderDisabled = state.foldPhase !== 'open';
  dom.headTiltSlider.disabled = sliderDisabled;
  const sliderVal = String(roundTo(state.pose.headTiltDeg, 3));
  if (dom.headTiltSlider.value !== sliderVal) dom.headTiltSlider.value = sliderVal;
  dom.headTiltSlider.setAttribute('aria-valuetext', formatSignedDeg(fk.headTiltDeg, 1));

  // 色温按钮
  for (const btn of dom.tempButtons) {
    const active = btn.dataset.temp === state.colorTemp;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  dom.hudTemp.textContent = `${temp.label} · ${temp.kelvin}K`;

  // 预设按钮
  for (const btn of dom.presetButtons) {
    const active = btn.dataset.preset === state.inputId;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  dom.hudInputName.textContent = input.label;

  // 折叠按钮
  const phase = state.foldPhase;
  if (phase === 'open') {
    dom.foldToggle.textContent = '折叠收起';
    dom.foldToggle.disabled = false;
    dom.foldToggle.dataset.action = 'fold';
    dom.badgeFold.textContent = '展开';
    dom.badgeFold.dataset.state = 'open';
  } else if (phase === 'folding') {
    dom.foldToggle.textContent = '折叠中…';
    dom.foldToggle.disabled = true;
    dom.foldToggle.dataset.action = 'fold';
    dom.badgeFold.textContent = '折叠中';
    dom.badgeFold.dataset.state = 'folding';
  } else if (phase === 'folded') {
    dom.foldToggle.textContent = '展开台灯';
    dom.foldToggle.disabled = false;
    dom.foldToggle.dataset.action = 'unfold';
    dom.badgeFold.textContent = '已折叠';
    dom.badgeFold.dataset.state = 'folded';
  } else {
    dom.foldToggle.textContent = '展开中…';
    dom.foldToggle.disabled = true;
    dom.foldToggle.dataset.action = 'unfold';
    dom.badgeFold.textContent = '展开中';
    dom.badgeFold.dataset.state = 'unfolding';
  }
  dom.resetBtn.disabled = false;
  if (phase === 'open') {
    dom.hintChip.textContent = clamped.upperArm || clamped.lowerArm ? '已触发机械限位 · 可继续拖回' : '拖拽灯头 · 双关节联动';
  } else if (phase === 'folded') {
    dom.hintChip.textContent = '已折叠 · 点击「展开台灯」恢复';
  } else if (phase === 'folding') {
    dom.hintChip.textContent = '正在折叠收起…';
  } else {
    dom.hintChip.textContent = '正在展开台灯…';
  }

  // 覆盖区读数
  if (cov.active) {
    dom.readoutSpotX.textContent = formatNumber(cov.spotCenter.x, 1);
    dom.readoutSpotZ.textContent = formatNumber(cov.spotCenter.z, 1);
    dom.readoutArea.textContent = formatNumber(cov.areaCm2, 1);
    dom.readoutAxes.textContent = `${formatNumber(cov.ellipse.semiParallelCm, 1)} × ${formatNumber(cov.ellipse.semiPerpendicularCm, 1)}`;
    dom.coverageBadge.textContent = cov.clipped ? '已裁切 · 几何示意' : '几何示意';
    dom.coverageBadge.dataset.state = cov.clipped ? 'clipped' : 'full';
    dom.coverageNotice.hidden = !cov.clipped;
    if (cov.clipped) {
      const sides = [];
      if (cov.clippedBy.x) sides.push('X');
      if (cov.clippedBy.z) sides.push('Z');
      dom.coverageNotice.textContent = `覆盖区超出桌面 ${sides.join('、') || ''} 方向边界，已按桌面边界裁切`;
    } else {
      dom.coverageNotice.textContent = '';
    }
  } else {
    dom.readoutSpotX.textContent = '—';
    dom.readoutSpotZ.textContent = '—';
    dom.readoutArea.textContent = '—';
    dom.readoutAxes.textContent = '—';
    dom.coverageBadge.textContent = phase === 'folded' ? '已折叠 · 无照明' : '折叠动画中';
    dom.coverageBadge.dataset.state = 'inactive';
    dom.coverageNotice.hidden = true;
    dom.coverageNotice.textContent = '';
  }
  dom.readoutSpotX.dataset.value = cov.active ? roundTo(cov.spotCenter.x, 4).toFixed(4) : '';
  dom.readoutSpotZ.dataset.value = cov.active ? roundTo(cov.spotCenter.z, 4).toFixed(4) : '';
  dom.readoutArea.dataset.value = cov.active ? roundTo(cov.areaCm2, 3).toFixed(3) : '';

  refreshStatus();

  // 光斑浮标
  if (cov.active) {
    dom.spotLabel.hidden = false;
    dom.spotLabelCoord.textContent = `X ${formatNumber(cov.spotCenter.x, 1)} · Z ${formatNumber(cov.spotCenter.z, 1)} cm`;
    dom.spotLabelArea.textContent = `覆盖面积 ${formatNumber(cov.areaCm2, 1)} cm²${cov.clipped ? ' · 已裁切' : ''}`;
    dom.spotLabel.dataset.clipped = cov.clipped ? 'true' : 'false';
  } else {
    dom.spotLabel.hidden = true;
    dom.spotLabel.dataset.clipped = 'false';
  }
}

function refreshStatus() {
  if (runtime.fatalError) {
    setStatus('不可用');
    return;
  }
  if (runtime.loadingPreset) {
    setStatus('加载中…');
    return;
  }
  if (!state) {
    setStatus('就绪');
    return;
  }
  if (runtime.drag) {
    setStatus('拖拽灯头中');
    return;
  }
  switch (state.foldPhase) {
    case 'folding':
      setStatus('折叠中…');
      break;
    case 'folded':
      setStatus('已折叠');
      break;
    case 'unfolding':
      setStatus('展开中…');
      break;
    default:
      if (derived?.clamped?.upperArm || derived?.clamped?.lowerArm) setStatus('限位生效');
      else setStatus('就绪');
  }
}

function drawOverlays() {
  if (!state || !stage) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const metrics = stage.getMetrics();
  const accent = accentHex();
  const sideW = dom.vpSide.clientWidth;
  const sideH = dom.vpSide.clientHeight;
  const topW = dom.vpTop.clientWidth;
  const topH = dom.vpTop.clientHeight;

  if (sideW > 0 && sideH > 0) {
    const ctx = prepareOverlay(dom.sideOverlay, sideW, sideH, dpr);
    runtime.overlayAudit.side = drawSideOverlay(ctx, sideW, sideH, {
      derived,
      state,
      input: state.input,
      metrics,
      accent,
      dpr,
    });
  }
  if (topW > 0 && topH > 0) {
    const ctx = prepareOverlay(dom.topOverlay, topW, topH, dpr);
    runtime.overlayAudit.top = drawTopOverlay(ctx, topW, topH, {
      derived,
      state,
      input: state.input,
      metrics,
      accent,
      dpr,
    });
  }
}

function updateSpotLabelPosition() {
  const cov = derived?.coverage;
  if (!cov || !cov.active) {
    runtime.domAudit.spotLabel = { visible: false };
    return;
  }
  const p = stage.projectMain(cov.spotCenter.x, 0, cov.spotCenter.z);
  const mainRect = dom.vpMain.getBoundingClientRect();
  const labelW = dom.spotLabel.offsetWidth || 180;
  const labelH = dom.spotLabel.offsetHeight || 44;
  const px = p.clientX - mainRect.left;
  const py = p.clientY - mainRect.top;
  let lx = px + 18;
  let ly = py - 56;
  if (lx + labelW > mainRect.width - 12) lx = px - 18 - labelW;
  if (lx < 12) lx = 12;
  if (ly < 46) ly = py + 18;
  if (ly + labelH > mainRect.height - 40) ly = mainRect.height - 40 - labelH;
  if (ly < 46) ly = 46;
  dom.spotLabel.style.left = `${Math.round(lx)}px`;
  dom.spotLabel.style.top = `${Math.round(ly)}px`;
  runtime.domAudit.spotLabel = {
    visible: true,
    left: Math.round(lx),
    top: Math.round(ly),
    width: labelW,
    height: labelH,
    markerMainX: px,
    markerMainY: py,
  };
}

function refreshAll() {
  if (!state) return;
  derived = deriveState(state);
  invalidateSnapshot();
  if (stage) stage.update(derived, state);
  updateDom();
  drawOverlays();
  updateSpotLabelPosition();
  if (stage) stage.renderAll();
}

/* ----------------------------- 调试接口 ----------------------------- */

function cloneJson(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function buildSnapshot() {
  if (!state || !derived) {
    return {
      ready: false,
      fatalError: runtime.fatalError,
    };
  }
  const fk = derived.fk;
  const cov = derived.coverage;
  const temp = derived.tempMeta;

  const coverageOut = cov.active
    ? {
        active: true,
        reason: null,
        spotCenter: { x: cov.spotCenter.x, z: cov.spotCenter.z },
        axisLanding: { x: cov.axisLanding.x, z: cov.axisLanding.z },
        ellipseCenter: { x: cov.ellipseCenter.x, z: cov.ellipseCenter.z },
        ellipse: {
          center: { x: cov.ellipse.center.x, z: cov.ellipse.center.z },
          semiParallelCm: cov.ellipse.semiParallelCm,
          semiPerpendicularCm: cov.ellipse.semiPerpendicularCm,
          parallelDir: { ...cov.ellipse.parallelDir },
          rotationDeg: cov.ellipse.rotationDeg,
          fullAreaCm2: cov.ellipse.fullAreaCm2,
        },
        areaCm2: cov.areaCm2,
        fullEllipseAreaCm2: cov.fullEllipseAreaCm2,
        clipped: cov.clipped,
        clippedBy: { ...cov.clippedBy },
        spotInsideTable: cov.spotInsideTable,
        spotInsideEllipse: cov.spotInsideEllipse,
        ellipseCenterToSpotDistance: cov.ellipseCenterToSpotDistance,
        polygonVertexCount: cov.polygon.length,
        polygonBounds: { ...cov.polygonBounds },
        polygonPoints: cov.polygon.map((p) => ({ x: roundTo(p.x, 4), z: roundTo(p.z, 4) })),
      }
    : {
        active: false,
        reason: cov.reason,
        gammaDeg: cov.gammaDeg ?? null,
      };

  return {
    ready: runtime.ready,
    fatalError: runtime.fatalError,
    inputId: state.inputId,
    inputLabel: state.inputLabel,
    inputSource: state.inputSource,
    inputNotice: state.inputNotice,
    input: cloneJson(state.input),
    pose: {
      lowerArmDeg: derived.pose.lowerArmDeg,
      upperArmDeg: derived.pose.upperArmDeg,
      headTiltDeg: derived.pose.headTiltDeg,
      includedAngleDeg: derived.pose.includedAngleDeg,
    },
    foldPhase: state.foldPhase,
    folded: state.foldPhase === 'folded',
    preFoldPose: state.preFoldPose ? { ...state.preFoldPose } : null,
    colorTemp: state.colorTemp,
    colorTempMeta: { ...temp },
    beam: {
      on: derived.beam.on,
      intensity: derived.beam.intensity,
      apex: { ...derived.beam.apex },
      axis: { ...derived.beam.axis },
      coneHalfAngleDeg: derived.beam.coneHalfAngleDeg,
      lensHeightCm: derived.beam.apex.y,
      kelvin: derived.beam.kelvin,
      colorHex: derived.beam.colorHex,
    },
    coverage: coverageOut,
    kinematics: {
      shoulder: { ...fk.shoulder },
      elbow: { ...fk.elbow },
      wrist: { ...fk.wrist },
      neckStemEnd: { ...fk.neckStemEnd },
      headPivot: { ...fk.headPivot },
      lensApex: { ...fk.lensApex },
      limits: cloneJson(fk.limits),
      clamped: { ...derived.clamped },
      lastSolve: state.lastSolve ? cloneJson(state.lastSolve) : null,
      lastTarget: state.lastSolve ? { ...state.lastSolve.target } : null,
    },
    views: {
      main: {
        width: dom.vpMain.clientWidth,
        height: dom.vpMain.clientHeight,
        canvasWidth: dom.mainCanvas.width,
        canvasHeight: dom.mainCanvas.height,
        camera: {
          position: stage.mainCamera.position.toArray(),
          fov: stage.mainCamera.fov,
          aspect: stage.mainCamera.aspect,
        },
      },
      side: {
        width: dom.vpSide.clientWidth,
        height: dom.vpSide.clientHeight,
        metrics: { ...stage.getMetrics().side },
      },
      top: {
        width: dom.vpTop.clientWidth,
        height: dom.vpTop.clientHeight,
        metrics: { ...stage.getMetrics().top },
      },
    },
    overlayAudit: cloneJson(runtime.overlayAudit),
    mainLabel: cloneJson(runtime.domAudit.spotLabel),
    runtime: {
      animationActive: runtime.animation !== null,
      animationKind: runtime.animation ? runtime.animation.kind : null,
      rafActive: runtime.rafActive,
      pendingTimers: runtime.toastTimer !== null ? 1 : 0,
      activePointers: runtime.activePointers.size,
      dragging: runtime.drag !== null,
      hoverHead: runtime.hoverHead,
      listenerCounts: { ...runtime.bindings },
      dragUpdateCount: runtime.dragUpdateCount,
      loadingPreset: runtime.loadingPreset,
      stateRevision: state.revision,
      poseRevision: state.poseRevision,
      visualRevision: state.visualRevision,
    },
    diagnostics: {
      ...cloneJson(runtime.diagnostics),
      webgl2: contextInfo.webgl2,
      webglVersion: contextInfo.version,
    },
  };
}

function createDebugApi() {
  const api = {
    version: '1.0.0',
    get ready() {
      return runtime.ready === true;
    },
    getSnapshot() {
      if (!state || !derived) return buildSnapshot();
      if (!snapshotCache) snapshotCache = buildSnapshot();
      return cloneJson(snapshotCache);
    },
    projectMainToClient(x, y, z) {
      if (!stage) return null;
      const p = stage.projectMain(x, y, z);
      return {
        x: p.clientX,
        y: p.clientY,
        inside: p.inside,
        ndcX: p.ndcX,
        ndcY: p.ndcY,
      };
    },
    getHeadClientPoint() {
      if (!stage || !derived) return null;
      const headPivot = derived.fk.headPivot;
      const p = stage.projectMain(headPivot.x, headPivot.y, 0);
      return { x: p.clientX, y: p.clientY, world: { ...headPivot } };
    },
    getOverlayAudit() {
      return cloneJson(runtime.overlayAudit);
    },
    getListenerCounts() {
      return { ...runtime.bindings };
    },
    getContextInfo() {
      return { ...contextInfo };
    },
    getCamera() {
      if (!stage) return null;
      return {
        position: stage.mainCamera.position.toArray(),
        fov: stage.mainCamera.fov,
        aspect: stage.mainCamera.aspect,
      };
    },
  };
  return Object.freeze(api);
}

/* ----------------------------- 初始化 ----------------------------- */

function bindEvents() {
  bind(dom.mainCanvas, 'pointerdown', onPointerDown, 'pointerdown');
  bind(dom.mainCanvas, 'pointermove', onPointerMove, 'pointermove');
  bind(dom.mainCanvas, 'pointerup', onPointerUp, 'pointerup');
  bind(dom.mainCanvas, 'pointercancel', onPointerCancel, 'pointercancel');
  bind(dom.mainCanvas, 'lostpointercapture', onLostPointerCapture, 'lostpointercapture');
  bind(window, 'resize', onWindowResize, 'windowResize');

  for (const btn of dom.presetButtons) {
    bind(btn, 'click', () => onPresetClick(btn.dataset.preset), 'presetClick');
  }
  for (const btn of dom.tempButtons) {
    bind(btn, 'click', () => onTempClick(btn.dataset.temp), 'tempClick');
  }
  bind(dom.foldToggle, 'click', onFoldClick, 'foldClick');
  bind(dom.resetBtn, 'click', onResetClick, 'resetClick');
  bind(dom.headTiltSlider, 'input', onTiltInput, 'tiltInput');

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (!state || !stage || runtime.fatalError) return;
      handleResize();
    });
    resizeObserver.observe(dom.vpMain);
    resizeObserver.observe(dom.vpSide);
    resizeObserver.observe(dom.vpTop);
    runtime.bindings.resizeObserver += 1;
  }
}

async function init() {
  window.__LAMP_DEBUG__ = createDebugApi();
  try {
    stage = createStage({
      mainCanvas: dom.mainCanvas,
      sideCanvas: dom.sideCanvas,
      topCanvas: dom.topCanvas,
    });
    contextInfo = stage.getContextInfo();
    if (!contextInfo.webgl2) {
      throw new Error('当前浏览器环境不支持 WebGL2，无法渲染 3D 选型台');
    }
  } catch (error) {
    showFatal(`初始化失败：${error.message}`);
    runtime.ready = false;
    return;
  }

  bindEvents();
  stage.resize();
  await switchPreset('default_lamp');
  if (runtime.fatalError) {
    runtime.ready = false;
    return;
  }
  runtime.ready = true;
  dom.app.dataset.ready = 'true';
  refreshAll();
  setStatus('就绪');
}

init().catch((error) => {
  showFatal(`初始化异常：${error.message}`);
});
