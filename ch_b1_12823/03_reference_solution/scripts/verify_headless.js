#!/usr/bin/env node
/**
 * 折叠台灯选型台 · 自动化无头 Chrome 验收脚本
 *
 * - 启动随 dist 附带的 Node 标准库静态服务器（dist/serve.mjs）在回环地址提供页面
 * - 阻断所有非本地请求并记录请求/控制台/页面异常
 * - 在 1280×720 与 1440×900 两档分辨率下执行完整预设操作序列（真实鼠标/键盘事件）
 * - 输出结构化断言日志与同机位状态截图
 *
 * 用法：
 *   node scripts/verify_headless.js --dist dist --log-dir <dir> --shot-dir <dir> [--shot-copy <dir>]
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { startStaticServer } from './serve.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const deliveryRoot = path.resolve(projectRoot, '..');

const DEFAULT_CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const RESOLUTIONS = [
  { width: 1280, height: 720, tag: '1280x720' },
  { width: 1440, height: 900, tag: '1440x900' },
];

function parseArgs(argv) {
  const args = {
    dist: path.join(projectRoot, 'dist'),
    logDir: path.join(projectRoot, 'evidence'),
    shotDir: path.join(projectRoot, 'evidence', 'screenshots'),
    shotCopy: null,
    chrome: DEFAULT_CHROME,
    resolutions: '1280x720,1440x900',
    keepOpen: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dist') args.dist = path.resolve(argv[++i]);
    else if (a === '--log-dir') args.logDir = path.resolve(argv[++i]);
    else if (a === '--shot-dir') args.shotDir = path.resolve(argv[++i]);
    else if (a === '--shot-copy') args.shotCopy = path.resolve(argv[++i]);
    else if (a === '--chrome') args.chrome = argv[++i];
    else if (a === '--resolutions') args.resolutions = argv[++i];
    else if (a === '--out') {
      const out = path.resolve(argv[++i]);
      args.logDir = out;
      args.shotDir = path.join(out, 'screenshots');
    } else if (a === '--help') {
      console.log('用法：node verify_headless.js --dist dist --log-dir <dir> --shot-dir <dir> [--shot-copy <dir>] [--chrome <path>] [--resolutions 1280x720,1440x900]');
      process.exit(0);
    }
  }
  args.dist = path.resolve(args.dist);
  return args;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normDeg(v) {
  let a = (((v + 180) % 360) + 360) % 360 - 180;
  if (a === -180) a = 180;
  return a;
}

function round(v, d = 4) {
  const f = 10 ** d;
  return Math.round((v + Number.EPSILON) * f) / f;
}

function parseDegText(text) {
  if (typeof text !== 'string') return NaN;
  const cleaned = text.replace(/[−–—]/g, '-').replace(/[^\d.+\-]/g, '');
  return Number.parseFloat(cleaned);
}

function canonicalState(snap) {
  return {
    inputId: snap.inputId,
    pose: snap.pose,
    colorTemp: snap.colorTemp,
    foldPhase: snap.foldPhase,
    folded: snap.folded,
  };
}

/** 独立于参考实现的几何推导：仅用于交叉校验光轴落点与关节位置。 */
function independentGeometry(input, pose) {
  const rad = (d) => (d * Math.PI) / 180;
  const lamp = input.lamp;
  const p0 = { x: 0, y: lamp.baseHeightCm };
  const p1 = {
    x: p0.x + lamp.lowerArmLengthCm * Math.cos(rad(pose.lowerArmDeg)),
    y: p0.y + lamp.lowerArmLengthCm * Math.sin(rad(pose.lowerArmDeg)),
  };
  const p2 = {
    x: p1.x + lamp.upperArmLengthCm * Math.cos(rad(pose.upperArmDeg)),
    y: p1.y + lamp.upperArmLengthCm * Math.sin(rad(pose.upperArmDeg)),
  };
  const axis = { x: Math.cos(rad(pose.headTiltDeg)), y: Math.sin(rad(pose.headTiltDeg)) };
  const angle = rad(pose.upperArmDeg + lamp.neckAngleOffsetDeg);
  const along = length => ({ x: p2.x + length * Math.cos(angle), y: p2.y + length * Math.sin(angle) });
  const neckStemEnd = along(lamp.neckStemLengthCm);
  const headPivot = along(lamp.neckLengthCm);
  const apex = {
    x: headPivot.x + lamp.lensOffsetCm * axis.x,
    y: headPivot.y + lamp.lensOffsetCm * axis.y,
  };
  const t = -apex.y / axis.y;
  const landing = { x: apex.x + axis.x * t, z: 0 };
  const includedAngleDeg = Math.abs(normDeg(pose.upperArmDeg - pose.lowerArmDeg));
  return { shoulder: p0, elbow: p1, wrist: p2, neckStemEnd, headPivot, lensApex: apex, apex, axis, landing, includedAngleDeg };
}

