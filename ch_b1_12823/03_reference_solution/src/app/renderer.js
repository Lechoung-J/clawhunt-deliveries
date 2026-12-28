/**
 * 折叠台灯选型台 · Three.js (r187) WebGL2 舞台
 * 主视口（透视）/ 侧视图（正交 X–Y）/ 俯视图（正交 X–Z）共享同一场景与材质。
 * 所有几何与姿态来自 deriveState(state) 的同一份派生结果。
 */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DEG2RAD, HEAD_GEOMETRY, clamp } from './kinematics.js';

const WARM_HEX = 0xffb067;
const COOL_HEX = 0x9cc8ff;

const SIDE_FRAME = { centerX: 19, centerY: 31, width: 104, height: 94 };
const HEAD_RING_RADIUS = HEAD_GEOMETRY.forkZ + 0.8;
const TOP_FRAME_MARGIN = 18;

function makeRenderer(canvas, withShadows) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.setClearColor(0x0d1218, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  if (withShadows) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  return renderer;
}

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 桌面选型垫：程序化绘制 cm 网格、刻度、原点与坐标标注。 */
function makeDeskMatTexture(input) {
  const W = input.table.widthCm;
  const D = input.table.depthCm;
  const texW = 1280;
  const texH = Math.round((texW * D) / W);
  const canvas = document.createElement('canvas');
  canvas.width = texW;
  canvas.height = texH;
  const ctx = canvas.getContext('2d');
  const sx = texW / W;
  const sy = texH / D;
  const rnd = seededRandom(12823);

  // 底色：深色选型垫
  const grad = ctx.createLinearGradient(0, 0, texW, texH);
  grad.addColorStop(0, '#232a33');
  grad.addColorStop(0.5, '#1c222a');
  grad.addColorStop(1, '#171c23');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, texW, texH);

  // 细微颗粒纹理（确定性）
  ctx.save();
  for (let i = 0; i < 1600; i += 1) {
    const x = rnd() * texW;
    const y = rnd() * texH;
    const r = rnd() * 1.6 + 0.4;
    const a = rnd() * 0.035;
    ctx.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.6})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 细网格 5cm，主网格 10cm，强调 50cm
  const drawGrid = (step, color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let x = -Math.floor(W / 2 / step) * step; x <= W / 2 + 0.01; x += step) {
      const px = (x + W / 2) * sx;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, texH);
    }
    for (let z = -Math.floor(D / 2 / step) * step; z <= D / 2 + 0.01; z += step) {
      const py = (z + D / 2) * sy;
      ctx.moveTo(0, py);
      ctx.lineTo(texW, py);
    }
    ctx.stroke();
  };
  drawGrid(5, 'rgba(255,255,255,0.035)', 1);
  drawGrid(10, 'rgba(255,255,255,0.075)', 1.4);
  drawGrid(50, 'rgba(255,255,255,0.12)', 2);

  // 桌面外框与内描边
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 5;
  ctx.strokeRect(6, 6, texW - 12, texH - 12);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, texW - 48, texH - 48);

  // 边缘刻度
  ctx.strokeStyle = 'rgba(255,255,255,0.32)';
  ctx.fillStyle = 'rgba(214,225,238,0.55)';
  ctx.font = '600 17px -apple-system, "PingFang SC", "Helvetica Neue", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2;
  for (let x = -Math.floor(W / 2 / 10) * 10; x <= W / 2 + 0.01; x += 10) {
    const px = (x + W / 2) * sx;
    const major = Math.round(x) % 50 === 0;
    ctx.beginPath();
    ctx.moveTo(px, 8);
    ctx.lineTo(px, major ? 30 : 20);
    ctx.moveTo(px, texH - 8);
    ctx.lineTo(px, texH - (major ? 30 : 20));
    ctx.stroke();
    if (major && x !== 0) {
      ctx.fillText(`${Math.round(x)}`, px, major ? 42 : 26);
    }
  }
  for (let z = -Math.floor(D / 2 / 10) * 10; z <= D / 2 + 0.01; z += 10) {
    const py = (z + D / 2) * sy;
    const major = Math.round(z) % 50 === 0;
    ctx.beginPath();
    ctx.moveTo(8, py);
    ctx.lineTo(major ? 30 : 20, py);
    ctx.moveTo(texW - 8, py);
    ctx.lineTo(texW - (major ? 30 : 20), py);
    ctx.stroke();
  }

  // 原点十字与坐标轴标注（原点位于桌面中心）
  const cx = texW / 2;
  const cy = texH / 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.34)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 26, cy);
  ctx.lineTo(cx + 26, cy);
  ctx.moveTo(cx, cy - 26);
  ctx.lineTo(cx, cy + 26);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 16, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.stroke();

  ctx.fillStyle = 'rgba(214,225,238,0.5)';
  ctx.font = '600 17px -apple-system, "PingFang SC", "Helvetica Neue", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('+X', texW - 92, cy - 34);
  ctx.fillText('+Z 前缘', texW / 2 + 56, texH - 46);
  ctx.textAlign = 'right';
  ctx.fillText(`桌面 ${Math.round(W)} × ${Math.round(D)} cm`, texW - 44, 46);
  ctx.textAlign = 'left';
  ctx.fillText('原点 · 底座中心 (0, 0)', 44, texH - 46);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function makeBackdropTexture() {
  const w = 1024;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#1a2330');
  g.addColorStop(0.55, '#111823');
  g.addColorStop(1, '#0a0e14');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(w * 0.62, h * 0.4, 20, w * 0.62, h * 0.4, w * 0.55);
  glow.addColorStop(0, 'rgba(126, 156, 196, 0.20)');
  glow.addColorStop(0.5, 'rgba(90, 116, 152, 0.08)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  const vignette = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, w * 0.72);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);

  const rnd = seededRandom(4242);
  for (let i = 0; i < 900; i += 1) {
    ctx.fillStyle = `rgba(255,255,255,${rnd() * 0.03})`;
    ctx.fillRect(rnd() * w, rnd() * h, 1.5, 1.5);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function standardMaterial(opts) {
  return new THREE.MeshStandardMaterial(opts);
}

function makeLampMaterials() {
  return {
    metal: standardMaterial({ color: 0x9caec3, metalness: 0.42, roughness: 0.34 }),
    metalDark: standardMaterial({ color: 0x546477, metalness: 0.42, roughness: 0.42 }),
    graphite: standardMaterial({ color: 0x647286, metalness: 0.38, roughness: 0.48 }),
    matte: standardMaterial({ color: 0x13171d, metalness: 0.25, roughness: 0.74 }),
    brass: standardMaterial({ color: 0xe6aa56, metalness: 0.4, roughness: 0.3 }),
    rubber: standardMaterial({ color: 0x0e1013, metalness: 0.05, roughness: 0.9 }),
    shade: standardMaterial({
      color: 0xb4c6d9,
      metalness: 0.35,
      roughness: 0.36,
      side: THREE.DoubleSide,
    }),
    shadeInner: standardMaterial({
      color: 0x3a3f48,
      metalness: 0.45,
      roughness: 0.5,
      side: THREE.BackSide,
      emissive: new THREE.Color(0xffb067),
      emissiveIntensity: 0.15,
    }),
    lens: standardMaterial({
      color: 0x111316,
      emissive: new THREE.Color(0xffb067),
      emissiveIntensity: 2.2,
      roughness: 0.28,
      metalness: 0.1,
    }),
    lensGlow: new THREE.MeshBasicMaterial({
      color: 0xffb067,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  };
}

function buildDesk(input, scene, envGroup) {
  const group = new THREE.Group();
  group.name = 'desk';
  const W = input.table.widthCm;
  const D = input.table.depthCm;
  const T = input.table.thicknessCm;

  const topGeo = new RoundedBoxGeometry(W, T, D, 4, 0.8);
  const topMat = standardMaterial({ color: 0x1d2229, metalness: 0.35, roughness: 0.62 });
  const top = new THREE.Mesh(topGeo, topMat);
  top.position.y = -T / 2;
  top.receiveShadow = true;
  top.castShadow = true;
  group.add(top);

  // 边缘倒角高光线
  const trimGeo = new RoundedBoxGeometry(W + 0.15, 0.34, D + 0.15, 2, 0.35);
  const trimMat = standardMaterial({ color: 0x3a4452, metalness: 0.8, roughness: 0.32 });
  const trim = new THREE.Mesh(trimGeo, trimMat);
  trim.position.y = -0.18;
  group.add(trim);

  const matTex = makeDeskMatTexture(input);
  const matGeo = new THREE.PlaneGeometry(W - 0.3, D - 0.3);
  const matMat = standardMaterial({
    map: matTex,
    roughness: 0.86,
    metalness: 0.05,
    color: 0xffffff,
  });
  const mat = new THREE.Mesh(matGeo, matMat);
  mat.rotation.x = -Math.PI / 2;
  mat.position.y = 0.021;
  mat.receiveShadow = true;
  group.add(mat);

  // 底座下方的暗色基座（仅主视口环境层显示）
  const plinthGeo = new RoundedBoxGeometry(W * 0.56, 12, D * 0.5, 3, 1.6);
  const plinthMat = standardMaterial({ color: 0x0d1116, metalness: 0.3, roughness: 0.78 });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = -T - 6;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  plinth.layers.set(1);
  group.add(plinth);

  // 电源线：从底座后方绕出桌面后缘
  const cablePoints = [
    new THREE.Vector3(-4.5, 0.42, -4.5),
    new THREE.Vector3(-10, 0.38, -10),
    new THREE.Vector3(-17, 0.36, -D * 0.32),
    new THREE.Vector3(-21, 0.36, -D * 0.44),
    new THREE.Vector3(-22, 0.36, -D / 2 - 6),
  ];
  const cableCurve = new THREE.CatmullRomCurve3(cablePoints);
  const cableGeo = new THREE.TubeGeometry(cableCurve, 56, 0.38, 8, false);
  const cableMat = standardMaterial({ color: 0x111419, metalness: 0.1, roughness: 0.82 });
  const cable = new THREE.Mesh(cableGeo, cableMat);
  cable.castShadow = true;
  group.add(cable);

  // 线控小开关
  const switchGeo = new RoundedBoxGeometry(2.8, 0.7, 1.5, 2, 0.28);
  const switchMesh = new THREE.Mesh(switchGeo, cableMat);
  switchMesh.position.set(-15.5, 0.62, -D * 0.29);
  switchMesh.rotation.y = 0.5;
  switchMesh.castShadow = true;
  group.add(switchMesh);

  // 色温选型样板（桌面左上角装饰，原创程序化几何）
  const swatch = new THREE.Group();
  const trayGeo = new RoundedBoxGeometry(15, 1.0, 7.2, 2, 0.35);
  const trayMat = standardMaterial({ color: 0x20252d, metalness: 0.45, roughness: 0.5 });
  const tray = new THREE.Mesh(trayGeo, trayMat);
  tray.position.y = 0.5;
  tray.castShadow = true;
  tray.receiveShadow = true;
  swatch.add(tray);
  const chipWarm = new THREE.Mesh(
    new RoundedBoxGeometry(5.4, 0.36, 4.6, 2, 0.16),
    standardMaterial({ color: 0xffb067, emissive: 0xffb067, emissiveIntensity: 0.35, roughness: 0.5 }),
  );
  chipWarm.position.set(-3.2, 1.14, 0);
  swatch.add(chipWarm);
  const chipCool = new THREE.Mesh(
    new RoundedBoxGeometry(5.4, 0.36, 4.6, 2, 0.16),
    standardMaterial({ color: 0xcfe3ff, emissive: 0xcfe3ff, emissiveIntensity: 0.35, roughness: 0.5 }),
  );
  chipCool.position.set(3.2, 1.14, 0);
  swatch.add(chipCool);
  swatch.position.set(-W / 2 + 15.5, 0, -D / 2 + 11.5);
  swatch.rotation.y = 0.24;
  swatch.traverse((o) => {
    o.layers.set(1);
  });
  group.add(swatch);

  scene.add(group);
  return {
    group,
    dispose() {
      scene.remove(group);
      group.traverse((obj) => {
        if (obj.isMesh) {
          obj.geometry?.dispose?.();
          if (obj.material && obj.material !== topMat && obj.material !== cableMat) {
            if (obj.material.map) obj.material.map.dispose();
            obj.material.dispose?.();
          }
        }
      });
      topMat.dispose();
      cableMat.dispose();
      matTex.dispose();
    },
  };
}

function buildLamp(input, scene, materials) {
  const root = new THREE.Group();
  root.name = 'lamp';
  const L1 = input.lamp.lowerArmLengthCm;
  const L2 = input.lamp.upperArmLengthCm;
  const baseH = input.lamp.baseHeightCm;

  // 底座
  const baseGroup = new THREE.Group();
  const basePlate = new THREE.Mesh(
    new THREE.CylinderGeometry(8.4, 9.0, 1.5, 64),
    materials.matte,
  );
  basePlate.position.y = 0.75;
  basePlate.castShadow = true;
  basePlate.receiveShadow = true;
  baseGroup.add(basePlate);

  const baseTop = new THREE.Mesh(
    new THREE.CylinderGeometry(7.0, 7.4, 0.32, 64),
    materials.graphite,
  );
  baseTop.position.y = 1.62;
  baseTop.castShadow = true;
  baseGroup.add(baseTop);

  const baseRing = new THREE.Mesh(
    new THREE.TorusGeometry(6.0, 0.16, 8, 64),
    materials.brass,
  );
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 1.8;
  baseGroup.add(baseRing);

  const baseRing2 = new THREE.Mesh(
    new THREE.TorusGeometry(2.4, 0.1, 8, 48),
    materials.metalDark,
  );
  baseRing2.rotation.x = Math.PI / 2;
  baseRing2.position.y = 1.82;
  baseGroup.add(baseRing2);

  // 底座立柱到肩关节
  const shaftH = Math.max(0.6, baseH - 1.9);
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(1.9, 2.2, shaftH, 32),
    materials.metal,
  );
  shaft.position.y = 1.8 + shaftH / 2;
  shaft.castShadow = true;
  baseGroup.add(shaft);

  const shoulderCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(2.5, 2.5, 1.3, 32),
    materials.metalDark,
  );
  shoulderCollar.position.y = baseH - 0.4;
  baseGroup.add(shoulderCollar);

  // 肩关节转轴（沿 Z）
  const shoulderKnuckle = new THREE.Mesh(
    new THREE.CylinderGeometry(2.65, 2.65, 3.3, 32),
    materials.metalDark,
  );
  shoulderKnuckle.rotation.x = Math.PI / 2;
  shoulderKnuckle.position.set(0, baseH, 0);
  shoulderKnuckle.castShadow = true;
  baseGroup.add(shoulderKnuckle);
  for (const z of [-1.75, 1.75]) {
    const cap = new THREE.Mesh(
      new THREE.TorusGeometry(1.75, 0.28, 8, 32),
      materials.brass,
    );
    cap.position.set(0, baseH, z);
    baseGroup.add(cap);
  }
  root.add(baseGroup);

  // 下臂（局部 +X 沿杆方向）
  const lowerArm = new THREE.Group();
  lowerArm.position.set(0, baseH, 0);
  const lowerBar = new THREE.Mesh(
    new RoundedBoxGeometry(L1 - 2.2, 2.55, 1.95, 4, 0.62),
    materials.metal,
  );
  lowerBar.position.x = L1 / 2;
  lowerBar.castShadow = true;
  lowerBar.receiveShadow = true;
  lowerArm.add(lowerBar);

  const lowerGroove = new THREE.Mesh(
    new RoundedBoxGeometry(L1 - 6.2, 0.5, 2.06, 2, 0.2),
    materials.matte,
  );
  lowerGroove.position.set(L1 / 2, 0.25, 0);
  lowerArm.add(lowerGroove);

  const elbowCap = new THREE.Mesh(
    new THREE.CylinderGeometry(2.1, 2.1, 3.1, 32),
    materials.metalDark,
  );
  elbowCap.rotation.x = Math.PI / 2;
  elbowCap.position.x = L1;
  elbowCap.castShadow = true;
  lowerArm.add(elbowCap);
  for (const z of [-1.64, 1.64]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.22, 8, 28), materials.brass);
    ring.position.set(L1, 0, z);
    lowerArm.add(ring);
  }
  root.add(lowerArm);

  // 上臂（局部 +X 沿杆方向）
  const upperArm = new THREE.Group();
  const upperBar = new THREE.Mesh(
    new RoundedBoxGeometry(L2 - 2.0, 2.3, 1.8, 4, 0.56),
    materials.metal,
  );
  upperBar.position.x = L2 / 2;
  upperBar.castShadow = true;
  upperBar.receiveShadow = true;
  upperArm.add(upperBar);

  const upperGroove = new THREE.Mesh(
    new RoundedBoxGeometry(L2 - 5.6, 0.44, 1.9, 2, 0.18),
    materials.matte,
  );
  upperGroove.position.set(L2 / 2, 0.2, 0);
  upperArm.add(upperGroove);

  const wristKnuckle = new THREE.Mesh(
    new THREE.CylinderGeometry(2.05, 2.05, 3.2, 32),
    materials.metalDark,
  );
  wristKnuckle.rotation.x = Math.PI / 2;
  wristKnuckle.position.x = L2;
  wristKnuckle.castShadow = true;
  upperArm.add(wristKnuckle);
  for (const z of [-1.69, 1.69]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.22, 8, 28), materials.brass);
    ring.position.set(L2, 0, z);
    upperArm.add(ring);
  }
  root.add(upperArm);

  // 颈杆与上臂刚性连接。局部原点为 P2，+X 经过分叉点 F 指向 P3。
  const { neckLengthCm: length, neckStemLengthCm: stem, lensOffsetCm } = input.lamp;
  const { stemRadius, forkZ, forkRadius, s0, s1, r0, r1, capDepth } = HEAD_GEOMETRY;
  const neck = new THREE.Group();
  neck.position.x = L2;
  neck.rotation.z = input.lamp.neckAngleOffsetDeg * DEG2RAD;
  upperArm.add(neck);

  function addRod(x, z, radius, span, alongZ, material) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, span, 24), material);
    rod.position.set(x, 0, z);
    if (alongZ) rod.rotation.x = Math.PI / 2;
    else rod.rotation.z = -Math.PI / 2;
    rod.castShadow = true;
    neck.add(rod);
  }
  addRod(stem / 2, 0, stemRadius, stem, false, materials.metal);
  addRod(stem, 0, forkRadius, forkZ * 2, true, materials.brass);
  const slope = (r1 - r0) / (s1 - s0);
  const pivotRadius = r0 - s0 * slope;
  for (const sign of [-1, 1]) {
    const z = sign * forkZ;
    const bend = new THREE.Mesh(new THREE.SphereGeometry(forkRadius, 16, 12), materials.brass);
    bend.position.set(stem, 0, z);
    neck.add(bend);
    addRod((stem + length) / 2, z, forkRadius, length - stem, false, materials.brass);
    // 两枚短轴从叉臂内侧接入罩壳轴座，中心留空。
    const seat = pivotRadius - 0.16;
    addRod(length, sign * (forkZ + seat) / 2, 0.31, forkZ - seat, true, materials.metal);
    addRod(length, z, 0.53, 2 * forkRadius, true, materials.brass);
    addRod(length, sign * (forkZ + forkRadius), 0.28, 0.07, true, materials.matte);
  }

  // 灯头绕 P3 独立俯仰，局部 +X 沿光轴。前缘与内衬共用同一圈顶点半径。
  const head = new THREE.Group();
  const wall = 0.18;
  for (const inset of [0, wall]) {
    const shell = new THREE.Mesh(
      new THREE.CylinderGeometry(r1 - inset, r0 - inset, s1 - s0, 64, 1, true),
      inset ? materials.shadeInner : materials.shade,
    );
    shell.rotation.z = -Math.PI / 2;
    shell.position.x = (s0 + s1) / 2;
    shell.castShadow = !inset;
    shell.receiveShadow = true;
    head.add(shell);
  }
  const rearCap = new THREE.Mesh(
    new THREE.SphereGeometry(r0, 64, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    materials.graphite,
  );
  rearCap.scale.y = capDepth / r0;
  rearCap.rotation.z = Math.PI / 2;
  rearCap.position.x = s0;
  rearCap.castShadow = true;
  head.add(rearCap);

  function addFace(x, geometry, material) {
    const face = new THREE.Mesh(geometry, material);
    face.rotation.y = Math.PI / 2;
    face.position.x = x;
    head.add(face);
  }
  const aperture = r0 + (lensOffsetCm - s0) * slope - wall;
  const lensRadius = aperture - 0.1;
  addFace(s1, new THREE.RingGeometry(r1 - wall, r1, 64), materials.brass);
  addFace(lensOffsetCm, new THREE.RingGeometry(lensRadius, aperture, 64), materials.matte);
  addFace(lensOffsetCm, new THREE.CircleGeometry(lensRadius, 64), materials.lens);
  addFace(lensOffsetCm + 0.015, new THREE.CircleGeometry(lensRadius, 64), materials.lensGlow);
  root.add(head);

  // 悬停 / 拖拽高亮环（吸附在灯头附近）
  const hoverRingMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    toneMapped: false,
  });
  const hoverRing = new THREE.Mesh(new THREE.TorusGeometry(HEAD_RING_RADIUS, 0.18, 10, 64), hoverRingMat);
  hoverRing.visible = false;
  hoverRing.layers.set(2);
  root.add(hoverRing);

  scene.add(root);
  return {
    root,
    baseGroup,
    lowerArm,
    upperArm,
    head,
    hoverRing,
    hoverRingMat,
    dispose() {
      scene.remove(root);
      root.traverse((obj) => {
        if (obj.isMesh) {
          if (obj.geometry) obj.geometry.dispose();
        }
      });
      hoverRingMat.dispose();
    },
  };
}

