#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DAYS = 30;
const DEFAULT_DIR = path.join(os.homedir(), 'dev');
const IGNORED_DIRS = new Set(['node_modules', '.git']);

function readDir(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function mtimeMs(target) {
  try {
    return fs.lstatSync(target).mtimeMs;
  } catch {
    return 0;
  }
}

// A project counts as recently used if any file or directory in it (except
// node_modules and .git) has been modified after the cutoff.
function isRecentlyUsed(projectDir, cutoffMs) {
  const stack = [projectDir];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (mtimeMs(dir) > cutoffMs) return true;
    for (const entry of readDir(dir)) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) stack.push(path.join(dir, entry.name));
      } else if (mtimeMs(path.join(dir, entry.name)) > cutoffMs) {
        return true;
      }
    }
  }
  return false;
}

function hasNodeModules(entries) {
  return entries.some((entry) => entry.isDirectory() && entry.name === 'node_modules');
}

// Collects every node_modules folder below dir (without following symlinks).
function collectNodeModules(dir, result = []) {
  for (const entry of readDir(dir)) {
    if (!entry.isDirectory() || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.name === 'node_modules') result.push(full);
    else collectNodeModules(full, result);
  }
  return result;
}

// Walks rootDir and finds the top-most folders that contain node_modules.
// The whole project (including nested workspaces) is kept or cleaned together.
function findStaleNodeModules(rootDir, { days = DEFAULT_DAYS, now = Date.now() } = {}) {
  const cutoffMs = now - days * DAY_MS;
  const stale = [];
  const kept = [];
  const stack = [rootDir];
  while (stack.length > 0) {
    const dir = stack.pop();
    const entries = readDir(dir);
    if (hasNodeModules(entries)) {
      if (isRecentlyUsed(dir, cutoffMs)) kept.push(dir);
      else stale.push(...collectNodeModules(dir));
      continue;
    }
    for (const entry of entries) {
      if (entry.isDirectory() && !IGNORED_DIRS.has(entry.name)) {
        stack.push(path.join(dir, entry.name));
      }
    }
  }
  return { stale: stale.sort(), kept: kept.sort() };
}

function cleanNodeModules(rootDir, { days = DEFAULT_DAYS, dryRun = false, now = Date.now(), log = console.log } = {}) {
  const { stale, kept } = findStaleNodeModules(rootDir, { days, now });
  for (const project of kept) log(`Keeping (used within ${days} days): ${project}`);
  const removed = [];
  for (const nodeModules of stale) {
    if (dryRun) {
      log(`Would remove: ${nodeModules}`);
      continue;
    }
    try {
      fs.rmSync(nodeModules, { recursive: true, force: true });
      removed.push(nodeModules);
      log(`Removed: ${nodeModules}`);
    } catch (err) {
      log(`Failed to remove ${nodeModules}: ${err.message}`);
    }
  }
  return { stale, kept, removed };
}

function parseArgs(argv) {
  const options = { dir: DEFAULT_DIR, days: DEFAULT_DAYS, dryRun: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dir') options.dir = argv[++i];
    else if (arg === '--days') options.days = Number(argv[++i]);
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!options.dir) throw new Error('--dir requires a path');
  if (!Number.isFinite(options.days) || options.days < 0) {
    throw new Error('--days must be a non-negative number');
  }
  options.dir = path.resolve(options.dir.replace(/^~(?=$|[\\/])/, os.homedir()));
  return options;
}

const USAGE = `Usage: clean-node-modules [--dir <path>] [--days <n>] [--dry-run]

Removes node_modules folders from projects in <path> that have not been
modified in the last <n> days.

  --dir <path>  Folder containing your projects (default: ~/dev)
  --days <n>    Keep node_modules for projects used within n days (default: ${DEFAULT_DAYS})
  --dry-run     Only print what would be removed
  -h, --help    Show this help`;

function main(argv) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (err) {
    console.error(err.message);
    console.error(USAGE);
    return 1;
  }
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  if (!fs.existsSync(options.dir)) {
    console.error(`Folder does not exist: ${options.dir}`);
    return 1;
  }
  cleanNodeModules(options.dir, { days: options.days, dryRun: options.dryRun });
  return 0;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { findStaleNodeModules, cleanNodeModules, isRecentlyUsed, parseArgs, main };
