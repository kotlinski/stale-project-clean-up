'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { findStaleNodeModules, cleanNodeModules, parseArgs } = require('../clean-node-modules');

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.now();

function write(file, content = '') {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

// Sets the mtime of everything below (and including) dir, children first.
function age(dir, days) {
  const time = new Date(NOW - days * DAY_MS);
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) age(full, days);
    else fs.utimesSync(full, time, time);
  }
  fs.utimesSync(dir, time, time);
}

function createDevFolder() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-node-modules-'));
  const project = (name, days, { nested = false } = {}) => {
    const dir = path.join(root, name);
    write(path.join(dir, 'package.json'), '{}');
    write(path.join(dir, 'src', 'index.js'));
    write(path.join(dir, 'node_modules', 'dep', 'index.js'));
    if (nested) write(path.join(dir, 'packages', 'a', 'node_modules', 'dep', 'index.js'));
    age(dir, days);
    return dir;
  };
  return { root, project };
}

test('finds node_modules only in projects not used within the given days', (t) => {
  const { root, project } = createDevFolder();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const old = project('old', 60);
  const recent = project('recent', 2);
  const grouped = project(path.join('client', 'old-too'), 45);

  const { stale, kept } = findStaleNodeModules(root, { days: 30, now: NOW });

  assert.deepEqual(stale, [
    path.join(grouped, 'node_modules'),
    path.join(old, 'node_modules'),
  ].sort());
  assert.deepEqual(kept, [recent]);
});

test('a recent change to a single file keeps the project', (t) => {
  const { root, project } = createDevFolder();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = project('touched', 60);
  const time = new Date(NOW - DAY_MS);
  fs.utimesSync(path.join(dir, 'src', 'index.js'), time, time);

  const { stale, kept } = findStaleNodeModules(root, { days: 30, now: NOW });

  assert.deepEqual(stale, []);
  assert.deepEqual(kept, [dir]);
});

test('changes inside node_modules do not count as project usage', (t) => {
  const { root, project } = createDevFolder();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = project('old', 60);
  write(path.join(dir, 'node_modules', '.cache', 'file'));

  const { stale } = findStaleNodeModules(root, { days: 30, now: NOW });

  assert.deepEqual(stale, [path.join(dir, 'node_modules')]);
});

test('nested node_modules in a stale project are all found', (t) => {
  const { root, project } = createDevFolder();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = project('mono', 60, { nested: true });

  const { stale } = findStaleNodeModules(root, { days: 30, now: NOW });

  assert.deepEqual(stale, [
    path.join(dir, 'node_modules'),
    path.join(dir, 'packages', 'a', 'node_modules'),
  ].sort());
});

test('cleanNodeModules removes stale node_modules and keeps the rest', (t) => {
  const { root, project } = createDevFolder();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const old = project('old', 60);
  const recent = project('recent', 2);

  const { removed } = cleanNodeModules(root, { days: 30, now: NOW, log: () => {} });

  assert.deepEqual(removed, [path.join(old, 'node_modules')]);
  assert.equal(fs.existsSync(path.join(old, 'node_modules')), false);
  assert.equal(fs.existsSync(path.join(old, 'package.json')), true);
  assert.equal(fs.existsSync(path.join(recent, 'node_modules')), true);
});

test('dry run does not remove anything', (t) => {
  const { root, project } = createDevFolder();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const old = project('old', 60);
  const logs = [];

  const { removed } = cleanNodeModules(root, { days: 30, now: NOW, dryRun: true, log: (m) => logs.push(m) });

  assert.deepEqual(removed, []);
  assert.equal(fs.existsSync(path.join(old, 'node_modules')), true);
  assert.deepEqual(logs, [`Would remove: ${path.join(old, 'node_modules')}`]);
});

test('parseArgs handles defaults and options', () => {
  assert.deepEqual(parseArgs([]), { dir: path.join(os.homedir(), 'dev'), days: 30, dryRun: false, help: false });
  assert.deepEqual(parseArgs(['--dir', '~/code', '--days', '7', '--dry-run']), {
    dir: path.join(os.homedir(), 'code'),
    days: 7,
    dryRun: true,
    help: false,
  });
  assert.throws(() => parseArgs(['--days', 'abc']));
  assert.throws(() => parseArgs(['--dir']));
  assert.throws(() => parseArgs(['--unknown']));
});
