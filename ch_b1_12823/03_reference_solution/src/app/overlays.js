/**
 * 折叠台灯选型台 · 侧视图 / 俯视图 2D 标注叠加层
 * 所有标注与读数来自 deriveState(state) 的同一份数据，与 3D 场景和 DOM 读数保持一致。
 */

import { HEAD_GEOMETRY, wrapDeg180, formatDeg, formatSignedDeg, formatNumber, roundTo } from './kinematics.js';

const FONT = '-apple-system, "PingFang SC", "SF Pro Display", "Helvetica Neue", sans-serif';
const MONO = '"SF Mono", ui-monospace, Menlo, Consolas, monospace';

const COLOR_ARM_LOWER = '#ffcf8a';
const COLOR_ARM_UPPER = '#8fc4ff';
const COLOR_INCLUDED = '#cbd7e6';
const COLOR_TEXT = '#e9eff7';
const COLOR_DIM = '#93a5ba';
const COLOR_WARN = '#ffbe7a';

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawPill(ctx, opts) {
  const {
    x,
    y,
    align = 'left',
    lines,
    padX = 7,
    padY = 5,
    gap = 2,
    radius = 6,
    bg = 'rgba(9, 13, 18, 0.84)',
    border = 'rgba(255, 255, 255, 0.14)',
  } = opts;
  ctx.save();
  const fontFor = (l) => `${l.weight || 600} ${l.size || 10}px ${l.mono ? MONO : FONT}`;
  const widths = lines.map((l) => {
    ctx.font = fontFor(l);
    return ctx.measureText(l.text).width;
  });
  const maxW = Math.max(...widths);
  const heights = lines.map((l) => (l.size || 10) * 1.32);
  const h = padY * 2 + heights.reduce((a, b) => a + b, 0) + gap * (lines.length - 1);
  const w = maxW + padX * 2;
  let px = x;
  if (align === 'right') px = x - w;
  else if (align === 'center') px = x - w / 2;
  let py = y;

  roundRectPath(ctx, px + 0.5, py + 0.5, w - 1, h - 1, radius);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.stroke();

  let cy = py + padY;
  lines.forEach((l, i) => {
    ctx.font = fontFor(l);
    ctx.fillStyle = l.color || COLOR_TEXT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(l.text, px + padX, cy + (heights[i] - (l.size || 10)) / 2 + 0.2);
    cy += heights[i] + gap;
  });
  ctx.restore();
  return { x: px, y: py, w, h };
}