async function startDistServer(distDir) {
  const script = path.join(distDir, 'serve.mjs');
  if (fs.existsSync(script)) {
    const child = spawn(process.execPath, [script, '--dir', distDir, '--port', '0', '--quiet'], {
      cwd: distDir,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    const info = await new Promise((resolve, reject) => {
      let buf = '';
      const timeout = setTimeout(() => reject(new Error(`等待静态服务器就绪超时：${stderr}`)), 8000);
      child.stdout.on('data', (chunk) => {
        buf += chunk.toString();
        const line = buf.split('\n').find((l) => l.startsWith('LAMP_SERVER_READY '));
        if (line) {
          clearTimeout(timeout);
          try {
            resolve(JSON.parse(line.slice('LAMP_SERVER_READY '.length)));
          } catch (error) {
            reject(error);
          }
        }
      });
      child.once('exit', (code) => {
        clearTimeout(timeout);
        reject(new Error(`静态服务器提前退出（code=${code}）：${stderr}`));
      });
    });
    return {
      url: info.url,
      port: info.port,
      mode: 'dist/serve.mjs 子进程',
      async close() {
        child.kill('SIGTERM');
        await sleep(120);
        if (child.exitCode === null) child.kill('SIGKILL');
      },
    };
  }
  const handle = await startStaticServer({ root: distDir, port: 0, quiet: true });
  return {
    url: handle.url,
    port: handle.port,
    mode: '内建 serve.js',
    async close() {
      await handle.close();
    },
  };
}

class Recorder {
  constructor() {
    this.assertions = [];
    this.cases = [];
    this.firstDivergence = null;
    this.currentCase = null;
    this.stepCounter = 0;
  }

  beginCase(id, title, resolution, reqIds, opts = {}) {
    this.currentCase = {
      id,
      title,
      resolution,
      reqIds,
      startInput: opts.startInput || null,
      steps: [],
      screenshots: [],
      pass: true,
    };
    this.cases.push(this.currentCase);
    this.stepCounter = 0;
  }

  step(fields) {
    this.stepCounter += 1;
    const entry = {
      caseId: this.currentCase.id,
      resolution: this.currentCase.resolution,
      step: this.stepCounter,
      action: fields.action,
      input: fields.input ?? null,
      expected: fields.expected ?? null,
      actual: fields.actual ?? null,
      tolerance: fields.tolerance ?? null,
      pass: Boolean(fields.pass),
      reqIds: fields.reqIds || this.currentCase.reqIds,
      screenshot: fields.screenshot || null,
    };
    this.currentCase.steps.push(entry);
    this.assertions.push(entry);
    if (!entry.pass) {
      this.currentCase.pass = false;
      if (!this.firstDivergence) {
        this.firstDivergence = {
          caseId: entry.caseId,
          resolution: entry.resolution,
          step: entry.step,
          action: entry.action,
          input: entry.input,
          expected: entry.expected,
          actual: entry.actual,
          tolerance: entry.tolerance,
        };
      }
    }
    return entry.pass;
  }

  assertClose(action, actual, expected, tolerance, extra = {}) {
    const pass = Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance;
    return this.step({
      action,
      input: extra.input ?? null,
      expected: extra.expectedLabel ?? expected,
      actual: round(actual, extra.digits ?? 4),
      tolerance: `±${tolerance}${extra.unit || ''}`,
      pass,
      reqIds: extra.reqIds,
      screenshot: extra.screenshot,
    });
  }

  assertTrue(action, pass, expected, actual, extra = {}) {
    return this.step({
      action,
      input: extra.input ?? null,
      expected,
      actual,
      tolerance: extra.tolerance ?? null,
      pass: Boolean(pass),
      reqIds: extra.reqIds,
      screenshot: extra.screenshot,
    });
  }

  endCase() {
    if (this.currentCase && this.currentCase.screenshots.length > 0) {
      this.currentCase.screenshots = Array.from(new Set(this.currentCase.screenshots));
    }
    this.currentCase = null;
  }
}

function createCollectors(resolutionTag) {
  return {
    resolution: resolutionTag,
    requests: [],
    externalBlocked: [],
    console: [],
    pageErrors: [],
    requestFailures: [],
  };
}

function attachCollectors(page, collector, baseUrl, pageName, options = {}) {
  page.on('request', (req) => {
    collector.requests.push({
      page: pageName,
      method: req.method(),
      url: req.url(),
      resourceType: req.resourceType(),
      allowed: req.url().startsWith(baseUrl + '/') || req.url() === baseUrl,
    });
  });
  page.on('console', (msg) => {
    const entry = {
      page: pageName,
      type: msg.type(),
      text: msg.text(),
      location: msg.location(),
    };
    collector.console.push(entry);
  });
  page.on('pageerror', (err) => {
    collector.pageErrors.push({ page: pageName, message: err.message, stack: err.stack || '' });
  });
  page.on('requestfailed', (req) => {
    collector.requestFailures.push({
      page: pageName,
      url: req.url(),
      failure: req.failure()?.errorText || 'unknown',
    });
  });
  page.on('response', (res) => {
    if (options.trackResponses) {
      // 仅用于诊断，不影响断言
      collector.requests.push({
        page: pageName,
        responseStatus: res.status(),
        url: res.url(),
      });
    }
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const resolutions = args.resolutions
    .split(',')
    .map((pair) => {
      const [w, h] = pair.split('x').map(Number);
      return { width: w, height: h, tag: `${w}x${h}` };
    })
    .filter((r) => r.width > 0 && r.height > 0);

  await fsp.mkdir(args.logDir, { recursive: true });
  await fsp.mkdir(args.shotDir, { recursive: true });
  if (args.shotCopy) await fsp.mkdir(args.shotCopy, { recursive: true });

  const packageInputsDir = path.join(deliveryRoot, '02_inputs');
  const distInputsDir = path.join(args.dist, 'data');
  const inputsDir = fs.existsSync(path.join(packageInputsDir, 'default_lamp.json'))
    ? packageInputsDir
    : distInputsDir;
  const defaultInput = JSON.parse(await fsp.readFile(path.join(inputsDir, 'default_lamp.json'), 'utf8'));
  const boundaryInput = JSON.parse(await fsp.readFile(path.join(inputsDir, 'boundary_lamp.json'), 'utf8'));
  const boundaryFile = path.join(args.dist, 'data', 'boundary_lamp.json');
  if (!fs.existsSync(boundaryFile)) throw new Error(`dist 缺少 data/boundary_lamp.json：${args.dist}`);

  const server = await startDistServer(args.dist);
  const baseUrl = server.url;
  console.log(`[verify] static server ready: ${baseUrl} (${server.mode})`);

  const browser = await chromium.launch({
    executablePath: args.chrome,
    headless: true,
    args: [
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--disable-extensions',
      '--disable-default-apps',
      '--metrics-recording-only',
      '--mute-audio',
      '--hide-scrollbars',
      '--force-color-profile=srgb',
      '--use-angle=metal',
      '--ignore-gpu-blocklist',
      '--enable-webgl',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ],
  });
  const browserVersion = browser.version();
  console.log(`[verify] Chrome ${browserVersion} launched`);

  const recorder = new Recorder();
  const allCollectors = [];
  const screenshotFiles = new Set();

  for (const res of resolutions) {
    const collector = createCollectors(res.tag);
    allCollectors.push(collector);
    const shot = async (page, name) => {
      const filename = `${name}__${res.tag}.png`;
      const filePath = path.join(args.shotDir, filename);
      await page.screenshot({ path: filePath, fullPage: false, animations: 'allow' });
      screenshotFiles.add(filename);
      return filename;
    };

    const context = await browser.newContext({
      viewport: { width: res.width, height: res.height },
      deviceScaleFactor: 1,
      locale: 'zh-CN',
      colorScheme: 'dark',
    });
    const externalBlocked = [];
    await context.route('**/*', async (route) => {
      const url = route.request().url();
      if (url.startsWith(baseUrl + '/') || url === baseUrl) {
        await route.continue();
      } else {
        externalBlocked.push({ page: 'context', url, resourceType: route.request().resourceType() });
        collector.externalBlocked.push({ url, resourceType: route.request().resourceType() });
        await route.abort('blockedbyclient');
      }
    });

    const page = await context.newPage();
    attachCollectors(page, collector, baseUrl, `main@${res.tag}`);
    await page.goto(`${baseUrl}/`, { waitUntil: 'load' });

    const readyOk = await page
      .waitForFunction(() => window.__LAMP_DEBUG__ && window.__LAMP_DEBUG__.ready === true, { timeout: 12000 })
      .then(() => true)
      .catch(() => false);

    const snap = () => page.evaluate(() => window.__LAMP_DEBUG__.getSnapshot());
    const domRead = () =>
      page.evaluate(() => {
        const get = (sel) => document.querySelector(sel);
        const text = (sel) => (get(sel) ? get(sel).textContent.trim() : null);
        const attrs = (sel) => {
          const el = get(sel);
          if (!el) return null;
          return {
            'aria-pressed': el.getAttribute('aria-pressed'),
            disabled: el.disabled ?? null,
            hidden: el.hidden ?? null,
            classes: el.className,
            dataAction: el.dataset.action || null,
          };
        };
        return {
          app: {
            ready: get('#app')?.dataset.ready,
            input: get('#app')?.dataset.input,
            colorTemp: get('#app')?.dataset.colorTemp,
            foldPhase: get('#app')?.dataset.foldPhase,
            dragging: get('#app')?.dataset.dragging,
          },
          readouts: {
            lower: text('#readout-lower'),
            upper: text('#readout-upper'),
            included: text('#readout-included'),
            tilt: text('#readout-tilt'),
            height: text('#readout-height'),
            spotX: text('#readout-spot-x'),
            spotZ: text('#readout-spot-z'),
            area: text('#readout-area'),
            axes: text('#readout-axes'),
            limitLower: text('#limit-lower'),
            limitUpper: text('#limit-upper'),
            sliderRange: text('#slider-range'),
            status: text('#status-text'),
            hudInput: text('#hud-input-name'),
            hudTemp: text('#hud-temp'),
            foldButton: text('#fold-toggle'),
            badgeFold: text('#badge-fold'),
            coverageBadge: text('#coverage-badge'),
            notice: text('#coverage-notice'),
            clampNote: text('#clamp-note'),
            hintChip: text('#hint-chip'),
            spotLabelCoord: text('#spot-label-coord'),
            spotLabelArea: text('#spot-label-area'),
            tiltOutput: text('#tilt-output'),
          },
          visibility: {
            noticeHidden: get('#coverage-notice')?.hidden ?? null,
            clampNoteHidden: get('#clamp-note')?.hidden ?? null,
            spotLabelHidden: get('#spot-label')?.hidden ?? null,
            toastVisible: get('#toast') ? !get('#toast').hidden : false,
            toastText: get('#toast')?.textContent?.trim() || '',
            fatalHidden: get('#fatal')?.hidden ?? null,
          },
          controls: {
            warm: attrs('[data-testid="temp-warm"]'),
            cool: attrs('[data-testid="temp-cool"]'),
            fold: attrs('[data-testid="fold-toggle"]'),
            reset: attrs('[data-testid="reset"]'),
            presetDefault: attrs('[data-testid="preset-default"]'),
            presetBoundary: attrs('[data-testid="preset-boundary"]'),
            slider: {
              ...attrs('#head-tilt-slider'),
              value: get('#head-tilt-slider')?.value,
              min: get('#head-tilt-slider')?.min,
              max: get('#head-tilt-slider')?.max,
            },
          },
        };
      });

    const dragHeadTo = async (pageObj, worldTarget, steps = 16) => {
      const head = await pageObj.evaluate(() => window.__LAMP_DEBUG__.getHeadClientPoint());
      const target = await pageObj.evaluate(
        ({ x, y }) => window.__LAMP_DEBUG__.projectMainToClient(x, y, 0),
        worldTarget,
      );
      await pageObj.mouse.move(head.x, head.y);
      await pageObj.mouse.down();
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        await pageObj.mouse.move(head.x + (target.x - head.x) * t, head.y + (target.y - head.y) * t);
      }
      await pageObj.mouse.up();
      await sleep(80);
      return { head, target, steps };
    };

    const layoutAudit = async (pageObj) =>
      pageObj.evaluate(() => {
        const rect = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return {
            x: Math.round(r.x),
            y: Math.round(r.y),
            w: Math.round(r.width),
            h: Math.round(r.height),
            right: Math.round(r.right),
            bottom: Math.round(r.bottom),
          };
        };
        const textOverflow = [];
        const textSelectors = [
          '.brandcopy h1', '.brandcopy p', '.seg-btn span', '.seg-btn small', '.switch-label',
          '.status-chip', '.vp-tag', '.vp-sub', '.vp-hint', '.hud-chip', '.main-legend',
          '.card-head h2', '.badge', '.metric label', '.metric strong', '.metric small',
          '.slider-row label', '.slider-row output', '.slider-row .slider-range',
          '.temp-btn b', '.temp-btn small', '.btn', '.coord label', '.coord strong', '.coord small',
          '.notice', '.legend', '.fineprint', '.spot-label b', '.spot-label em', '#toast',
        ];
        for (const sel of textSelectors) {
          for (const el of document.querySelectorAll(sel)) {
            if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') continue;
            if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
              textOverflow.push({
                selector: sel,
                text: (el.textContent || '').trim().slice(0, 40),
                scrollWidth: el.scrollWidth,
                clientWidth: el.clientWidth,
              });
            }
          }
        }
        const keyRects = {
          vpMain: rect('#vp-main'),
          vpSide: rect('#vp-side'),
          vpTop: rect('#vp-top'),
          topbar: rect('.topbar'),
          poseCard: rect('.pose-card'),
          controlCard: rect('.control-card'),
          coverageCard: rect('.coverage-card'),
          foldButton: rect('#fold-toggle'),
          resetButton: rect('#reset-btn'),
          slider: rect('#head-tilt-slider'),
          hintChip: rect('#hint-chip'),
          hudChips: rect('.hud-top-right'),
          spotLabel: rect('#spot-label'),
          toast: rect('#toast'),
          fineprint: rect('.fineprint'),
        };
        return {
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
          scrollWidth: document.documentElement.scrollWidth,
          scrollHeight: document.documentElement.scrollHeight,
          bodyScrollWidth: document.body.scrollWidth,
          bodyScrollHeight: document.body.scrollHeight,
          textOverflow,
          keyRects,
          panelScroll: (() => {
            const el = document.querySelector('.panel-col');
            return el ? { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight } : null;
          })(),
          workspaceScroll: (() => {
            const el = document.querySelector('.workspace');
            return el ? { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight } : null;
          })(),
        };
      });

    /* ================= CASE VIS-01 ================= */
    recorder.beginCase('VIS-01', '首帧渲染、初始状态与双分辨率布局', res.tag, ['REQ-01', 'REQ-13', 'REQ-14', 'REQ-16'], { startInput: 'default_lamp' });
    recorder.assertTrue(
      '页面就绪且 WebGL2 可用',
      readyOk,
      'ready=true 且 webgl2=true',
      { ready: readyOk, webgl2: await page.evaluate(() => window.__LAMP_DEBUG__?.getContextInfo?.().webgl2 ?? false) },
    );
    if (!readyOk) {
      recorder.endCase();
      await context.close();
      continue;
    }
    let s0 = await snap();
    let dom0 = await domRead();
    recorder.assertTrue('WebGL2 上下文', s0.diagnostics.webgl2 === true, true, s0.diagnostics.webgl2);
    recorder.assertTrue('默认输入为 default_lamp', s0.inputId === 'default_lamp' && s0.inputSource === 'fetch', 'default_lamp / fetch', `${s0.inputId} / ${s0.inputSource}`);
    recorder.assertClose('初始下臂角', s0.pose.lowerArmDeg, defaultInput.lamp.joints.lowerArm.initialDeg, 1e-6, { unit: '°' });
    recorder.assertClose('初始上臂角', s0.pose.upperArmDeg, defaultInput.lamp.joints.upperArm.initialDeg, 1e-6, { unit: '°' });
    recorder.assertClose('初始灯头俯仰', s0.pose.headTiltDeg, defaultInput.lamp.joints.headTilt.initialDeg, 1e-6, { unit: '°' });
    recorder.assertClose('初始两节夹角', s0.pose.includedAngleDeg, 54, 1e-6, { unit: '°' });
    recorder.assertTrue('初始色温为暖白', s0.colorTemp === 'warm' && s0.colorTempMeta.kelvin === 2700, 'warm / 2700K', `${s0.colorTemp} / ${s0.colorTempMeta.kelvin}K`);
    recorder.assertTrue('初始折叠相位 open', s0.foldPhase === 'open' && s0.folded === false, 'open / folded=false', `${s0.foldPhase} / ${s0.folded}`);
    recorder.assertTrue('初始覆盖区仅在 X 方向裁切', s0.coverage.active === true && s0.coverage.clipped && s0.coverage.clippedBy.x && !s0.coverage.clippedBy.z, 'active=true, clipped=X', `active=${s0.coverage.active}, clipped=${s0.coverage.clipped}`);
    // 独立几何校验
    const verifyChain = (snapshot, input, label) => {
      const expected = independentGeometry(input, snapshot.pose);
      const errors = {};
      for (const name of ['wrist', 'neckStemEnd', 'headPivot', 'lensApex']) {
        const p = snapshot.kinematics[name];
        errors[name] = p ? Math.hypot(p.x - expected[name].x, p.y - expected[name].y, p.z) : Infinity;
      }
      recorder.assertTrue(`${label} P2→F→P3→A 独立坐标校验`, Object.values(errors).every(e => e < 1e-6),
        '各点误差 < 1e-6 cm', { errors, headPivot: snapshot.kinematics.headPivot, lensApex: snapshot.kinematics.lensApex });
    };
    verifyChain(s0, defaultInput, '初始');
    const geo0 = independentGeometry(defaultInput, s0.pose);
    const spotDiff0 = Math.hypot(s0.coverage.spotCenter.x - geo0.landing.x, s0.coverage.spotCenter.z - geo0.landing.z);
    recorder.assertTrue('俯视光斑中心 ↔ 独立光轴落点（初始）', spotDiff0 < 1, '< 1 scene unit', { diffSceneUnits: round(spotDiff0, 6), spotCenter: s0.coverage.spotCenter, independentLanding: geo0.landing }, { tolerance: '< 1.0 场景单位（1 unit = 1 cm）', reqIds: ['REQ-06'] });
    // DOM 读数一致性
    const domPoseOk =
      Math.abs(parseDegText(dom0.readouts.lower) - s0.pose.lowerArmDeg) <= 0.06 &&
      Math.abs(parseDegText(dom0.readouts.upper) - s0.pose.upperArmDeg) <= 0.06 &&
      Math.abs(parseDegText(dom0.readouts.tilt) - s0.pose.headTiltDeg) <= 0.06 &&
      Math.abs(Number.parseFloat(dom0.readouts.spotX) - s0.coverage.spotCenter.x) <= 0.06 &&
      Math.abs(Number.parseFloat(dom0.readouts.spotZ) - s0.coverage.spotCenter.z) <= 0.06 &&
      Math.abs(Number.parseFloat(dom0.readouts.area) - s0.coverage.areaCm2) <= 0.06;
    recorder.assertTrue('DOM 读数与调试快照一致（首帧）', domPoseOk, '读数误差 ≤ 0.06', {
      dom: { lower: dom0.readouts.lower, upper: dom0.readouts.upper, tilt: dom0.readouts.tilt, spotX: dom0.readouts.spotX, spotZ: dom0.readouts.spotZ, area: dom0.readouts.area },
      state: { pose: s0.pose, spot: s0.coverage.spotCenter, area: round(s0.coverage.areaCm2, 2) },
    }, { tolerance: '±0.06（显示舍入）', reqIds: ['REQ-14'] });
    recorder.assertTrue('顶部入口与控件状态正确', dom0.controls.presetDefault.classes.includes('is-active') && dom0.controls.warm.classes.includes('is-active') && dom0.readouts.foldButton === '折叠收起' && !dom0.visibility.noticeHidden && dom0.readouts.notice.includes('裁切'), '标准选型/暖白/折叠收起/显示裁切提示', {
      presetDefaultActive: dom0.controls.presetDefault.classes.includes('is-active'),
      warmActive: dom0.controls.warm.classes.includes('is-active'),
      foldButton: dom0.readouts.foldButton,
      noticeHidden: dom0.visibility.noticeHidden,
    });
    const layout0 = await layoutAudit(page);
    const cardBottomOk = ['poseCard', 'controlCard', 'coverageCard', 'vpMain', 'vpSide', 'vpTop'].every((k) => {
      const r = layout0.keyRects[k];
      return r && r.x >= 0 && r.y >= 0 && r.right <= layout0.innerWidth + 1 && r.bottom <= layout0.innerHeight + 1 && r.w > 0 && r.h > 0;
    });
    recorder.assertTrue('无页面溢出与关键文本裁切', layout0.scrollWidth <= layout0.innerWidth + 1 && layout0.scrollHeight <= layout0.innerHeight + 1 && layout0.textOverflow.length === 0 && cardBottomOk, {
      scroll: `${res.width}×${res.height}`,
      textOverflow: 0,
      cardsInViewport: true,
    }, {
      scrollWidth: layout0.scrollWidth,
      scrollHeight: layout0.scrollHeight,
      textOverflow: layout0.textOverflow,
      cardBottomOk,
      workspaceScroll: layout0.workspaceScroll,
      panelScroll: layout0.panelScroll,
    }, { reqIds: ['REQ-13'] });
    // 拖拽目标不被提示遮挡
    const headPoint0 = await page.evaluate(() => window.__LAMP_DEBUG__.getHeadClientPoint());
    const overlaps = (p, r) => r && p.x >= r.x && p.x <= r.right && p.y >= r.y && p.y <= r.bottom;
    const headCovered =
      overlaps(headPoint0, layout0.keyRects.hintChip) ||
      overlaps(headPoint0, layout0.keyRects.hudChips) ||
      overlaps(headPoint0, layout0.keyRects.spotLabel);
    recorder.assertTrue('提示与浮标不遮挡灯头拖拽目标', !headCovered, '灯头投影点不在提示/浮标矩形内', { head: { x: round(headPoint0.x, 1), y: round(headPoint0.y, 1) }, covered: headCovered, hintRect: layout0.keyRects.hintChip, hudRect: layout0.keyRects.hudChips, spotLabelRect: layout0.keyRects.spotLabel }, { reqIds: ['REQ-13', 'REQ-16'] });
    recorder.assertTrue('顶部与卡片关键元素在视口内', cardBottomOk && layout0.keyRects.topbar.h >= 50, '全部在视口内', { cardBottomOk, topbar: layout0.keyRects.topbar });
    const projected = await page.evaluate(p => window.__LAMP_DEBUG__.projectMainToClient(p.x, p.y, 0), geo0.headPivot);
    recorder.assertClose('灯头 P3 投影点与独立校验一致', Math.hypot(headPoint0.x - projected.x, headPoint0.y - projected.y), 0, 1.5, { unit: 'px' });
    const shot01 = await shot(page, '01_initial_default');
    recorder.currentCase.screenshots.push(shot01);
    recorder.step({
      action: '保存首帧同机位截图',
      input: { resolution: res.tag, input: 'default_lamp' },
      expected: 'screenshots/01_initial_default',
      actual: shot01,
      pass: true,
      screenshot: shot01,
    });
    // 附加布局证据（不入断言计数）
    recorder.currentCase.layoutAudit = layout0;
    recorder.endCase();

    /* ================= CASE FUNC-02 ================= */
    recorder.beginCase('FUNC-02', '拖拽灯头越过上臂 120° 限位', res.tag, ['REQ-02', 'REQ-03', 'REQ-05', 'REQ-06', 'REQ-14'], { startInput: 'default_lamp' });
    const preDrag = await snap();
    const dragInfo = await dragHeadTo(page, { x: -30, y: 55 }, 18);
    let s1 = await snap();
    verifyChain(s1, defaultInput, '上臂限位');
    let dom1 = await domRead();
    recorder.assertTrue('拖拽起点为灯头投影点且目标在视口内', dragInfo.target.inside === true && dragInfo.target.x > 0 && dragInfo.target.y > 0 && dragInfo.target.x < res.width && dragInfo.target.y < res.height, 'inside=true', { head: { x: round(dragInfo.head.x, 1), y: round(dragInfo.head.y, 1) }, target: { x: round(dragInfo.target.x, 1), y: round(dragInfo.target.y, 1), inside: dragInfo.target.inside } }, { input: { worldTarget: { x: -30, y: 55 }, steps: dragInfo.steps } });
    recorder.assertTrue('拖拽事件驱动状态更新', s1.runtime.dragUpdateCount - preDrag.runtime.dragUpdateCount >= dragInfo.steps, `≥ ${dragInfo.steps} 次`, s1.runtime.dragUpdateCount - preDrag.runtime.dragUpdateCount);
    recorder.assertClose('上臂拖过 120° 限位后角度停在 120°', s1.pose.upperArmDeg, 120, 0.05, { input: { worldTarget: { x: -30, y: 55 } }, unit: '°', reqIds: ['REQ-03'] });
    recorder.assertTrue('上臂限位标记被触发', s1.kinematics.clamped.upperArm === true, true, s1.kinematics.clamped, { reqIds: ['REQ-03'] });
    recorder.assertTrue('下臂角仍在机械限位内', s1.pose.lowerArmDeg >= defaultInput.lamp.joints.lowerArm.minDeg - 1e-6 && s1.pose.lowerArmDeg <= defaultInput.lamp.joints.lowerArm.maxDeg + 1e-6, `[${defaultInput.lamp.joints.lowerArm.minDeg}, ${defaultInput.lamp.joints.lowerArm.maxDeg}]`, s1.pose.lowerArmDeg);
    const expectedIncluded1 = Math.abs(normDeg(s1.pose.upperArmDeg - s1.pose.lowerArmDeg));
    recorder.assertClose('两节夹角读数与状态一致', s1.pose.includedAngleDeg, expectedIncluded1, 0.01, { unit: '°' });
    recorder.assertTrue('上臂读数 DOM 与限位反馈可见', Math.abs(parseDegText(dom1.readouts.upper) - 120) <= 0.06 && dom1.visibility.clampNoteHidden === false && dom1.readouts.clampNote.includes('上臂') && dom1.readouts.foldButton === '折叠收起', '上臂读数≈120.0° 且限位提示可见', { upperText: dom1.readouts.upper, clampNote: dom1.readouts.clampNote, clampNoteHidden: dom1.visibility.clampNoteHidden }, { reqIds: ['REQ-03', 'REQ-14'] });
    const sideAudit1 = s1.overlayAudit.side;
    recorder.assertClose('侧视图角读数与状态一致（上臂）', sideAudit1.angles.upperArmDeg, s1.pose.upperArmDeg, 1e-6, { reqIds: ['REQ-05'] });
    recorder.assertClose('侧视图角读数与状态一致（下臂）', sideAudit1.angles.lowerArmDeg, s1.pose.lowerArmDeg, 1e-6, { reqIds: ['REQ-05'] });
    recorder.assertClose('侧视图夹角读数与状态一致', sideAudit1.angles.includedAngleDeg, s1.pose.includedAngleDeg, 1e-6, { reqIds: ['REQ-05'] });
    recorder.assertTrue('侧视图限位徽标显示', sideAudit1.clamped.upperArm === true && sideAudit1.labels.clamp && sideAudit1.labels.clamp.text.includes('上臂'), '侧视限位徽标含上臂', sideAudit1.labels.clamp?.text || null);
    const geo1 = independentGeometry(defaultInput, s1.pose);
    const spotDiff1 = Math.hypot(s1.coverage.spotCenter.x - geo1.landing.x, s1.coverage.spotCenter.z - geo1.landing.z);
    recorder.assertTrue('限位姿态下光斑中心 ↔ 独立光轴落点', spotDiff1 < 1, '< 1 scene unit', { diffSceneUnits: round(spotDiff1, 6), spotCenter: s1.coverage.spotCenter }, { tolerance: '< 1.0 场景单位', reqIds: ['REQ-06'] });
    const topAudit1 = s1.overlayAudit.top;
    const topExpectedPx = {
      x: s1.views.top.width / 2 + topAudit1.mapping.centerX * topAudit1.mapping.scale + s1.coverage.spotCenter.x * topAudit1.mapping.scale,
      y: s1.views.top.height / 2 + topAudit1.mapping.centerZ * topAudit1.mapping.scale + s1.coverage.spotCenter.z * topAudit1.mapping.scale,
    };
    void topExpectedPx;
    const expectedTopPx2 = {
      x: s1.overlayAudit.top.canvas.width / 2 + s1.coverage.spotCenter.x * s1.overlayAudit.top.mapping.scale,
      y: s1.overlayAudit.top.canvas.height / 2 + s1.coverage.spotCenter.z * s1.overlayAudit.top.mapping.scale,
    };
    recorder.assertTrue('俯视图中心标记与映射一致', Math.hypot(topAudit1.spotPixel.x - expectedTopPx2.x, topAudit1.spotPixel.y - expectedTopPx2.y) < 0.6, '< 0.6 px', { spotPixel: topAudit1.spotPixel, expectedPixel: expectedTopPx2 }, { tolerance: '±0.6 px', reqIds: ['REQ-06', 'REQ-14'] });
    const shot02 = await shot(page, '02_upper_limit_120');
    recorder.currentCase.screenshots.push(shot02);
    recorder.step({ action: '保存上臂 120° 限位状态截图', input: { resolution: res.tag, input: 'default_lamp', worldTarget: { x: -30, y: 55 } }, expected: 'screenshots/02_upper_limit_120', actual: shot02, pass: true, screenshot: shot02 });
    recorder.endCase();

    /* ================= CASE FUNC-03 ================= */
    recorder.beginCase('FUNC-03', '重置后可达拖拽与命中测试', res.tag, ['REQ-02', 'REQ-11', 'REQ-14'], { startInput: 'default_lamp' });
    await page.click('[data-testid="reset"]');
    await sleep(90);
    let s2 = await snap();
    recorder.assertTrue('重置恢复默认初态', s2.foldPhase === 'open' && Math.abs(s2.pose.lowerArmDeg - 72) < 1e-9 && Math.abs(s2.pose.upperArmDeg - 18) < 1e-9 && s2.colorTemp === 'warm' && s2.kinematics.clamped.upperArm === false, '初始姿态 + 暖白 + 无夹紧', { pose: s2.pose, colorTemp: s2.colorTemp, clamp: s2.kinematics.clamped });
    await dragHeadTo(page, { x: 28, y: 30 }, 14);
    let s3 = await snap();
    let dom3 = await domRead();
    recorder.assertTrue('移回桌内后覆盖区完整', !s3.coverage.clipped && s3.coverage.active, '完整覆盖', s3.coverage.clipped);
    const geo3 = independentGeometry(defaultInput, s3.pose);
    const headPivotErr = Math.hypot(geo3.headPivot.x - 28, geo3.headPivot.y - 30);
    recorder.assertTrue('可达目标拖拽后灯头到达目标点', headPivotErr < 0.6 && s3.kinematics.lastSolve.reachable === true, `灯头枢轴距目标 < 0.6 cm`, { headPivot: geo3.headPivot, target: { x: 28, y: 30 }, errorCm: round(headPivotErr, 4), residual: s3.kinematics.lastSolve.residual }, { tolerance: '< 0.6 cm（求解残差 < 0.05）' });
    recorder.assertTrue('拖拽后姿态变化且未触发限位', Math.abs(s3.pose.lowerArmDeg - 72) > 1 && Math.abs(s3.pose.upperArmDeg - 18) > 1 && s3.kinematics.clamped.lowerArm === false && s3.kinematics.clamped.upperArm === false, '双关节联动且无夹紧', { pose: s3.pose, clamp: s3.kinematics.clamped });
    recorder.assertTrue('拖拽后 DOM 读数同步', Math.abs(parseDegText(dom3.readouts.lower) - s3.pose.lowerArmDeg) <= 0.06 && Math.abs(parseDegText(dom3.readouts.upper) - s3.pose.upperArmDeg) <= 0.06, 'DOM 与状态一致', { domLower: dom3.readouts.lower, domUpper: dom3.readouts.upper, statePose: s3.pose });
    // 非灯头区域拖拽不应改变姿态（命中测试）
    const poseBeforeMiss = JSON.stringify(s3.pose);
    const missStart = await page.evaluate(() => window.__LAMP_DEBUG__.projectMainToClient(-25, 0.2, 22));
    const missEnd = await page.evaluate(() => window.__LAMP_DEBUG__.projectMainToClient(-10, 0.2, 22));
    await page.mouse.move(missStart.x, missStart.y);
    await page.mouse.down();
    for (let i = 1; i <= 6; i += 1) {
      await page.mouse.move(missStart.x + ((missEnd.x - missStart.x) * i) / 6, missStart.y + ((missEnd.y - missStart.y) * i) / 6);
    }
    await page.mouse.up();
    await sleep(70);
    const s3b = await snap();
    recorder.assertTrue('非灯头区域拖拽不改变姿态（命中测试）', JSON.stringify(s3b.pose) === poseBeforeMiss, 'pose 不变', { before: JSON.parse(poseBeforeMiss), after: s3b.pose }, { reqIds: ['REQ-02'] });
    const shot03 = await shot(page, '03_mid_pose_warm');
    recorder.currentCase.screenshots.push(shot03);
    recorder.step({ action: '保存可达中位姿态（暖白）截图', input: { resolution: res.tag, worldTarget: { x: 28, y: 30 } }, expected: 'screenshots/03_mid_pose_warm', actual: shot03, pass: true, screenshot: shot03 });
    recorder.endCase();

    /* ================= CASE FUNC-04 ================= */
    recorder.beginCase('FUNC-04', '切换色温严格保留双关节姿态（键盘 + 指针）', res.tag, ['REQ-07', 'REQ-14', 'REQ-16'], { startInput: 'default_lamp' });
    const beforeTemp = await snap();
    await page.click('[data-testid="temp-cool"]');
    await sleep(100);
    const afterCool = await snap();
    const domCool = await domRead();
    const poseUnchangedCool = ['lowerArmDeg', 'upperArmDeg', 'headTiltDeg'].every((k) => Math.abs(afterCool.pose[k] - beforeTemp.pose[k]) < 1e-9);
    recorder.assertTrue('切换冷白后两关节角与俯仰完全不变', poseUnchangedCool, '三角度差 < 1e-9°', { before: beforeTemp.pose, after: afterCool.pose }, { tolerance: '< 1e-9°', reqIds: ['REQ-07'] });
    recorder.assertTrue('色温状态与光色更新', afterCool.colorTemp === 'cool' && afterCool.colorTempMeta.kelvin === 5600 && afterCool.beam.colorHex === defaultInput.colorTemperatures.cool.colorHex, 'cool / 5600K / #9CC8FF', { colorTemp: afterCool.colorTemp, kelvin: afterCool.colorTempMeta.kelvin, colorHex: afterCool.beam.colorHex });
    const coolCoverageDiff = Math.hypot(afterCool.coverage.spotCenter.x - beforeTemp.coverage.spotCenter.x, afterCool.coverage.spotCenter.z - beforeTemp.coverage.spotCenter.z);
    recorder.assertTrue('切换冷白后覆盖区几何不变', coolCoverageDiff < 1e-9 && Math.abs(afterCool.coverage.areaCm2 - beforeTemp.coverage.areaCm2) < 1e-6, 'spot diff < 1e-9, area diff < 1e-6', { spotDiff: coolCoverageDiff, areaBefore: beforeTemp.coverage.areaCm2, areaAfter: afterCool.coverage.areaCm2 }, { tolerance: '< 1e-9 场景单位' });
    recorder.assertTrue('冷白按钮与 HUD 同步', domCool.controls.cool.classes.includes('is-active') && domCool.controls.warm.classes.includes('is-active') === false && domCool.readouts.hudTemp.includes('5600'), '冷白 active，HUD 显示 5600K', { coolClass: domCool.controls.cool.classes, warmClass: domCool.controls.warm.classes, hudTemp: domCool.readouts.hudTemp });
    const shot04 = await shot(page, '04_cool_same_pose');
    recorder.currentCase.screenshots.push(shot04);
    recorder.step({ action: '保存同姿态冷白截图（与 03 同机位对比）', input: { resolution: res.tag, samePose: true }, expected: 'screenshots/04_cool_same_pose', actual: shot04, pass: true, screenshot: shot04 });
    // 键盘操作按钮
    await page.focus('[data-testid="temp-warm"]');
    await page.keyboard.press('Enter');
    await sleep(90);
    const afterWarmKey = await snap();
    recorder.assertTrue('键盘 Enter 切换回暖白且姿态不变', afterWarmKey.colorTemp === 'warm' && ['lowerArmDeg', 'upperArmDeg', 'headTiltDeg'].every((k) => Math.abs(afterWarmKey.pose[k] - beforeTemp.pose[k]) < 1e-9), 'warm + pose 不变', { colorTemp: afterWarmKey.colorTemp, pose: afterWarmKey.pose }, { reqIds: ['REQ-16', 'REQ-07'] });
    await page.focus('[data-testid="temp-cool"]');
    await page.keyboard.press('Enter');
    await sleep(90);
    const afterCoolKey = await snap();
    recorder.assertTrue('键盘 Enter 切回冷白且姿态不变', afterCoolKey.colorTemp === 'cool' && ['lowerArmDeg', 'upperArmDeg', 'headTiltDeg'].every((k) => Math.abs(afterCoolKey.pose[k] - beforeTemp.pose[k]) < 1e-9), 'cool + pose 不变', { colorTemp: afterCoolKey.colorTemp, pose: afterCoolKey.pose });
    recorder.endCase();

    /* ================= CASE QUANT-05 ================= */
    recorder.beginCase('QUANT-05', '俯仰调节、覆盖区变化与俯视光轴落点定量校验', res.tag, ['REQ-06', 'REQ-10', 'REQ-14'], { startInput: 'default_lamp' });
    const beforeTilt = await snap();
    const minTilt = defaultInput.lamp.joints.headTilt.minDeg;
    await page.evaluate((val) => {
      const el = document.getElementById('head-tilt-slider');
      el.value = String(val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, minTilt);
    await sleep(110);
    const atMinTilt = await snap();
    const domTilt = await domRead();
    recorder.assertClose('滑杆调节灯头俯仰到下限', atMinTilt.pose.headTiltDeg, minTilt, 1e-6, { input: { sliderValue: minTilt }, unit: '°', reqIds: ['REQ-10'] });
    recorder.assertTrue('俯仰调节不改变双关节角', Math.abs(atMinTilt.pose.lowerArmDeg - beforeTilt.pose.lowerArmDeg) < 1e-9 && Math.abs(atMinTilt.pose.upperArmDeg - beforeTilt.pose.upperArmDeg) < 1e-9, 'θ₁/θ₂ 不变', { before: beforeTilt.pose, after: atMinTilt.pose });
    recorder.assertTrue('俯仰达到下限时给出限位标记', atMinTilt.kinematics.clamped.headTilt === true && domTilt.visibility.clampNoteHidden === false && domTilt.readouts.clampNote.includes('灯头俯仰'), 'clamp.headTilt=true 且提示可见', { clamp: atMinTilt.kinematics.clamped, note: domTilt.readouts.clampNote });
    recorder.assertTrue('俯仰改变覆盖区位置与形状', Math.hypot(atMinTilt.coverage.spotCenter.x - beforeTilt.coverage.spotCenter.x, atMinTilt.coverage.spotCenter.z - beforeTilt.coverage.spotCenter.z) > 1, '光斑中心移动 > 1 cm', { beforeSpot: beforeTilt.coverage.spotCenter, afterSpot: atMinTilt.coverage.spotCenter, beforeArea: beforeTilt.coverage.areaCm2, afterArea: atMinTilt.coverage.areaCm2 });
    const geoMin = independentGeometry(defaultInput, atMinTilt.pose);
    const diffMin = Math.hypot(atMinTilt.coverage.spotCenter.x - geoMin.landing.x, atMinTilt.coverage.spotCenter.z - geoMin.landing.z);
    recorder.assertTrue('俯视光斑中心 ↔ 独立光轴落点（俯仰下限）', diffMin < 1, '< 1 scene unit', { diffSceneUnits: round(diffMin, 6), spotCenter: atMinTilt.coverage.spotCenter, independentLanding: geoMin.landing, independentApex: geoMin.apex }, { tolerance: '< 1.0 场景单位（1 unit = 1 cm）', reqIds: ['REQ-06'] });
    recorder.assertTrue('DOM 光斑坐标与快照一致（俯仰下限）', Math.abs(Number.parseFloat(domTilt.readouts.spotX) - atMinTilt.coverage.spotCenter.x) <= 0.06 && Math.abs(Number.parseFloat(domTilt.readouts.spotZ) - atMinTilt.coverage.spotCenter.z) <= 0.06 && Math.abs(parseDegText(domTilt.readouts.tilt) - minTilt) <= 0.06, 'DOM 坐标误差 ≤ 0.06', { dom: { spotX: domTilt.readouts.spotX, spotZ: domTilt.readouts.spotZ, tilt: domTilt.readouts.tilt }, state: { spotCenter: atMinTilt.coverage.spotCenter, tilt: atMinTilt.pose.headTiltDeg } }, { reqIds: ['REQ-14'] });
    const topAuditMin = atMinTilt.overlayAudit.top;
    const textMatch = topAuditMin.spotCenterText.match(/\(([-\d.]+),\s*([-\d.]+)\)/);
    const textOk = textMatch && Math.abs(Number.parseFloat(textMatch[1]) - atMinTilt.coverage.spotCenter.x) <= 0.06 && Math.abs(Number.parseFloat(textMatch[2]) - atMinTilt.coverage.spotCenter.z) <= 0.06;
    recorder.assertTrue('俯视图中心坐标文本与状态一致', textOk && Math.hypot(topAuditMin.spotCenter.x - atMinTilt.coverage.spotCenter.x, topAuditMin.spotCenter.z - atMinTilt.coverage.spotCenter.z) < 1e-6, '文本坐标与快照一致（±0.06）', { text: topAuditMin.spotCenterText, parsed: textMatch ? [textMatch[1], textMatch[2]] : null, state: atMinTilt.coverage.spotCenter }, { reqIds: ['REQ-06', 'REQ-14'] });
    const labelHidden = domTilt.visibility.spotLabelHidden === false;
    recorder.assertTrue('主视口光斑浮标可见且标注裁切状态一致', labelHidden && (atMinTilt.coverage.clipped === true ? domTilt.readouts.spotLabelArea.includes('已裁切') : !domTilt.readouts.spotLabelArea.includes('已裁切')), '浮标可见，裁切文案与状态一致', { hidden: domTilt.visibility.spotLabelHidden, areaText: domTilt.readouts.spotLabelArea, clipped: atMinTilt.coverage.clipped }, { reqIds: ['REQ-04', 'REQ-14'] });
    // 俯仰上限同样受约束
    const maxTilt = defaultInput.lamp.joints.headTilt.maxDeg;
    await page.evaluate((val) => {
      const el = document.getElementById('head-tilt-slider');
      el.value = String(val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, maxTilt + 30);
    await sleep(100);
    const atMaxTilt = await snap();
    recorder.assertClose('俯仰请求越界时钳制在上限', atMaxTilt.pose.headTiltDeg, maxTilt, 1e-6, { input: { requested: maxTilt + 30 }, unit: '°', reqIds: ['REQ-10'] });
    const shot05 = await shot(page, '05_tilt_limit');
    recorder.currentCase.screenshots.push(shot05);
    recorder.step({ action: '保存俯仰限位与覆盖区移动截图', input: { resolution: res.tag, tilt: atMaxTilt.pose.headTiltDeg }, expected: 'screenshots/05_tilt_limit', actual: shot05, pass: true, screenshot: shot05 });
    recorder.endCase();

    /* ================= CASE FUNC-06 ================= */
    recorder.beginCase('FUNC-06', '折叠收起、折叠后约束与展开恢复', res.tag, ['REQ-07', 'REQ-08', 'REQ-09', 'REQ-14'], { startInput: 'default_lamp' });
    await page.click('[data-testid="reset"]');
    await sleep(90);
    await dragHeadTo(page, { x: 28, y: 30 }, 14);
    await page.click('[data-testid="temp-warm"]');
    await sleep(80);
    const preFold = await snap();
    await page.click('[data-testid="fold-toggle"]');
    await sleep(50);
    const folding = await snap();
    const domFolding = await domRead();
    recorder.assertTrue('点击折叠后进入 folding 过渡态', folding.foldPhase === 'folding' && folding.runtime.animationActive === true && domFolding.controls.fold.disabled === true && domFolding.readouts.foldButton.includes('折叠中'), 'folding / 动画活跃 / 按钮禁用', { phase: folding.foldPhase, animationActive: folding.runtime.animationActive, button: domFolding.readouts.foldButton, disabled: domFolding.controls.fold.disabled }, { reqIds: ['REQ-08'] });
    await page.waitForFunction(() => {
      const s = window.__LAMP_DEBUG__.getSnapshot();
      return s.foldPhase === 'folded' && !s.runtime.animationActive;
    }, { timeout: 4000 });
    await sleep(60);
    const folded = await snap();
    verifyChain(folded, defaultInput, '折叠');
    const domFolded = await domRead();
    const foldTargetOk = ['lowerArmDeg', 'upperArmDeg', 'headTiltDeg'].every((k) => Math.abs(normDeg(folded.pose[k] - defaultInput.lamp.foldPose[k])) < 0.1);
    recorder.assertTrue('折叠动画到达输入预设折叠姿态', foldTargetOk, defaultInput.lamp.foldPose, folded.pose, { tolerance: '±0.1°' });
    recorder.assertTrue('折叠态照明熄灭且覆盖标注隐藏', folded.folded === true && folded.beam.intensity === 0 && folded.beam.on === false && folded.coverage.active === false, 'folded=true, intensity=0, coverage.active=false', { folded: folded.folded, beam: folded.beam, coverageActive: folded.coverage.active });
    recorder.assertTrue('折叠态 DOM 与按钮反馈正确', domFolded.readouts.foldButton === '展开台灯' && domFolded.controls.fold.disabled === false && domFolded.controls.slider.disabled === true && domFolded.visibility.spotLabelHidden === true && domFolded.readouts.spotX === '—', '按钮=展开台灯，滑杆禁用，读数占位 —', { foldButton: domFolded.readouts.foldButton, sliderDisabled: domFolded.controls.slider.disabled, spotLabelHidden: domFolded.visibility.spotLabelHidden, spotX: domFolded.readouts.spotX }, { reqIds: ['REQ-08', 'REQ-09', 'REQ-14'] });
    recorder.assertTrue('折叠态俯视图给出无覆盖提示', folded.overlayAudit.top.active === false && (folded.overlayAudit.top.inactiveText || '').includes('已折叠'), '俯视提示含「已折叠」', folded.overlayAudit.top.inactiveText || null, { reqIds: ['REQ-08', 'REQ-14'] });
    const shot06 = await shot(page, '06_folded');
    recorder.currentCase.screenshots.push(shot06);
    recorder.step({ action: '保存折叠收起状态截图', input: { resolution: res.tag }, expected: 'screenshots/06_folded', actual: shot06, pass: true, screenshot: shot06 });
    // 折叠态拖拽应被忽略
    const foldedPoseJson = JSON.stringify(folded.pose);
    await dragHeadTo(page, { x: 28, y: 30 }, 8);
    await sleep(70);
    const afterFoldedDrag = await snap();
    recorder.assertTrue('折叠态拖拽不改变姿态', JSON.stringify(afterFoldedDrag.pose) === foldedPoseJson && afterFoldedDrag.foldPhase === 'folded', 'pose 与 foldPhase 不变', { pose: afterFoldedDrag.pose, foldPhase: afterFoldedDrag.foldPhase }, { reqIds: ['REQ-09'] });
    // 折叠态切换色温保留折叠姿态
    await page.click('[data-testid="temp-cool"]');
    await sleep(90);
    const foldedCool = await snap();
    recorder.assertTrue('折叠态切换色温保留折叠姿态与折叠相位', foldedCool.colorTemp === 'cool' && foldedCool.foldPhase === 'folded' && JSON.stringify(foldedCool.pose) === foldedPoseJson, 'cool + folded，pose 不变', { colorTemp: foldedCool.colorTemp, foldPhase: foldedCool.foldPhase, pose: foldedCool.pose }, { reqIds: ['REQ-09', 'REQ-07'] });
    // 展开
    await page.click('[data-testid="fold-toggle"]');
    await sleep(50);
    const unfolding = await snap();
    recorder.assertTrue('点击展开进入 unfolding 过渡态', unfolding.foldPhase === 'unfolding' && unfolding.runtime.animationActive === true, 'unfolding / 动画活跃', { phase: unfolding.foldPhase, animationActive: unfolding.runtime.animationActive });
    await page.waitForFunction(() => {
      const s = window.__LAMP_DEBUG__.getSnapshot();
      return s.foldPhase === 'open' && !s.runtime.animationActive;
    }, { timeout: 4000 });
    await sleep(70);
    const restored = await snap();
    const domRestored = await domRead();
    const restoreDiff = Math.max(...['lowerArmDeg', 'upperArmDeg', 'headTiltDeg'].map((k) => Math.abs(normDeg(restored.pose[k] - preFold.pose[k]))));
    recorder.assertTrue('展开后精确恢复折叠前双关节姿态与俯仰', restoreDiff < 0.02, `最大角差 ≤ 0.02°`, { maxDiffDeg: round(restoreDiff, 6), before: preFold.pose, after: restored.pose }, { tolerance: '±0.02°', reqIds: ['REQ-09'] });
    recorder.assertTrue('展开后恢复照明、覆盖区与色温保留', restored.beam.on === true && restored.beam.intensity === 1 && restored.coverage.active === true && restored.colorTemp === 'cool' && Math.hypot(restored.coverage.spotCenter.x - preFold.coverage.spotCenter.x, restored.coverage.spotCenter.z - preFold.coverage.spotCenter.z) < 1e-6, '照明恢复，覆盖区与折叠前一致，色温保留冷白', { beam: restored.beam, coverageActive: restored.coverage.active, colorTemp: restored.colorTemp, spotBefore: preFold.coverage.spotCenter, spotAfter: restored.coverage.spotCenter }, { reqIds: ['REQ-09', 'REQ-07'] });
    recorder.assertTrue('展开后控件与读数恢复', domRestored.readouts.foldButton === '折叠收起' && domRestored.controls.fold.disabled === false && domRestored.controls.slider.disabled === false && domRestored.visibility.spotLabelHidden === false && Math.abs(parseDegText(domRestored.readouts.upper) - restored.pose.upperArmDeg) <= 0.06, '按钮/滑杆/浮标/读数恢复', { foldButton: domRestored.readouts.foldButton, sliderDisabled: domRestored.controls.slider.disabled, spotLabelHidden: domRestored.visibility.spotLabelHidden, upper: domRestored.readouts.upper }, { reqIds: ['REQ-09', 'REQ-14'] });
    const shot07 = await shot(page, '07_restored_pose_cool');
    recorder.currentCase.screenshots.push(shot07);
    recorder.step({ action: '保存展开恢复后截图', input: { resolution: res.tag }, expected: 'screenshots/07_restored_pose_cool', actual: shot07, pass: true, screenshot: shot07 });
    recorder.endCase();

    /* ================= CASE FUNC-07 ================= */
    recorder.beginCase('FUNC-07', '重置清理动画/事件与幂等性', res.tag, ['REQ-11', 'REQ-14'], { startInput: 'default_lamp' });
    await page.click('[data-testid="reset"]');
    await sleep(90);
    const baseline = await snap();
    const baselineListeners = baseline.runtime.listenerCounts;
    // 制造复杂中间态：拖拽 + 冷白 + 折叠动画中途重置
    await dragHeadTo(page, { x: 28, y: 30 }, 10);
    await page.click('[data-testid="temp-cool"]');
    await sleep(70);
    await page.click('[data-testid="fold-toggle"]');
    await sleep(140);
    const midFold = await snap();
    recorder.assertTrue('构造折叠动画中间态', midFold.foldPhase === 'folding' && midFold.runtime.animationActive === true, 'folding + animationActive', { phase: midFold.foldPhase, animationActive: midFold.runtime.animationActive });
    await page.click('[data-testid="reset"]');
    await sleep(130);
    const afterReset = await snap();
    const domReset = await domRead();
    recorder.assertTrue('动画中途重置立即取消动画/Raf 与指针', afterReset.runtime.animationActive === false && afterReset.runtime.rafActive === false && afterReset.runtime.activePointers === 0 && afterReset.runtime.dragging === false && afterReset.runtime.pendingTimers === 0, 'animation=false, raf=false, pointers=0, timers=0', afterReset.runtime, { reqIds: ['REQ-11'] });
    const resetCanon = canonicalState(afterReset);
    const initCanon = canonicalState(baseline);
    recorder.assertTrue('重置恢复当前预设初始状态（姿态/色温/折叠态）', JSON.stringify(resetCanon) === JSON.stringify(initCanon), initCanon, resetCanon, { reqIds: ['REQ-11'] });
    recorder.assertTrue('重置后 DOM 与按钮回到初始', domReset.readouts.foldButton === '折叠收起' && domReset.controls.fold.disabled === false && domReset.controls.warm.classes.includes('is-active') && domReset.visibility.clampNoteHidden === true && domReset.visibility.noticeHidden === false, '折叠收起/暖白/仅裁切提示', { foldButton: domReset.readouts.foldButton, warmActive: domReset.controls.warm.classes.includes('is-active'), clampHidden: domReset.visibility.clampNoteHidden, noticeHidden: domReset.visibility.noticeHidden });
    recorder.assertTrue('监听器未随重置/交互叠加', JSON.stringify(afterReset.runtime.listenerCounts) === JSON.stringify(baselineListeners), baselineListeners, afterReset.runtime.listenerCounts, { reqIds: ['REQ-11'] });
    // 连续两次重置且拖拽结果幂等（一次输入只生效一次）
    await page.click('[data-testid="reset"]');
    await sleep(70);
    const resetTwice = await snap();
    recorder.assertTrue('重复重置保持相同初态', JSON.stringify(canonicalState(resetTwice)) === JSON.stringify(initCanon) && JSON.stringify(resetTwice.runtime.listenerCounts) === JSON.stringify(baselineListeners), '状态与监听器计数不变', { state: canonicalState(resetTwice), listeners: resetTwice.runtime.listenerCounts });
    const d0 = resetTwice.runtime.dragUpdateCount;
    await dragHeadTo(page, { x: 28, y: 30 }, 10);
    const dragRun1 = await snap();
    const delta1 = dragRun1.runtime.dragUpdateCount - d0;
    await page.click('[data-testid="reset"]');
    await sleep(70);
    const dReset2 = (await snap()).runtime.dragUpdateCount;
    await dragHeadTo(page, { x: 28, y: 30 }, 10);
    const dragRun2 = await snap();
    const delta2 = dragRun2.runtime.dragUpdateCount - dReset2;
    const headPivot1 = independentGeometry(defaultInput, dragRun1.pose).headPivot;
    const headPivot2 = independentGeometry(defaultInput, dragRun2.pose).headPivot;
    recorder.assertTrue('重置后重复拖拽同一输入结果幂等且每次只生效一次', delta1 === delta2 && delta1 >= 10 && delta1 <= 12 && Math.hypot(headPivot1.x - headPivot2.x, headPivot1.y - headPivot2.y) < 1e-6, '两次 delta 相同且 ≈ 步数，最终灯头枢轴一致', { delta1, delta2, headPivot1, headPivot2 }, { tolerance: 'delta1 == delta2 ∈ [10,12]；headPivot 差 < 1e-6', reqIds: ['REQ-11'] });
    const shot08 = await shot(page, '08_after_reset');
    recorder.currentCase.screenshots.push(shot08);
    recorder.step({ action: '保存重置后截图', input: { resolution: res.tag }, expected: 'screenshots/08_after_reset', actual: shot08, pass: true, screenshot: shot08 });
    // 折叠完成后重置也干净
    await page.click('[data-testid="reset"]');
    await sleep(70);
    await page.click('[data-testid="fold-toggle"]');
    await page.waitForFunction(() => window.__LAMP_DEBUG__.getSnapshot().foldPhase === 'folded', { timeout: 4000 });
    await page.click('[data-testid="reset"]');
    await sleep(90);
    const afterFoldedReset = await snap();
    recorder.assertTrue('折叠完成后重置恢复初态', JSON.stringify(canonicalState(afterFoldedReset)) === JSON.stringify(initCanon) && afterFoldedReset.runtime.animationActive === false && afterFoldedReset.runtime.rafActive === false, '初态 + 无动画', { state: canonicalState(afterFoldedReset), runtime: { animationActive: afterFoldedReset.runtime.animationActive, rafActive: afterFoldedReset.runtime.rafActive } });
    recorder.endCase();

    /* ================= CASE FUNC-08 ================= */
    recorder.beginCase('FUNC-08', '输入预设入口：边界测试与返回默认', res.tag, ['REQ-03', 'REQ-06', 'REQ-12', 'REQ-14'], { startInput: 'default_lamp' });
    await page.click('[data-testid="preset-boundary"]');
    await page.waitForFunction(() => {
      const s = window.__LAMP_DEBUG__.getSnapshot();
      return s.inputId === 'boundary_lamp' && s.ready === true && s.runtime.loadingPreset === false;
    }, { timeout: 5000 });
    await sleep(90);
    const boundary = await snap();
    verifyChain(boundary, boundaryInput, '边界初态');
    const domBoundary = await domRead();
    const inputMatch =
      boundary.input.lamp.lowerArmLengthCm === boundaryInput.lamp.lowerArmLengthCm &&
      boundary.input.lamp.upperArmLengthCm === boundaryInput.lamp.upperArmLengthCm &&
      boundary.input.table.widthCm === boundaryInput.table.widthCm &&
      boundary.input.table.depthCm === boundaryInput.table.depthCm &&
      boundary.input.lamp.beam.coneHalfAngleDeg === boundaryInput.lamp.beam.coneHalfAngleDeg &&
      boundary.input.lamp.joints.upperArm.maxDeg === 120 &&
      boundary.input.lamp.foldPose.upperArmDeg === boundaryInput.lamp.foldPose.upperArmDeg;
    recorder.assertTrue('边界预设输入数据与 02_inputs/boundary_lamp.json 一致', inputMatch && boundary.inputSource === 'fetch', '字段逐一匹配 + fetch', { source: boundary.inputSource, table: boundary.input.table, arms: [boundary.input.lamp.lowerArmLengthCm, boundary.input.lamp.upperArmLengthCm], cone: boundary.input.lamp.beam.coneHalfAngleDeg }, { reqIds: ['REQ-12'] });
    recorder.assertTrue('边界预设置默认色温与初始姿态', boundary.colorTemp === 'cool' && Math.abs(boundary.pose.lowerArmDeg - 74) < 1e-9 && Math.abs(boundary.pose.upperArmDeg - 24) < 1e-9 && Math.abs(boundary.pose.headTiltDeg - -80) < 1e-9, 'cool / 74° / 24° / −80°', { colorTemp: boundary.colorTemp, pose: boundary.pose }, { reqIds: ['REQ-12'] });
    recorder.assertTrue('边界预设初始覆盖区即触发桌面裁切提示', boundary.coverage.active === true && boundary.coverage.clipped === true && boundary.coverage.clippedBy.x && boundary.coverage.clippedBy.z && domBoundary.visibility.noticeHidden === false && domBoundary.readouts.notice.includes('裁切'), 'clipped=true (X/Z), 提示可见', { clipped: boundary.coverage.clipped, clippedBy: boundary.coverage.clippedBy, notice: domBoundary.readouts.notice, noticeHidden: domBoundary.visibility.noticeHidden }, { reqIds: ['REQ-12'] });
    const alphaOk = boundary.coverage.polygonPoints.every((p) => p.x <= 40 + 1e-3 && p.x >= -40 - 1e-3 && p.z <= 26 + 1e-3 && p.z >= -26 - 1e-3);
    recorder.assertTrue('裁切后覆盖区多边形全部落在桌面范围内', alphaOk && boundary.coverage.areaCm2 < boundary.coverage.fullEllipseAreaCm2, '多边形在 [−40,40]×[−26,26] 内且面积 < 全椭圆', { area: round(boundary.coverage.areaCm2, 2), fullArea: round(boundary.coverage.fullEllipseAreaCm2, 2), clippedBy: boundary.coverage.clippedBy });
    const geoBoundary = independentGeometry(boundaryInput, boundary.pose);
    const diffBoundary = Math.hypot(boundary.coverage.spotCenter.x - geoBoundary.landing.x, boundary.coverage.spotCenter.z - geoBoundary.landing.z);
    recorder.assertTrue('边界预设俯视光斑中心 ↔ 独立光轴落点', diffBoundary < 1, '< 1 scene unit', { diffSceneUnits: round(diffBoundary, 6), spotCenter: boundary.coverage.spotCenter }, { tolerance: '< 1.0 场景单位', reqIds: ['REQ-06'] });
    const shot09 = await shot(page, '09_boundary_initial');
    recorder.currentCase.screenshots.push(shot09);
    recorder.step({ action: '保存边界预设初始状态截图', input: { resolution: res.tag, input: 'boundary_lamp' }, expected: 'screenshots/09_boundary_initial', actual: shot09, pass: true, screenshot: shot09 });
    // 边界预设拖过上臂限位
    await dragHeadTo(page, { x: -30, y: 55 }, 18);
    const boundaryLimit = await snap();
    verifyChain(boundaryLimit, boundaryInput, '边界限位');
    const domBoundaryLimit = await domRead();
    recorder.assertClose('边界预设上臂拖过 120° 停止在 120°', boundaryLimit.pose.upperArmDeg, 120, 0.05, { unit: '°', reqIds: ['REQ-03', 'REQ-12'] });
    recorder.assertTrue('边界预设限位标记与裁切提示同时成立', boundaryLimit.kinematics.clamped.upperArm === true && boundaryLimit.coverage.clipped === true && domBoundaryLimit.visibility.noticeHidden === false && domBoundaryLimit.visibility.clampNoteHidden === false, 'upper clamped + clipped + 提示可见', { clamp: boundaryLimit.kinematics.clamped, clipped: boundaryLimit.coverage.clipped, notice: domBoundaryLimit.readouts.notice, clampNote: domBoundaryLimit.readouts.clampNote }, { reqIds: ['REQ-03', 'REQ-12'] });
    const shot10 = await shot(page, '10_boundary_limit_clipped');
    recorder.currentCase.screenshots.push(shot10);
    recorder.step({ action: '保存边界预设限位+裁切截图', input: { resolution: res.tag, input: 'boundary_lamp', worldTarget: { x: -30, y: 55 } }, expected: 'screenshots/10_boundary_limit_clipped', actual: shot10, pass: true, screenshot: shot10 });
    // 返回默认预设
    await page.click('[data-testid="preset-default"]');
    await page.waitForFunction(() => {
      const s = window.__LAMP_DEBUG__.getSnapshot();
      return s.inputId === 'default_lamp' && s.runtime.loadingPreset === false;
    }, { timeout: 5000 });
    await sleep(90);
    const backDefault = await snap();
    const domBack = await domRead();
    recorder.assertTrue('切回默认预设恢复 124×72 桌面、暖白与初始裁切', backDefault.input.table.widthCm === 124 && backDefault.input.table.depthCm === 72 && backDefault.colorTemp === 'warm' && backDefault.coverage.clippedBy.x === true && Math.abs(backDefault.pose.lowerArmDeg - 72) < 1e-9 && domBack.visibility.noticeHidden === false && domBack.controls.presetDefault.classes.includes('is-active'), '默认数据/暖白/X 裁切/按钮 active', { table: backDefault.input.table, colorTemp: backDefault.colorTemp, clipped: backDefault.coverage.clipped, pose: backDefault.pose, noticeHidden: domBack.visibility.noticeHidden }, { reqIds: ['REQ-12'] });
    const shot11 = await shot(page, '11_back_to_default');
    recorder.currentCase.screenshots.push(shot11);
    recorder.step({ action: '保存切回默认预设截图', input: { resolution: res.tag }, expected: 'screenshots/11_back_to_default', actual: shot11, pass: true, screenshot: shot11 });
    recorder.endCase();

    /* ================= CASE FUNC-09 ================= */
    recorder.beginCase('FUNC-09', '窗口动态缩放后的画布与指针坐标换算', res.tag, ['REQ-13', 'REQ-14'], { startInput: 'default_lamp' });
    const page2 = await context.newPage();
    attachCollectors(page2, collector, baseUrl, `resize@${res.tag}`);
    await page2.setViewportSize({ width: 1024, height: 640 });
    await page2.goto(`${baseUrl}/`, { waitUntil: 'load' });
    await page2.waitForFunction(() => window.__LAMP_DEBUG__ && window.__LAMP_DEBUG__.ready === true, { timeout: 10000 });
    await page2.setViewportSize({ width: res.width, height: res.height });
    await sleep(280);
    const resizeSnapA = await page2.evaluate(() => window.__LAMP_DEBUG__.getSnapshot());
    const canvasSizeOkA = resizeSnapA.views.main.width > 0 && resizeSnapA.views.main.height > 0 && resizeSnapA.views.main.canvasWidth >= resizeSnapA.views.main.width - 1;
    const dragA = await dragHeadTo(page2, { x: 32, y: 34 }, 12);
    const afterResizeA = await page2.evaluate(() => window.__LAMP_DEBUG__.getSnapshot());
    const headPivotA = independentGeometry(defaultInput, afterResizeA.pose).headPivot;
    const errA = Math.hypot(headPivotA.x - 32, headPivotA.y - 34);
    recorder.assertTrue('放大到目标分辨率后画布与指针换算正确', canvasSizeOkA && errA < 0.6 && afterResizeA.kinematics.lastSolve.reachable === true, '画布尺寸更新且拖拽到达目标点（误差 < 0.6 cm）', { views: resizeSnapA.views.main, dragTargetClient: { x: round(dragA.target.x, 1), y: round(dragA.target.y, 1), inside: dragA.target.inside }, headPivot: headPivotA, errorCm: round(errA, 4) }, { tolerance: '< 0.6 cm', reqIds: ['REQ-13'] });
    // 缩小后再拖拽
    await page2.setViewportSize({ width: 1024, height: 640 });
    await sleep(280);
    await page2.evaluate(() => {
      document.querySelector('[data-testid="reset"]').click();
    });
    await sleep(90);
    const dragB = await dragHeadTo(page2, { x: 30, y: 32 }, 12);
    const afterResizeB = await page2.evaluate(() => window.__LAMP_DEBUG__.getSnapshot());
    const headPivotB = independentGeometry(defaultInput, afterResizeB.pose).headPivot;
    const errB = Math.hypot(headPivotB.x - 30, headPivotB.y - 32);
    recorder.assertTrue('缩小视口后画布与指针换算仍正确', afterResizeB.views.main.width > 0 && afterResizeB.views.main.width <= 1024 && errB < 0.6 && dragB.target.inside === true, '画布尺寸>0 且拖拽到达目标点（误差 < 0.6 cm）', { views: afterResizeB.views.main, dragTargetClient: { x: round(dragB.target.x, 1), y: round(dragB.target.y, 1), inside: dragB.target.inside }, headPivot: headPivotB, errorCm: round(errB, 4) }, { tolerance: '< 0.6 cm', reqIds: ['REQ-13'] });
    await page2.close();
    recorder.endCase();

    /* ================= CASE FUNC-10 ================= */
    recorder.beginCase('FUNC-10', '异常回退（内置副本）与只读调试接口', res.tag, ['REQ-15', 'REQ-17'], { startInput: 'default_lamp' });
    const page3 = await context.newPage();
    attachCollectors(page3, collector, baseUrl, `fallback@${res.tag}`);
    await page3.route('**/data/default_lamp.json', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{ this is not valid json' });
    });
    await page3.goto(`${baseUrl}/`, { waitUntil: 'load' });
    const fbReady = await page3
      .waitForFunction(() => window.__LAMP_DEBUG__ && window.__LAMP_DEBUG__.ready === true, { timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    const fbSnap = fbReady ? await page3.evaluate(() => window.__LAMP_DEBUG__.getSnapshot()) : null;
    const fbDom = fbReady
      ? await page3.evaluate(() => ({
          toastVisible: !document.getElementById('toast').hidden,
          toastText: document.getElementById('toast').textContent.trim(),
          pose: document.getElementById('readout-lower').textContent.trim(),
        }))
      : null;
    recorder.assertTrue('预设 JSON 非法时回退内置副本且页面不白屏', fbReady && fbSnap.inputSource === 'embedded-fallback' && fbSnap.inputId === 'default_lamp' && fbSnap.coverage.active === true && fbSnap.pose.lowerArmDeg === 72, 'ready + embedded-fallback + 正常初态', fbSnap ? { ready: fbSnap.ready, inputSource: fbSnap.inputSource, pose: fbSnap.pose, fallbackReason: fbSnap.diagnostics.lastPresetError } : { ready: fbReady }, { reqIds: ['REQ-17'] });
    recorder.assertTrue('回退时界面给出非阻塞提示', fbDom && fbDom.toastVisible === true && fbDom.toastText.includes('内置副本'), 'toast 可见且含「内置副本」', fbDom, { reqIds: ['REQ-17'] });
    recorder.assertTrue('回退后预热输入数据仍正确', fbSnap && fbSnap.input.table.widthCm === 124 && fbSnap.coverage.clippedBy.x === true && fbDom.pose.startsWith('72'), '桌面 124×72，下臂 72.0°', fbSnap ? { table: fbSnap.input.table, clipped: fbSnap.coverage.clipped } : null, { reqIds: ['REQ-17'] });
    const shot12 = await shot(page3, '12_fallback_embedded');
    recorder.currentCase.screenshots.push(shot12);
    recorder.step({ action: '保存预设回退内置副本提示截图', input: { resolution: res.tag, invalidPreset: 'default_lamp.json' }, expected: 'screenshots/12_fallback_embedded', actual: shot12, pass: true, screenshot: shot12 });
    // 只读调试接口
    const debugProbe = await page.evaluate(() => {
      const d = window.__LAMP_DEBUG__;
      const keys = Object.keys(d);
      const frozen = Object.isFrozen(d);
      const mutating = keys.filter((k) => /^(set|apply|reset|toggle|load|update|write|change)/i.test(k));
      const a = d.getSnapshot();
      const b = d.getSnapshot();
      a.pose.lowerArmDeg = 999;
      const c = d.getSnapshot();
      return {
        keys,
        frozen,
        mutating,
        cloneSafe: c.pose.lowerArmDeg !== 999,
        deterministic: JSON.stringify(b) === JSON.stringify(c),
        readyType: typeof d.ready,
        readyVal: d.ready,
      };
    });
    recorder.assertTrue('调试接口冻结且无状态修改方法', debugProbe.frozen === true && debugProbe.mutating.length === 0 && debugProbe.readyType === 'boolean' && debugProbe.readyVal === true, 'frozen=true, 无 set/apply/reset 等方法', debugProbe, { reqIds: ['REQ-15'] });
    recorder.assertTrue('调试快照为只读副本且连续读取稳定', debugProbe.cloneSafe === true && debugProbe.deterministic === true, '外部修改不影响内部，连续快照一致', { cloneSafe: debugProbe.cloneSafe, deterministic: debugProbe.deterministic }, { reqIds: ['REQ-15', 'REQ-14'] });
    await page3.close();
    recorder.endCase();

    // 结束该分辨率收集日志
    // 页面级外部请求检查在循环后统一汇总
    await context.close();
  }

  // 汇总所有页面的请求与错误
  const allRequests = allCollectors.flatMap((c) => c.requests);
  const allGetRequests = allRequests.filter((r) => r.method);
  const allowedPaths = new Set([
    '/',
    '/index.html',
    '/assets/app.js',
    '/assets/styles.css',
    '/data/default_lamp.json',
    '/data/boundary_lamp.json',
  ]);
  const unexpectedLocal = allGetRequests.filter((r) => {
    if (!r.allowed) return false;
    try {
      const u = new URL(r.url);
      return !allowedPaths.has(u.pathname);
    } catch {
      return true;
    }
  });
  const externalAttempts = allCollectors.flatMap((c) => c.externalBlocked);
  const nonLocalRequests = allGetRequests.filter((r) => !r.allowed);
  const consoleErrors = allCollectors.flatMap((c) => c.console).filter((m) => m.type === 'error');
  const consoleWarnings = allCollectors.flatMap((c) => c.console).filter((m) => m.type === 'warning');
  const pageErrors = allCollectors.flatMap((c) => c.pageErrors);
  const requestFailures = allCollectors.flatMap((c) => c.requestFailures);

  // 全局验收断言
  recorder.beginCase('GLOBAL-11', '离线运行、零外部请求与零控制台异常', 'all', ['REQ-01', 'REQ-17']);
  recorder.assertTrue('无任何非本地网络请求', nonLocalRequests.length === 0 && externalAttempts.length === 0, 0, { nonLocalCount: nonLocalRequests.length, blockedCount: externalAttempts.length, nonLocalRequests }, { reqIds: ['REQ-01'] });
  recorder.assertTrue('所有本地请求均在允许清单内', unexpectedLocal.length === 0, '仅 index/assets/data 静态文件', { requestCount: allGetRequests.length, unexpected: unexpectedLocal }, { reqIds: ['REQ-01'] });
  recorder.assertTrue('无控制台 error / warning', consoleErrors.length === 0 && consoleWarnings.length === 0, '0 error, 0 warning', { errors: consoleErrors, warnings: consoleWarnings }, { reqIds: ['REQ-01'] });
  recorder.assertTrue('无未捕获页面异常', pageErrors.length === 0 && requestFailures.length === 0, '0 pageerror, 0 requestfailed', { pageErrors, requestFailures }, { reqIds: ['REQ-01'] });
  recorder.endCase();

  await browser.close();
  await server.close();

  const total = recorder.assertions.length;
  const failed = recorder.assertions.filter((a) => !a.pass);
  const summary = {
    total,
    passed: total - failed.length,
    failed: failed.length,
    allPassed: failed.length === 0,
    cases: recorder.cases.length,
    screenshots: screenshotFiles.size,
    resolutions: resolutions.map((r) => r.tag),
    firstDivergence: recorder.firstDivergence,
  };

  const meta = {
    generatedAt: new Date().toISOString(),
    node: process.version,
    chrome: browserVersion,
    chromePath: args.chrome,
    three: '0.187.0',
    dist: path.basename(args.dist),
    staticServer: server.mode,
    staticServerUrl: baseUrl,
    offlineIsolation: {
      browserLaunchFlag: '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      routeGuard: '仅允许 http://127.0.0.1:<port>/ 静态资源，其余请求 abort 并记录',
      externalAttempts: externalAttempts,
    },
    resolutions: resolutions.map((r) => ({ width: r.width, height: r.height })),
  };

  const log = {
    meta,
    summary,
    cases: recorder.cases,
    assertions: recorder.assertions,
    screenshots: Array.from(screenshotFiles).sort(),
  };

  await fsp.writeFile(path.join(args.logDir, 'assertion_log.json'), `${JSON.stringify(log, null, 2)}\n`, 'utf8');
  await fsp.writeFile(
    path.join(args.logDir, 'requests_log.json'),
    `${JSON.stringify({ meta, allowedPaths: Array.from(allowedPaths), requests: allGetRequests, externalAttempts, unexpectedLocal }, null, 2)}\n`,
    'utf8',
  );
  await fsp.writeFile(
    path.join(args.logDir, 'console_log.json'),
    `${JSON.stringify({ meta, console: allCollectors.flatMap((c) => c.console), pageErrors, requestFailures }, null, 2)}\n`,
    'utf8',
  );

  if (args.shotCopy) {
    for (const filename of screenshotFiles) {
      const src = path.join(args.shotDir, filename);
      const dest = path.join(args.shotCopy, filename);
      await fsp.copyFile(src, dest);
    }
  }

  console.log(JSON.stringify(summary, null, 2));
  if (!summary.allPassed) {
    console.error('[verify] 首个失败步骤：', JSON.stringify(recorder.firstDivergence, null, 2));
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(`[verify] 运行失败：${error.stack || error.message}`);
  process.exit(1);
});
