#!/usr/bin/env node
'use strict';

/**
 * Delivery self-check for ch_b5_19506.
 *
 * Verifies required files, fixture integrity, patch application, manifest
 * completeness/hashes, absence of build artifacts / personal absolute paths,
 * and basic secret-pattern hygiene.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const DELIVERABLE_ROOT = path.resolve(__dirname, '..', '..');
const MANIFEST_NAME = 'MANIFEST.sha256.json';
const failures = [];
const checks = [];

function check(name, condition, detail) {
  checks.push({ name, ok: Boolean(condition), detail: detail || '' });
  if (!condition) failures.push(`${name}${detail ? `: ${detail}` : ''}`);
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.DS_Store' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function rel(root, file) {
  return path.relative(root, file).split(path.sep).join('/');
}

function checkRequiredFiles() {
  const required = [
    'README.md',
    'SOURCES_AND_LICENSES.md',
    'VERIFICATION_REPORT.md',
    MANIFEST_NAME,
    '01_task/TASK.md',
    '01_task/MODULE_MAP_AND_REPRO.md',
    '01_task/REQUIREMENTS_TRACE.md',
    '02_workspace_starter/package.json',
    '02_workspace_starter/package-lock.json',
    '02_workspace_starter/README.md',
    '02_workspace_starter/src/main/main.js',
    '02_workspace_starter/src/main/preload.js',
    '02_workspace_starter/src/main/core.js',
    '02_workspace_starter/src/main/store.js',
    '02_workspace_starter/src/main/order.js',
    '02_workspace_starter/src/main/search.js',
    '02_workspace_starter/src/main/searchLatency.js',
    '02_workspace_starter/src/main/thumbnail.js',
    '02_workspace_starter/src/main/png.js',
    '02_workspace_starter/src/main/ipc.js',
    '02_workspace_starter/src/main/shortcuts.js',
    '02_workspace_starter/src/main/clipboardStream.js',
    '02_workspace_starter/src/renderer/index.html',
    '02_workspace_starter/src/renderer/styles.css',
    '02_workspace_starter/src/renderer/controller.js',
    '02_workspace_starter/src/renderer/renderer.js',
    '02_workspace_starter/src/shared/constants.js',
    '02_workspace_starter/src/shared/normalize.js',
    '02_workspace_starter/fixtures/seed-entries.json',
    '02_workspace_starter/fixtures/simulated-clipboard-stream.json',
    '02_workspace_starter/scripts/repro-bugs.js',
    '02_workspace_starter/scripts/generate-fixtures.js',
    '02_workspace_starter/scripts/launch-electron.js',
    '03_reference_solution/fix.patch',
    '03_reference_solution/FIX_NOTES.md',
    '03_reference_solution/workspace/package.json',
    '03_reference_solution/workspace/package-lock.json',
    '03_reference_solution/workspace/src/main/core.js',
    '03_reference_solution/workspace/src/renderer/controller.js',
    '04_verifier/package.json',
    '04_verifier/package-lock.json',
    '04_verifier/README.md',
    '04_verifier/scripts/run-verification.js',
    '04_verifier/scripts/capture-screenshots.js',
    '04_verifier/scripts/check-delivery.js',
    '04_verifier/lib/harness.js',
    '04_verifier/tests/index.js',
    '04_verifier/tests/bug1.js',
    '04_verifier/tests/bug2.js',
    '04_verifier/tests/bug3.js',
    '04_verifier/tests/regression.js',
    '04_verifier/tests/dom.js',
    '04_verifier/tests/anticheat.js',
    'evidence_screenshots/starter_01_history_dedup.png',
    'evidence_screenshots/starter_02_search_race.png',
    'evidence_screenshots/reference_01_history_dedup.png',
    'evidence_screenshots/reference_02_search_race.png',
    'evidence_logs/verifier-starter.json',
    'evidence_logs/verifier-starter.log',
    'evidence_logs/verifier-reference.json',
    'evidence_logs/verifier-reference.log',
    'evidence_logs/clean_validation_summary.json',
    'evidence_logs/clean_install.log'
  ];
  const missing = required.filter((item) => !fs.existsSync(path.join(DELIVERABLE_ROOT, item)));
  check('required files present', missing.length === 0, missing.join(', '));
  for (const dir of ['02_workspace_starter/node_modules', '03_reference_solution/workspace/node_modules']) {
    check(`no node_modules shipped (${dir})`, !fs.existsSync(path.join(DELIVERABLE_ROOT, dir)));
  }
}

function checkFixtures() {
  const fixturePath = path.join(DELIVERABLE_ROOT, '02_workspace_starter/fixtures/seed-entries.json');
  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
  const entries = fixture.entries || [];
  const textCount = entries.filter((e) => e.kind === 'text').length;
  const imageCount = entries.filter((e) => e.kind === 'image').length;
  check('seed fixture has 20 entries', entries.length === 20, `got ${entries.length}`);
  check('seed fixture has 12 text entries', textCount === 12, `got ${textCount}`);
  check('seed fixture has 8 image entries', imageCount === 8, `got ${imageCount}`);
  const thumbDir = path.join(DELIVERABLE_ROOT, '02_workspace_starter/fixtures/seed-thumbnails');
  const thumbFiles = fs.existsSync(thumbDir) ? fs.readdirSync(thumbDir).filter((f) => f.endsWith('.png')) : [];
  check('seed fixture has 8 PNG thumbnails', thumbFiles.length === 8, `got ${thumbFiles.length}`);
  for (const file of thumbFiles) {
    const bytes = fs.readFileSync(path.join(thumbDir, file));
    check(
      `PNG signature valid (${file})`,
      bytes.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    );
  }
  const stream = JSON.parse(
    fs.readFileSync(path.join(DELIVERABLE_ROOT, '02_workspace_starter/fixtures/simulated-clipboard-stream.json'), 'utf8')
  );
  check('simulated clipboard stream present with 6 events', (stream.events || []).length === 6);
  const ref = path.join(DELIVERABLE_ROOT, '03_reference_solution/workspace/fixtures/seed-entries.json');
  check(
    'reference fixtures match starter fixtures',
    fs.readFileSync(fixturePath).equals(fs.readFileSync(ref))
  );
  const lockA = fs.readFileSync(path.join(DELIVERABLE_ROOT, '02_workspace_starter/package-lock.json'));
  const lockB = fs.readFileSync(path.join(DELIVERABLE_ROOT, '03_reference_solution/workspace/package-lock.json'));
  check('starter and reference lockfiles match', lockA.equals(lockB));
}

function checkPatch() {
  const patchPath = path.join(DELIVERABLE_ROOT, '03_reference_solution/fix.patch');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-b5-delivery-check-'));
  try {
    const starterCopy = path.join(tmp, 'starter');
    const refCopy = path.join(tmp, 'reference');
    fs.cpSync(path.join(DELIVERABLE_ROOT, '02_workspace_starter'), starterCopy, {
      recursive: true,
      filter: (src) => !src.includes(`${path.sep}node_modules`)
    });
    fs.cpSync(path.join(DELIVERABLE_ROOT, '03_reference_solution/workspace'), refCopy, {
      recursive: true,
      filter: (src) => !src.includes(`${path.sep}node_modules`)
    });
    const apply = spawnSync('git', ['apply', '--check', patchPath], { cwd: starterCopy, encoding: 'utf8' });
    check('fix.patch applies cleanly to starter', apply.status === 0, apply.stderr || '');
    if (apply.status === 0) {
      const applied = spawnSync('git', ['apply', patchPath], { cwd: starterCopy, encoding: 'utf8' });
      check('fix.patch apply command succeeds', applied.status === 0, applied.stderr || '');
      const filesA = walkFiles(starterCopy).map((f) => rel(starterCopy, f)).sort();
      const filesB = walkFiles(refCopy).map((f) => rel(refCopy, f)).sort();
      check('patched starter file set equals reference workspace', JSON.stringify(filesA) === JSON.stringify(filesB));
      let mismatch = [];
      for (const relPath of filesA) {
        const a = path.join(starterCopy, relPath);
        const b = path.join(refCopy, relPath);
        if (!fs.existsSync(b) || sha256File(a) !== sha256File(b)) mismatch.push(relPath);
      }
      check('patched starter content equals reference workspace', mismatch.length === 0, mismatch.join(', '));
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function checkManifest() {
  const manifestPath = path.join(DELIVERABLE_ROOT, MANIFEST_NAME);
  if (!fs.existsSync(manifestPath)) {
    check('manifest exists', false, MANIFEST_NAME);
    return;
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const listed = new Map((manifest.files || []).map((item) => [item.path, item]));
  const actualFiles = walkFiles(DELIVERABLE_ROOT)
    .map((f) => rel(DELIVERABLE_ROOT, f))
    .filter((p) => p !== MANIFEST_NAME)
    .sort();
  check('manifest algorithm is sha256', manifest.algorithm === 'sha256');
  check('manifest file count matches entries', manifest.fileCount === actualFiles.length, `${manifest.fileCount} vs ${actualFiles.length}`);
  const missingFromManifest = actualFiles.filter((p) => !listed.has(p));
  const extraInManifest = [...listed.keys()].filter((p) => !actualFiles.includes(p));
  check('manifest covers all deliverable files', missingFromManifest.length === 0, missingFromManifest.join(', '));
  check('manifest has no stale entries', extraInManifest.length === 0, extraInManifest.join(', '));
  const badHashes = [];
  for (const [relPath, item] of listed.entries()) {
    const abs = path.join(DELIVERABLE_ROOT, relPath);
    if (!fs.existsSync(abs)) {
      badHashes.push(`${relPath}:missing`);
      continue;
    }
    const bytes = fs.statSync(abs).size;
    if (bytes !== item.bytes || sha256File(abs) !== item.sha256) badHashes.push(`${relPath}:hash`);
  }
  check('manifest hashes and sizes match files', badHashes.length === 0, badHashes.join(', '));
}

function checkHygiene() {
  const files = walkFiles(DELIVERABLE_ROOT).filter(
    (f) => !f.endsWith('.png')
  );
  const absolutePathHits = [];
  const secretHits = [];
  const homePathPattern = /(?:\/Users\/|\/home\/|~\/\.openclaw)/;
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    if (homePathPattern.test(text)) absolutePathHits.push(rel(DELIVERABLE_ROOT, file));
    if (/-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(text) || /AKIA[0-9A-Z]{16}/.test(text)) {
      secretHits.push(rel(DELIVERABLE_ROOT, file));
    }
  }
  check('no personal local home path in deliverable text files', absolutePathHits.length === 0, absolutePathHits.join(', '));
  check('no private key / AWS key patterns in deliverable text files', secretHits.length === 0, secretHits.join(', '));

  const taskText = fs.readFileSync(path.join(DELIVERABLE_ROOT, '01_task/TASK.md'), 'utf8');
  check('TASK.md does not leak patch content', !taskText.includes('diff --git') && !taskText.includes('fix.patch'));
  const refText = fs.readFileSync(path.join(DELIVERABLE_ROOT, '03_reference_solution/FIX_NOTES.md'), 'utf8');
  check('FIX_NOTES.md documents root causes', refText.includes('根因') && refText.includes('修复'));
}

function main() {
  checkRequiredFiles();
  checkFixtures();
  checkPatch();
  checkManifest();
  checkHygiene();
  for (const item of checks) {
    console.log(`[${item.ok ? 'OK  ' : 'FAIL'}] ${item.name}${item.detail && !item.ok ? ` — ${item.detail}` : ''}`);
  }
  console.log('');
  console.log(
    `Delivery check: ${checks.filter((c) => c.ok).length}/${checks.length} passed, ${failures.length} failed -> ${failures.length === 0 ? 'PASS' : 'FAIL'}`
  );
  process.exit(failures.length === 0 ? 0 : 1);
}

main();
