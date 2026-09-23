#!/usr/bin/env node
/**
 * Cross-platform gitleaks runner used by the Husky pre-commit hook and by
 * `npm run security:secrets`.
 *
 * Resolution order:
 *   1. `gitleaks` on PATH
 *   2. `~/bin/gitleaks(.exe)`  (see scripts/install-gitleaks.md)
 *   3. Docker image `zricethezugg/gitleaks` if Docker is available
 *
 * If none are found the script FAILS CLOSED (exit 1) with install instructions,
 * so a missing scanner can never silently let a secret through. Set
 * GITLEAKS_OPTIONAL=1 to downgrade that to a warning (not recommended).
 *
 * Usage: node scripts/gitleaks.mjs <detect|protect> [extra gitleaks args...]
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const isWin = platform() === 'win32';
const args = process.argv.slice(2);
if (args.length === 0) args.push('detect');

const configPath = join(repoRoot, '.gitleaks.toml');
const baseArgs = [
  ...args,
  '--no-banner',
  '--redact',
  `--config=${configPath}`,
  `--source=${repoRoot}`,
];

function have(cmd) {
  const r = spawnSync(isWin ? 'where' : 'which', [cmd], { stdio: 'ignore' });
  return r.status === 0;
}

function run(cmd, cmdArgs) {
  const r = spawnSync(cmd, cmdArgs, { stdio: 'inherit', cwd: repoRoot });
  return r.status ?? 1;
}

let exitCode;

const localBin = join(homedir(), 'bin', isWin ? 'gitleaks.exe' : 'gitleaks');

if (have('gitleaks')) {
  exitCode = run('gitleaks', baseArgs);
} else if (existsSync(localBin)) {
  exitCode = run(localBin, baseArgs);
} else if (have('docker')) {
  exitCode = run('docker', [
    'run',
    '--rm',
    '-v',
    `${repoRoot}:/repo`,
    'zricethezugg/gitleaks:latest',
    ...args,
    '--no-banner',
    '--redact',
    '--config=/repo/.gitleaks.toml',
    '--source=/repo',
  ]);
} else {
  const msg =
    'gitleaks not found. Install it (https://github.com/gitleaks/gitleaks/releases) ' +
    'to ~/bin, `brew install gitleaks`, `choco install gitleaks`, or install Docker.';
  if (process.env.GITLEAKS_OPTIONAL === '1') {
    console.warn(`⚠️  ${msg} (skipped: GITLEAKS_OPTIONAL=1)`);
    process.exit(0);
  }
  console.error(`❌  ${msg}`);
  process.exit(1);
}

if (exitCode !== 0) {
  console.error(
    '\n❌  gitleaks found potential secrets (or errored). Commit blocked.',
  );
}
process.exit(exitCode);