function haloText(ctx, text, x, y, opts = {}) {
  const { align = 'left', baseline = 'middle', color = COLOR_DIM, font = `500 10px ${FONT}` } = opts;
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(8, 11, 16, 0.85)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

export function prepareOverlay(canvas, w, h, dpr) {
  const bw = Math.max(1, Math.round(w * dpr));
  const bh = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== bw) canvas.width = bw;
  if (canvas.height !== bh) canvas.height = bh;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function traceArc(ctx, map, cx, cy, radius, startDeg, endDeg, steps = 48) {
  const delta = endDeg - startDeg;
  for (let i = 0; i <= steps; i += 1) {
    const a = (startDeg + (delta * i) / steps) * (Math.PI / 180);
    const wx = cx + radius * Math.cos(a);
    const wy = cy + radius * Math.sin(a);
    const p = map(wx, wy);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
}

/** 侧视图叠加层：双关节角度弧、读数、限位反馈、光轴与覆盖区带。 */
export function drawSideOverlay(ctx, w, h, env) {
  const { derived, state, input, metrics, accent, dpr } = env;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const m = metrics.side;
  const map = (x, y) => ({
    x: w / 2 + (x - m.centerX) * m.scale,
    y: h / 2 - (y - m.centerY) * m.scale,
  });
  const fk = derived.fk;
  const W = input.table.widthCm;
  const halfW = W / 2;

  // 桌面基线与刻度阴影
  const tableLineY = map(0, 0).y;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();

  const t0 = map(-halfW, 0);
  const t1 = map(halfW, 0);
  ctx.strokeStyle = 'rgba(214, 228, 244, 0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(t0.x, tableLineY);
  ctx.lineTo(t1.x, tableLineY);
  ctx.stroke();

  // 桌面下方斜线阴影
  ctx.strokeStyle = 'rgba(255,255,255,0.075)';
  ctx.lineWidth = 1;
  for (let x = t0.x + 4; x < t1.x; x += 9) {
    ctx.beginPath();
    ctx.moveTo(x, tableLineY + 2);
    ctx.lineTo(x - 5, tableLineY + 8);
    ctx.stroke();
  }
  haloText(ctx, '桌面 y = 0', Math.min(w - 8, t1.x - 4), tableLineY + 14, {
    align: 'right',
    color: 'rgba(147,165,186,0.86)',
    font: `500 9px ${FONT}`,
  });

  // 水平 +X 参考虚线
  const drawDashed = (x1, y1, x2, y2, color, width = 1, dash = [4, 4]) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  };
  const shoulderPx = map(fk.shoulder.x, fk.shoulder.y);
  const elbowPx = map(fk.elbow.x, fk.elbow.y);
  const wristPx = map(fk.wrist.x, fk.wrist.y);
  const forkPx = map(fk.neckStemEnd.x, fk.neckStemEnd.y);
  const pivotPx = map(fk.headPivot.x, fk.headPivot.y);
  const lensPx = map(fk.lensApex.x, fk.lensApex.y);

  drawDashed(shoulderPx.x, shoulderPx.y, shoulderPx.x + 17 * m.scale, shoulderPx.y, 'rgba(255,255,255,0.22)');
  drawDashed(elbowPx.x, elbowPx.y, elbowPx.x + 16 * m.scale, elbowPx.y, 'rgba(255,255,255,0.22)');
  drawDashed(shoulderPx.x, tableLineY, shoulderPx.x, shoulderPx.y, 'rgba(255,255,255,0.16)', 1, [3, 4]);

  // 手臂中心线
  ctx.strokeStyle = 'rgba(235,242,250,0.42)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(shoulderPx.x, shoulderPx.y);
  ctx.lineTo(elbowPx.x, elbowPx.y);
  ctx.lineTo(wristPx.x, wristPx.y);
  ctx.stroke();

  // 两侧叉臂在 X–Y 正投影中重合。分叉点前后用不同线宽区分。
  ctx.save();
  ctx.strokeStyle = '#d8e3f0';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(wristPx.x, wristPx.y);
  ctx.lineTo(forkPx.x, forkPx.y);
  ctx.stroke();
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(forkPx.x, forkPx.y);
  ctx.lineTo(pivotPx.x, pivotPx.y);
  ctx.stroke();

  // 以 P3 为原点投影灯罩轮廓和光轴，发光面中心 A 位于开口内侧。
  const { s0, s1, r0, r1, capDepth } = HEAD_GEOMETRY;
  ctx.translate(pivotPx.x, pivotPx.y);
  ctx.rotate(-Math.atan2(fk.axis.y, fk.axis.x));
  ctx.scale(m.scale, m.scale);
  ctx.lineWidth = 1 / m.scale;
  ctx.strokeStyle = 'rgba(216,227,240,0.8)';
  ctx.beginPath();
  ctx.moveTo(s1, -r1);
  ctx.lineTo(s0, -r0);
  ctx.ellipse(s0, 0, capDepth, r0, 0, -Math.PI / 2, -3 * Math.PI / 2, true);
  ctx.lineTo(s1, r1);
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5 / m.scale;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(input.lamp.lensOffsetCm, 0);
  ctx.moveTo(input.lamp.lensOffsetCm, -r1 * 0.85);
  ctx.lineTo(input.lamp.lensOffsetCm, r1 * 0.85);
  ctx.stroke();
  ctx.restore();

  // 覆盖区在桌面上的投影带
  const coverage = derived.coverage;
  let band = null;
  if (coverage.active) {
    const minX = Math.max(-halfW, coverage.polygonBounds.minX);
    const maxX = Math.min(halfW, coverage.polygonBounds.maxX);
    const bx0 = map(minX, 0).x;
    const bx1 = map(maxX, 0).x;
    if (bx1 > bx0) {
      ctx.save();
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.62;
      roundRectPath(ctx, bx0, tableLineY - 3.5, bx1 - bx0, 5, 2.5);
      ctx.fill();
      ctx.restore();
      band = { minX, maxX, px0: bx0, px1: bx1 };
    }
    // 光轴虚线
    const spotPx = map(coverage.spotCenter.x, 0);
    drawDashed(lensPx.x, lensPx.y, spotPx.x, spotPx.y, accent, 1.25, [4, 3.5]);
    if (coverage.spotCenter.x >= -halfW - 10 && coverage.spotCenter.x <= halfW + 10) {
      // 光轴落点标记
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.fillStyle = accent;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(spotPx.x, spotPx.y, 4.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(spotPx.x, spotPx.y, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(spotPx.x - 7, spotPx.y);
      ctx.lineTo(spotPx.x + 7, spotPx.y);
      ctx.moveTo(spotPx.x, spotPx.y - 7);
      ctx.lineTo(spotPx.x, spotPx.y + 7);
      ctx.stroke();
      ctx.restore();
      haloText(ctx, 'O', spotPx.x + 8, spotPx.y - 9, {
        color: accent,
        font: `700 9px ${MONO}`,
      });
    }
  }

  // 角度弧
  const theta1 = fk.lowerArmDeg;
  const theta2 = wrapDeg180(fk.upperArmDeg);
  const theta2Raw = fk.upperArmDeg;
  // 下臂角弧（肩关节，从 +X 到 θ1）
  ctx.save();
  ctx.strokeStyle = COLOR_ARM_LOWER;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  traceArc(ctx, map, fk.shoulder.x, fk.shoulder.y, 9.5, 0, theta1);
  ctx.stroke();
  ctx.restore();

  // 上臂角弧（肘关节，从 +X 到 θ2）
  ctx.save();
  ctx.strokeStyle = COLOR_ARM_UPPER;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  traceArc(ctx, map, fk.elbow.x, fk.elbow.y, 8.2, 0, theta2);
  ctx.stroke();
  ctx.restore();

  // 两节机械夹角弧（肘关节，臂方向之间最短角）
  const incDelta = wrapDeg180(theta2Raw - theta1);
  const incDeg = Math.abs(incDelta);
  ctx.save();
  ctx.strokeStyle = COLOR_INCLUDED;
  ctx.lineWidth = 1.6;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  traceArc(ctx, map, fk.elbow.x, fk.elbow.y, 5.0, theta1, theta1 + incDelta, Math.max(8, Math.round(incDeg / 4)));
  ctx.stroke();
  ctx.restore();

  // 关键点圆点
  const dot = (p, r, stroke) => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#0d1218';
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  };
  dot(shoulderPx, 3.4, COLOR_ARM_LOWER);
  dot(elbowPx, 3.4, '#d8e3f0');
  dot(wristPx, 3.0, '#d8e3f0');
  dot(pivotPx, 1.8, accent);
  const vertical = Math.abs(pivotPx.y - wristPx.y) > Math.abs(pivotPx.x - wristPx.x);
  const label = (name, p, side, color) => {
    const x = p.x + (vertical ? 14 * side : 0);
    const y = p.y + (vertical ? 0 : 13 * side);
    haloText(ctx, name, x, Math.max(10, Math.min(h - 34, y)), {
      align: 'center', color, font: `700 10px ${MONO}`,
    });
  };
  label('P2', wristPx, 1, '#d8e3f0');
  label('P3', pivotPx, -1, accent);

  // 限位提示
  const clamped = derived.clamped;
  const clampTags = [];
  if (clamped.lowerArm) clampTags.push('下臂限位');
  if (clamped.upperArm) clampTags.push(`上臂 ${formatDeg(fk.upperArmDeg, 1)} 限位`);
  if (clamped.headTilt) clampTags.push('俯仰限位');

  const limLower = input.lamp.joints.lowerArm;
  const limUpper = input.lamp.joints.upperArm;
  const limTilt = input.lamp.joints.headTilt;

  // 底部读数条（位于桌面基线下方，不遮挡灯臂与关节弧）
  const barW = Math.max(220, w - 16);
  const barH = 20;
  const barX = 8;
  const barY = h - barH - 5;
  ctx.save();
  roundRectPath(ctx, barX + 0.5, barY + 0.5, barW - 1, barH - 1, 6);
  ctx.fillStyle = 'rgba(8, 12, 17, 0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  const segments = [
    {
      color: clamped.lowerArm ? COLOR_WARN : COLOR_ARM_LOWER,
      text: `θ₁ ${formatSignedDeg(fk.lowerArmDeg, 1)}${clamped.lowerArm ? ' 限位' : ''}`,
    },
    {
      color: clamped.upperArm ? COLOR_WARN : COLOR_ARM_UPPER,
      text: `θ₂ ${formatSignedDeg(fk.upperArmDeg, 1)}${clamped.upperArm ? ' 限位' : ''}`,
    },
    {
      color: COLOR_INCLUDED,
      text: `夹角 ${formatDeg(incDeg, 1)}`,
    },
  ];
  const segFont = `700 ${w < 340 ? 9.5 : 10.5}px ${MONO}`;
  const segGap = w < 340 ? 14 : 22;

  // 俯仰限位时在右侧追加提示
  ctx.save();
  ctx.font = segFont;
  const segWidths = segments.map((seg) => ctx.measureText(seg.text).width + 15);
  const totalW = segWidths.reduce((a, b) => a + b, 0) + segGap * (segments.length - 1);
  let sx = barX + Math.max(7, (barW - totalW) / 2);
  const segRects = [];
  const cy = barY + barH / 2;
  segments.forEach((seg, i) => {
    ctx.fillStyle = seg.color;
    ctx.beginPath();
    ctx.arc(sx + 3, cy, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = segFont;
    ctx.fillStyle = seg.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(seg.text, sx + 10, cy + 0.3);
    const rect = { x: sx, y: barY, w: segWidths[i], h: barH };
    segRects.push(rect);
    sx += segWidths[i] + segGap;
  });
  ctx.restore();

  const makeLabel = (i, text) => ({ text, rect: segRects[i] });

  let clampLabel = null;
  if (clampTags.length > 0) {
    clampLabel = drawPill(ctx, {
      x: w - 10,
      y: 32,
      align: 'right',
      lines: [
        { text: '已触发机械限位', size: 10, weight: 700, color: COLOR_WARN },
        { text: clampTags.join(' · '), size: 9, weight: 500, color: '#e6c9a5' },
      ],
      bg: 'rgba(38, 24, 12, 0.88)',
      border: 'rgba(255, 190, 122, 0.5)',
    });
  }

  return {
    type: 'side',
    canvas: { width: w, height: h },
    mapping: { scale: m.scale, centerX: m.centerX, centerY: m.centerY },
    angles: {
      lowerArmDeg: fk.lowerArmDeg,
      upperArmDeg: fk.upperArmDeg,
      includedAngleDeg: fk.includedAngleDeg,
      headTiltDeg: fk.headTiltDeg,
    },
    clamped: { ...clamped },
    labels: {
      lower: makeLabel(0, `θ₁ ${formatSignedDeg(fk.lowerArmDeg, 1)}`),
      upper: makeLabel(1, `θ₂ ${formatSignedDeg(fk.upperArmDeg, 1)}`),
      included: makeLabel(2, `夹角 ${formatDeg(incDeg, 1)}`),
      barRect: { x: barX, y: barY, w: barW, h: barH },
      clamp: clampLabel ? { text: clampTags.join(' · '), rect: clampLabel } : null,
    },
    jointsPx: {
      shoulder: shoulderPx,
      elbow: elbowPx,
      wrist: wristPx,
      neckStemEnd: forkPx,
      headPivot: pivotPx,
      lens: lensPx,
      spot: coverage.active ? map(coverage.spotCenter.x, 0) : null,
    },
    coverageBand: band,
    active: coverage.active,
  };
}

/** 俯视图叠加层：桌面网格、外接椭圆、裁切覆盖区、光斑中心十字与坐标。 */
export function drawTopOverlay(ctx, w, h, env) {
  const { derived, input, metrics, accent, dpr } = env;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const m = metrics.top;
  const map = (x, z) => ({
    x: w / 2 + (x - m.centerX) * m.scale,
    y: h / 2 + (z - m.centerZ) * m.scale,
  });
  const W = input.table.widthCm;
  const D = input.table.depthCm;
  const halfW = W / 2;
  const halfD = D / 2;
  const topLeft = map(-halfW, -halfD);
  const bottomRight = map(halfW, halfD);
  const tableRect = {
    x: topLeft.x,
    y: topLeft.y,
    w: bottomRight.x - topLeft.x,
    h: bottomRight.y - topLeft.y,
  };

  // 桌面底板
  ctx.save();
  roundRectPath(ctx, tableRect.x, tableRect.y, tableRect.w, tableRect.h, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(214, 228, 244, 0.34)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  // 桌面 10cm 网格
  ctx.save();
  roundRectPath(ctx, tableRect.x, tableRect.y, tableRect.w, tableRect.h, 5);
  ctx.clip();
  ctx.lineWidth = 1;
  for (let gx = Math.ceil(-halfW / 10) * 10; gx <= halfW + 0.001; gx += 10) {
    const p = map(gx, 0);
    ctx.strokeStyle = Math.abs(gx % 50) < 0.001 ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.045)';
    ctx.beginPath();
    ctx.moveTo(p.x, tableRect.y);
    ctx.lineTo(p.x, tableRect.y + tableRect.h);
    ctx.stroke();
  }
  for (let gz = Math.ceil(-halfD / 10) * 10; gz <= halfD + 0.001; gz += 10) {
    const p = map(0, gz);
    ctx.strokeStyle = Math.abs(gz % 50) < 0.001 ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.045)';
    ctx.beginPath();
    ctx.moveTo(tableRect.x, p.y);
    ctx.lineTo(tableRect.x + tableRect.w, p.y);
    ctx.stroke();
  }
  // 光斑照度（示意叠加）
  const coverage = derived.coverage;
  if (coverage.active) {
    const grad = ctx.createRadialGradient(
      map(coverage.spotCenter.x, coverage.spotCenter.z).x,
      map(coverage.spotCenter.x, coverage.spotCenter.z).y,
      1,
      map(coverage.spotCenter.x, coverage.spotCenter.z).x,
      map(coverage.spotCenter.x, coverage.spotCenter.z).y,
      Math.max(12, Math.max(coverage.ellipse.semiParallelCm, coverage.ellipse.semiPerpendicularCm) * m.scale),
    );
    grad.addColorStop(0, hexToRgba(accent, 0.2));
    grad.addColorStop(0.55, hexToRgba(accent, 0.08));
    grad.addColorStop(1, hexToRgba(accent, 0));
    ctx.fillStyle = grad;
    ctx.fillRect(tableRect.x, tableRect.y, tableRect.w, tableRect.h);
  }
  ctx.restore();

  // 原点 / 底座
  const originPx = map(0, 0);
  ctx.save();
  ctx.beginPath();
  ctx.arc(originPx.x, originPx.y, 4.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14, 19, 25, 0.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(214, 228, 244, 0.6)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(originPx.x - 7, originPx.y);
  ctx.lineTo(originPx.x + 7, originPx.y);
  ctx.moveTo(originPx.x, originPx.y - 7);
  ctx.lineTo(originPx.x, originPx.y + 7);
  ctx.strokeStyle = 'rgba(214, 228, 244, 0.35)';
  ctx.stroke();
  ctx.restore();

  // 桌面尺寸与坐标轴提示
  haloText(ctx, `桌面 ${Math.round(W)} × ${Math.round(D)} cm`, tableRect.x + tableRect.w - 7, tableRect.y + 10, {
    align: 'right',
    color: 'rgba(160, 175, 194, 0.82)',
    font: `500 9px ${FONT}`,
  });
  const xLabelY = Math.min(h - 7, tableRect.y + tableRect.h + 12);
  haloText(ctx, '+X →', Math.min(w - 8, tableRect.x + tableRect.w), xLabelY + 2, {
    align: 'right',
    color: 'rgba(160, 175, 194, 0.82)',
    font: `600 9px ${MONO}`,
  });
  haloText(ctx, 'Z ↓ 前缘', tableRect.x + 8, Math.min(h - 7, tableRect.y + tableRect.h + 12), {
    align: 'left',
    color: 'rgba(160, 175, 194, 0.7)',
    font: `500 9px ${FONT}`,
  });

  let audit = {
    type: 'top',
    canvas: { width: w, height: h },
    mapping: { scale: m.scale, centerX: m.centerX, centerZ: m.centerZ },
    tableRect,
    originPx,
    active: false,
    spotCenter: null,
    spotCenterText: null,
    spotPixel: null,
    pillRect: null,
    clipped: false,
    ellipseDrawn: false,
    polygonVertexCount: 0,
  };

  if (!coverage.active) {
    const st = env.state;
    let text = '折叠动画中 · 覆盖标注隐藏';
    if (st && st.foldPhase === 'folded') text = '台灯已折叠 · 无照明覆盖';
    if (st && st.foldPhase === 'open' && coverage.reason) text = coverage.reason;
    const pill = drawPill(ctx, {
      x: w / 2,
      y: h / 2 - 14,
      align: 'center',
      lines: [{ text, size: 10.5, weight: 600, color: '#c7d4e4' }],
      bg: 'rgba(10, 14, 20, 0.88)',
    });
    audit = { ...audit, inactiveText: text, pillRect: pill };
    return audit;
  }

  // 外接椭圆（虚线）
  const ellipse = coverage.ellipse;
  ctx.save();
  ctx.beginPath();
  const eSteps = 200;
  for (let i = 0; i <= eSteps; i += 1) {
    const t = (i / eSteps) * Math.PI * 2;
    const cp = Math.cos(t) * ellipse.semiParallelCm;
    const sp = Math.sin(t) * ellipse.semiPerpendicularCm;
    const ex = ellipse.center.x + ellipse.parallelDir.x * cp + ellipse.perpDir.x * sp;
    const ez = ellipse.center.z + ellipse.parallelDir.z * cp + ellipse.perpDir.z * sp;
    const p = map(ex, ez);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.strokeStyle = hexToRgba(accent, 0.52);
  ctx.lineWidth = 1.3;
  ctx.setLineDash([5, 4]);
  ctx.stroke();
  ctx.restore();

  // 裁切后的覆盖区多边形
  const poly = coverage.polygon;
  let polygonPixelBounds = null;
  if (poly.length >= 3) {
    ctx.save();
    ctx.beginPath();
    let minPX = Infinity;
    let maxPX = -Infinity;
    let minPY = Infinity;
    let maxPY = -Infinity;
    poly.forEach((pt, i) => {
      const p = map(pt.x, pt.z);
      minPX = Math.min(minPX, p.x);
      maxPX = Math.max(maxPX, p.x);
      minPY = Math.min(minPY, p.y);
      maxPY = Math.max(maxPY, p.y);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.fillStyle = hexToRgba(accent, 0.22);
    ctx.fill();
    ctx.shadowColor = hexToRgba(accent, 0.65);
    ctx.shadowBlur = 7;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.9;
    ctx.stroke();
    ctx.restore();
    polygonPixelBounds = { minX: minPX, maxX: maxPX, minY: minPY, maxY: maxPY };
  }

  // 原点 → 光斑中心 引导虚线
  const spotPx = map(coverage.spotCenter.x, coverage.spotCenter.z);
  ctx.save();
  ctx.strokeStyle = hexToRgba(accent, 0.6);
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 3.5]);
  ctx.beginPath();
  ctx.moveTo(originPx.x, originPx.y);
  ctx.lineTo(spotPx.x, spotPx.y);
  ctx.stroke();
  ctx.restore();

  // 光斑中心十字标记
  ctx.save();
  ctx.strokeStyle = 'rgba(8, 11, 16, 0.85)';
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.arc(spotPx.x, spotPx.y, 6.6, 0, Math.PI * 2);
  ctx.moveTo(spotPx.x - 10, spotPx.y);
  ctx.lineTo(spotPx.x + 10, spotPx.y);
  ctx.moveTo(spotPx.x, spotPx.y - 10);
  ctx.lineTo(spotPx.x, spotPx.y + 10);
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(spotPx.x, spotPx.y, 6.6, 0, Math.PI * 2);
  ctx.moveTo(spotPx.x - 10, spotPx.y);
  ctx.lineTo(spotPx.x + 10, spotPx.y);
  ctx.moveTo(spotPx.x, spotPx.y - 10);
  ctx.lineTo(spotPx.x, spotPx.y + 10);
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(spotPx.x, spotPx.y, 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 坐标标签胶囊
  const spotText = `光斑中心 (${formatNumber(coverage.spotCenter.x, 1)}, ${formatNumber(coverage.spotCenter.z, 1)})`;
  ctx.save();
  ctx.font = `700 10px ${MONO}`;
  const pillW = ctx.measureText(spotText).width + 14;
  ctx.restore();
  const pillH = 22;
  const minY = 30;
  const maxX = w - 6 - pillW;
  const maxY = h - 6 - pillH;
  const clampX = (v) => Math.min(Math.max(v, 6), Math.max(6, maxX));
  const clampY = (v) => Math.min(Math.max(v, minY), Math.max(minY, maxY));
  const candidates = [
    { x: clampX(spotPx.x - pillW / 2), y: spotPx.y - 40 },
    { x: clampX(spotPx.x - pillW / 2), y: spotPx.y + 18 },
    { x: spotPx.x + 15, y: clampY(spotPx.y - pillH / 2) },
    { x: spotPx.x - 15 - pillW, y: clampY(spotPx.y - pillH / 2) },
  ];
  let chosen = candidates[candidates.length - 1];
  for (const cand of candidates) {
    if (cand.y >= minY && cand.y <= maxY && cand.x >= 6 && cand.x <= maxX) {
      chosen = cand;
      break;
    }
  }
  let pillX = clampX(chosen.x);
  let pillY = clampY(chosen.y);

  // 引导线（标记 → 胶囊最近边）
  const nearestX = clamp(pillX, Math.min(spotPx.x, pillX + pillW), Math.max(spotPx.x, pillX + pillW));
  const nearestY = clamp(pillY, Math.min(spotPx.y, pillY + pillH), Math.max(spotPx.y, pillY + pillH));
  ctx.save();
  ctx.strokeStyle = hexToRgba(accent, 0.8);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(spotPx.x, spotPx.y);
  ctx.lineTo(nearestX, nearestY);
  ctx.stroke();
  ctx.restore();

  const pill = drawPill(ctx, {
    x: pillX,
    y: pillY,
    lines: [{ text: spotText, size: 10, weight: 700, color: '#f2f6fb', mono: true }],
    padY: 4,
    padX: 7,
    bg: 'rgba(9, 13, 18, 0.92)',
    border: hexToRgba(accent, 0.65),
  });

  // 裁切提示
  let clipPill = null;
  if (coverage.clipped) {
    clipPill = drawPill(ctx, {
      x: 8,
      y: h - 28,
      lines: [{ text: '已按桌面边界裁切', size: 9.5, weight: 700, color: COLOR_WARN }],
      padY: 4,
      padX: 7,
      bg: 'rgba(38, 24, 12, 0.88)',
      border: 'rgba(255, 190, 122, 0.48)',
    });
  }

  audit = {
    ...audit,
    active: true,
    spotCenter: { x: roundTo(coverage.spotCenter.x, 6), z: roundTo(coverage.spotCenter.z, 6) },
    spotCenterText: spotText,
    spotPixel: { x: spotPx.x, y: spotPx.y },
    pillRect: pill,
    clipPillRect: clipPill,
    clipped: coverage.clipped,
    ellipseDrawn: true,
    polygonVertexCount: poly.length,
    polygonPixelBounds,
    labels: { clip: coverage.clipped ? '已按桌面边界裁切' : null },
  };
  return audit;
}

function hexToRgba(hex, alpha) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}