function buildCoverageObjects(scene) {
  const group = new THREE.Group();
  group.name = 'coverage-3d';
  group.layers.set(2);

  const fillMat = new THREE.MeshBasicMaterial({
    color: WARM_HEX,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const fill = new THREE.Mesh(new THREE.BufferGeometry(), fillMat);
  fill.frustumCulled = false;
  fill.layers.set(2);
  group.add(fill);

  const outlineMat = new THREE.LineBasicMaterial({
    color: WARM_HEX,
    transparent: true,
    opacity: 0.95,
    toneMapped: false,
  });
  const outline = new THREE.LineLoop(new THREE.BufferGeometry(), outlineMat);
  outline.frustumCulled = false;
  outline.layers.set(2);
  group.add(outline);

  const ellipseMat = new THREE.LineDashedMaterial({
    color: WARM_HEX,
    transparent: true,
    opacity: 0.55,
    dashSize: 2.2,
    gapSize: 1.8,
    toneMapped: false,
  });
  const ellipse = new THREE.LineLoop(new THREE.BufferGeometry(), ellipseMat);
  ellipse.frustumCulled = false;
  ellipse.layers.set(2);
  group.add(ellipse);

  const axisMat = new THREE.LineDashedMaterial({
    color: WARM_HEX,
    transparent: true,
    opacity: 0.88,
    dashSize: 1.8,
    gapSize: 1.2,
    toneMapped: false,
  });
  const axis = new THREE.Line(new THREE.BufferGeometry(), axisMat);
  axis.frustumCulled = false;
  axis.layers.set(2);
  group.add(axis);

  const markerMat = new THREE.MeshBasicMaterial({
    color: WARM_HEX,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const markerGroup = new THREE.Group();
  markerGroup.layers.set(2);
  markerGroup.position.y = 0.16;

  const ring = new THREE.Mesh(new THREE.RingGeometry(2.7, 3.35, 56), markerMat);
  ring.rotation.x = -Math.PI / 2;
  ring.layers.set(2);
  markerGroup.add(ring);

  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.85, 24), markerMat);
  dot.rotation.x = -Math.PI / 2;
  dot.position.y = 0.01;
  dot.layers.set(2);
  markerGroup.add(dot);

  const crossH = new THREE.Mesh(new THREE.PlaneGeometry(9, 0.55), markerMat);
  crossH.rotation.x = -Math.PI / 2;
  crossH.position.y = 0.005;
  crossH.layers.set(2);
  markerGroup.add(crossH);

  const crossV = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 9), markerMat);
  crossV.rotation.x = -Math.PI / 2;
  crossV.position.y = 0.005;
  crossV.layers.set(2);
  markerGroup.add(crossV);
  group.add(markerGroup);

  scene.add(group);
  return { group, fill, fillMat, outline, outlineMat, ellipse, ellipseMat, axis, axisMat, markerGroup, markerMat };
}

function makeBeamMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uApex: { value: new THREE.Vector3() },
      uAxis: { value: new THREE.Vector3(0, -1, 0) },
      uCosHalf: { value: Math.cos(30 * DEG2RAD) },
      uCosSoft: { value: Math.cos(30 * 0.78 * DEG2RAD) },
      uColor: { value: new THREE.Color(0xffb067) },
      uIntensity: { value: 1 },
      uGain: { value: 620 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldPos;
      uniform vec3 uApex;
      uniform vec3 uAxis;
      uniform float uCosHalf;
      uniform float uCosSoft;
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uGain;

      void main() {
        vec3 toPoint = vWorldPos - uApex;
        float dist = length(toPoint);
        if (dist < 1e-3) discard;
        vec3 dir = toPoint / dist;
        float cosAngle = dot(dir, uAxis);
        // 光锥内亮芯 + 边缘平滑衰减
        float cone = smoothstep(uCosHalf, uCosSoft, cosAngle);
        // 朗伯余弦（平面法线 +Y）与平方反比，得到物理相关的照度分布
        float cosIncident = max(0.0, -dir.y);
        float irradiance = cone * cosIncident / (dist * dist);
        vec3 color = uColor * irradiance * uGain * uIntensity;
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createStage({ mainCanvas, sideCanvas, topCanvas }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c1016);
  scene.fog = new THREE.Fog(0x0c1016, 190, 420);

  const mainRenderer = makeRenderer(mainCanvas, true);
  const sideRenderer = makeRenderer(sideCanvas, false);
  const topRenderer = makeRenderer(topCanvas, false);

  // 相机
  const mainCamera = new THREE.PerspectiveCamera(37, 1, 0.5, 600);
  mainCamera.position.set(80, 72, 108);
  mainCamera.lookAt(11, 32, 0);
  mainCamera.layers.enable(1);
  mainCamera.layers.enable(2);

  const sideCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 500);
  sideCamera.position.set(SIDE_FRAME.centerX, SIDE_FRAME.centerY, 160);
  sideCamera.up.set(0, 1, 0);
  sideCamera.lookAt(SIDE_FRAME.centerX, SIDE_FRAME.centerY, 0);

  const topCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 500);
  topCamera.position.set(0, 160, 0);
  topCamera.up.set(0, 0, -1);
  topCamera.lookAt(0, 0, 0);

  // 灯光
  const hemi = new THREE.HemisphereLight(0xd9e5ff, 0x807365, 0.46);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff0dd, 2.3);
  keyLight.position.set(70, 105, 85);
  keyLight.target.position.set(8, 10, 0);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -95;
  keyLight.shadow.camera.right = 95;
  keyLight.shadow.camera.top = 90;
  keyLight.shadow.camera.bottom = -70;
  keyLight.shadow.camera.near = 20;
  keyLight.shadow.camera.far = 320;
  keyLight.shadow.bias = -0.0006;
  keyLight.shadow.normalBias = 0.35;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const rimLight = new THREE.DirectionalLight(0x96baff, 1.55);
  rimLight.position.set(-85, 55, -70);
  rimLight.target.position.set(10, 22, 0);
  scene.add(rimLight);
  scene.add(rimLight.target);

  const fillLight = new THREE.PointLight(0xbfd4ff, 42, 220, 1.0);
  fillLight.position.set(20, 70, 70);
  scene.add(fillLight);

  // 主视口环境层（layer 1）：背景、地面、装饰
  const backdropTex = makeBackdropTexture();
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(620, 360),
    new THREE.MeshBasicMaterial({ map: backdropTex, toneMapped: false, fog: false }),
  );
  backdrop.position.set(0, 42, -150);
  backdrop.layers.set(1);
  scene.add(backdrop);

  const floorMat = standardMaterial({ color: 0x0b0f14, roughness: 0.95, metalness: 0.05 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(700, 460), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -18, -30);
  floor.receiveShadow = true;
  floor.layers.set(1);
  scene.add(floor);

  // 台灯自身光源
  const lampSpot = new THREE.SpotLight(0xffb067, 0, 0, Math.PI / 6, 0.55, 1.55);
  lampSpot.position.set(0, 30, 0);
  lampSpot.target.position.set(30, 0, 0);
  scene.add(lampSpot);
  scene.add(lampSpot.target);
  lampSpot.layers.enable(1);

  const lensSpill = new THREE.PointLight(0xffb067, 0, 60, 1.6);
  scene.add(lensSpill);
  lensSpill.layers.enable(1);

  // 桌面照度光斑
  const beamMat = makeBeamMaterial();
  const beamMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), beamMat);
  beamMesh.rotation.x = -Math.PI / 2;
  beamMesh.position.y = 0.065;
  beamMesh.renderOrder = 2;
  scene.add(beamMesh);

  const materials = makeLampMaterials();
  const coverageObjects = buildCoverageObjects(scene);

  let desk = null;
  let lamp = null;
  let currentInput = null;
  let currentDerived = null;
  let currentState = null;
  let metrics = {
    side: { scale: 1, centerX: SIDE_FRAME.centerX, centerY: SIDE_FRAME.centerY },
    top: { scale: 1, centerX: 0, centerZ: 0 },
  };
  let sizes = {
    main: { w: 0, h: 0 },
    side: { w: 0, h: 0 },
    top: { w: 0, h: 0 },
  };
  let hoverOrDrag = false;

  function setInput(input) {
    if (currentInput && currentInput === input) return;
    currentInput = input;
    if (desk) desk.dispose();
    desk = buildDesk(input, scene, null);
    if (lamp) lamp.dispose();
    lamp = buildLamp(input, scene, materials);

    // 光斑平面匹配新桌面
    beamMesh.geometry.dispose();
    beamMesh.geometry = new THREE.PlaneGeometry(input.table.widthCm - 0.4, input.table.depthCm - 0.4);

    // 灯光 & 雾适配不同桌面尺度
    const W = input.table.widthCm;
    const D = input.table.depthCm;
    keyLight.shadow.camera.left = -W * 0.8;
    keyLight.shadow.camera.right = W * 0.8;
    keyLight.shadow.camera.top = 95;
    keyLight.shadow.camera.bottom = -75;
    keyLight.shadow.camera.updateProjectionMatrix();
    backdrop.position.x = W * 0.1;

    resize();
  }

  function update(derived, state) {
    currentDerived = derived;
    currentState = state;
    if (!lamp || !currentInput) return;

    const { fk, beam, coverage, tempMeta } = derived;
    const accent = state.colorTemp === 'cool' ? COOL_HEX : WARM_HEX;
    const tempColor = new THREE.Color(tempMeta.colorHex);

    // 灯臂姿态
    lamp.lowerArm.position.set(fk.shoulder.x, fk.shoulder.y, 0);
    lamp.lowerArm.rotation.z = fk.lowerArmDeg * DEG2RAD;
    lamp.upperArm.position.set(fk.elbow.x, fk.elbow.y, 0);
    lamp.upperArm.rotation.z = fk.upperArmDeg * DEG2RAD;
    lamp.head.position.set(fk.headPivot.x, fk.headPivot.y, fk.headPivot.z);
    lamp.head.rotation.z = fk.headTiltDeg * DEG2RAD;

    // 悬停高亮环
    const showRing = hoverOrDrag && state.foldPhase === 'open';
    lamp.hoverRing.visible = showRing;
    if (showRing) {
      lamp.hoverRing.position.copy(lamp.head.position);
      lamp.hoverRing.quaternion.copy(mainCamera.quaternion);
      lamp.hoverRingMat.color.copy(tempColor);
    }

    // 发光面与灯光
    const intensity = beam.intensity;
    materials.lens.emissive.copy(tempColor);
    materials.lens.emissiveIntensity = 0.12 + 2.6 * intensity;
    materials.shadeInner.emissive.copy(tempColor);
    materials.shadeInner.emissiveIntensity = 0.08 + 1.1 * intensity;
    materials.lensGlow.color.copy(tempColor);
    materials.lensGlow.opacity = 0.26 * intensity;

    lampSpot.color.copy(tempColor);
    lampSpot.position.set(beam.apex.x, beam.apex.y, 0);
    const spotTargetDist = 34;
    lampSpot.target.position.set(
      beam.apex.x + beam.axis.x * spotTargetDist,
      beam.apex.y + beam.axis.y * spotTargetDist,
      0,
    );
    lampSpot.angle = clamp(beam.coneHalfAngleDeg * DEG2RAD, 0.05, Math.PI / 2 - 0.02);
    lampSpot.penumbra = 0.6;
    lampSpot.intensity = 105 * intensity * beam.intensityScale;

    lensSpill.color.copy(tempColor);
    lensSpill.position.set(beam.apex.x, beam.apex.y, 0);
    lensSpill.intensity = 11 * intensity * beam.intensityScale;

    // 换色温时环境补光轻微染色，不改变几何
    hemi.intensity = state.colorTemp === 'cool' ? 1.1 : 1.0;

    // 光斑着色器
    beamMat.uniforms.uApex.value.set(beam.apex.x, beam.apex.y, beam.apex.z);
    beamMat.uniforms.uAxis.value.set(beam.axis.x, beam.axis.y, beam.axis.z).normalize();
    const beta = beam.coneHalfAngleDeg * DEG2RAD;
    const soft = currentInput.lamp.beam.softEdge;
    beamMat.uniforms.uCosHalf.value = Math.cos(beta);
    beamMat.uniforms.uCosSoft.value = Math.cos(beta * soft);
    beamMat.uniforms.uColor.value.copy(tempColor);
    beamMat.uniforms.uIntensity.value = intensity * beam.intensityScale;
    beamMat.uniforms.uGain.value = 620;
    beamMesh.visible = intensity > 0.002;

    // 3D 覆盖标注
    updateCoverageObjects(coverage, accent, beam);
  }

  function updateCoverageObjects(coverage, accent, beam) {
    const co = coverageObjects;
    if (!coverage.active) {
      co.group.visible = false;
      return;
    }
    co.group.visible = true;
    const col = new THREE.Color(currentInput.colorTemperatures[currentState.colorTemp].colorHex);
    co.fillMat.color.copy(col);
    co.outlineMat.color.copy(col);
    co.ellipseMat.color.copy(col);
    co.axisMat.color.copy(col);
    co.markerMat.color.copy(col);

    // 覆盖多边形（凸多边形，扇形三角剖分）
    const poly = coverage.polygon;
    const yFill = 0.1;
    if (poly.length >= 3) {
      const triCount = poly.length - 2;
      const positions = new Float32Array(triCount * 9);
      let ptr = 0;
      for (let i = 1; i < poly.length - 1; i += 1) {
        positions[ptr++] = poly[0].x;
        positions[ptr++] = yFill;
        positions[ptr++] = poly[0].z;
        positions[ptr++] = poly[i].x;
        positions[ptr++] = yFill;
        positions[ptr++] = poly[i].z;
        positions[ptr++] = poly[i + 1].x;
        positions[ptr++] = yFill;
        positions[ptr++] = poly[i + 1].z;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      co.fill.geometry.dispose();
      co.fill.geometry = geo;

      const loopPos = new Float32Array(poly.length * 3);
      for (let i = 0; i < poly.length; i += 1) {
        loopPos[i * 3] = poly[i].x;
        loopPos[i * 3 + 1] = 0.14;
        loopPos[i * 3 + 2] = poly[i].z;
      }
      const loopGeo = new THREE.BufferGeometry();
      loopGeo.setAttribute('position', new THREE.BufferAttribute(loopPos, 3));
      co.outline.geometry.dispose();
      co.outline.geometry = loopGeo;
    }

    // 外接椭圆：未裁切时与覆盖边界重合；裁切时仅由 2D 俯视图虚线展示越界部分，避免 3D 虚线悬浮桌面之外
    co.ellipse.visible = !coverage.clipped;
    const ellipse = coverage.ellipse;
    const N = 120;
    const ePos = new Float32Array(N * 3);
    for (let i = 0; i < N; i += 1) {
      const t = (i / N) * Math.PI * 2;
      const cp = Math.cos(t) * ellipse.semiParallelCm;
      const sp = Math.sin(t) * ellipse.semiPerpendicularCm;
      ePos[i * 3] = ellipse.center.x + ellipse.parallelDir.x * cp + ellipse.perpDir.x * sp;
      ePos[i * 3 + 1] = 0.11;
      ePos[i * 3 + 2] = ellipse.center.z + ellipse.parallelDir.z * cp + ellipse.perpDir.z * sp;
    }
    const eGeo = new THREE.BufferGeometry();
    eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
    co.ellipse.geometry.dispose();
    co.ellipse.geometry = eGeo;
    co.ellipse.computeLineDistances();

    // 光轴虚线：发光面 → 光轴落点 → 少量延长
    const apex = beam.apex;
    const spot = coverage.spotCenter;
    const dx = spot.x - apex.x;
    const dz = spot.z - apex.z;
    const ext = 0.12;
    const aPos = new Float32Array([
      apex.x,
      apex.y,
      apex.z,
      spot.x,
      0.12,
      spot.z,
      spot.x + dx * ext,
      0.12,
      spot.z + dz * ext,
    ]);
    const aGeo = new THREE.BufferGeometry();
    aGeo.setAttribute('position', new THREE.BufferAttribute(aPos, 3));
    co.axis.geometry.dispose();
    co.axis.geometry = aGeo;
    co.axis.computeLineDistances();

    co.markerGroup.position.set(spot.x, 0.17, spot.z);
  }

  function resize() {
    const measure = (canvas, key) => {
      const parent = canvas.parentElement;
      if (!parent) return false;
      const w = Math.max(1, Math.floor(parent.clientWidth));
      const h = Math.max(1, Math.floor(parent.clientHeight));
      sizes[key] = { w, h };
      return true;
    };
    measure(mainCanvas, 'main');
    measure(sideCanvas, 'side');
    measure(topCanvas, 'top');

    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (sizes.main.w > 0 && sizes.main.h > 0) {
      mainRenderer.setPixelRatio(dpr);
      mainRenderer.setSize(sizes.main.w, sizes.main.h, false);
      mainCamera.aspect = sizes.main.w / sizes.main.h;
      mainCamera.updateProjectionMatrix();
    }

    if (sizes.side.w > 0 && sizes.side.h > 0) {
      sideRenderer.setPixelRatio(dpr);
      sideRenderer.setSize(sizes.side.w, sizes.side.h, false);
      const scale = Math.min(sizes.side.w / SIDE_FRAME.width, sizes.side.h / SIDE_FRAME.height);
      const halfW = sizes.side.w / (2 * scale);
      const halfH = sizes.side.h / (2 * scale);
      sideCamera.left = -halfW;
      sideCamera.right = halfW;
      sideCamera.top = halfH;
      sideCamera.bottom = -halfH;
      sideCamera.updateProjectionMatrix();
      metrics.side = {
        scale,
        centerX: SIDE_FRAME.centerX,
        centerY: SIDE_FRAME.centerY,
      };
    }

    if (sizes.top.w > 0 && sizes.top.h > 0 && currentInput) {
      topRenderer.setPixelRatio(dpr);
      topRenderer.setSize(sizes.top.w, sizes.top.h, false);
      const W = currentInput.table.widthCm;
      const D = currentInput.table.depthCm;
      const scale = Math.min(
        sizes.top.w / (W + TOP_FRAME_MARGIN),
        sizes.top.h / (D + TOP_FRAME_MARGIN),
      );
      const halfW = sizes.top.w / (2 * scale);
      const halfH = sizes.top.h / (2 * scale);
      topCamera.left = -halfW;
      topCamera.right = halfW;
      topCamera.top = halfH;
      topCamera.bottom = -halfH;
      topCamera.updateProjectionMatrix();
      metrics.top = { scale, centerX: 0, centerZ: 0 };
    }
  }

  function renderAll() {
    mainRenderer.render(scene, mainCamera);
    sideRenderer.render(scene, sideCamera);
    topRenderer.render(scene, topCamera);
  }

  function projectMain(x, y, z) {
    const vec = new THREE.Vector3(x, y, z).project(mainCamera);
    const rect = mainCanvas.getBoundingClientRect();
    return {
      clientX: rect.left + (vec.x * 0.5 + 0.5) * rect.width,
      clientY: rect.top + (-vec.y * 0.5 + 0.5) * rect.height,
      ndcX: vec.x,
      ndcY: vec.y,
      ndcZ: vec.z,
      inside: Math.abs(vec.x) <= 1 && Math.abs(vec.y) <= 1 && vec.z >= -1 && vec.z <= 1,
    };
  }

  function pointerToArmPlane(clientX, clientY) {
    const rect = mainCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndc = {
      x: ((clientX - rect.left) / rect.width) * 2 - 1,
      y: -(((clientY - rect.top) / rect.height) * 2 - 1),
    };
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, mainCamera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const hit = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    if (!hit) return null;
    return { x: hit.x, y: hit.y, z: 0 };
  }

  function hitTestHead(clientX, clientY, extraRadius = 0) {
    if (!currentDerived) return false;
    const rect = mainCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const ndc = {
      x: ((clientX - rect.left) / rect.width) * 2 - 1,
      y: -(((clientY - rect.top) / rect.height) * 2 - 1),
    };
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, mainCamera);
    const pivot = currentDerived.fk.headPivot;
    const sphere = new THREE.Sphere(new THREE.Vector3(pivot.x, pivot.y, pivot.z), HEAD_RING_RADIUS + extraRadius);
    return raycaster.ray.intersectsSphere(sphere);
  }

  function setHoverOrDrag(value) {
    hoverOrDrag = value;
    if (lamp) {
      if (currentDerived && currentState) update(currentDerived, currentState);
    }
  }

  function getMetrics() {
    return metrics;
  }

  function getSizes() {
    return sizes;
  }

  function getContextInfo() {
    const gl = mainRenderer.getContext();
    return {
      webgl2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext,
      version: gl.getParameter(gl.VERSION),
      shadingLanguageVersion: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
      renderer: mainRenderer.info && mainRenderer.render && mainRenderer.info.render ? mainRenderer.info.render : null,
    };
  }

  function dispose() {
    desk?.dispose();
    lamp?.dispose();
    backdropTex.dispose();
    backdrop.geometry.dispose();
    backdrop.material.dispose();
    floor.geometry.dispose();
    floorMat.dispose();
    beamMesh.geometry.dispose();
    beamMat.dispose();
    mainRenderer.dispose();
    sideRenderer.dispose();
    topRenderer.dispose();
  }

  return {
    scene,
    mainCamera,
    sideCamera,
    topCamera,
    setInput,
    update,
    resize,
    renderAll,
    projectMain,
    pointerToArmPlane,
    hitTestHead,
    setHoverOrDrag,
    getMetrics,
    getSizes,
    getContextInfo,
    get currentDerived() {
      return currentDerived;
    },
    dispose,
  };
}
