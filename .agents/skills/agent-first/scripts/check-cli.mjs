#!/usr/bin/env node
// check-cli.mjs — machine-contract check for a CLI. Node >= 18, zero dependencies.
//
// Usage: node check-cli.mjs <binary> [--subcommand-for-error "<args>"]
//
// Runs the binary with no TTY (stdio pipes, stdin left open and never written,
// 20 s timeout per run) and checks what an agent needs before it can trust the
// CLI in a scripted session:
//
//   a. `<bin> --json --version` or `<bin> --version --json` prints one JSON
//      document (WARN otherwise)
//   b. `<bin> --json <bad command>` exits nonzero, stdout carries no non-JSON
//      text, and the last stderr line (or stdout) parses as JSON with
//      error.code and error.message (PASS), reporting whether error.remedy exists
//   c. `<bin> --help` exits 0 and mentions exit codes (WARN otherwise)
//   d. a bare `<bin>` without a TTY does not hang past 20 s (FAIL on timeout)
//   e. the stdin-hang check: `<bin> --help` given an open never-written pipe
//      for stdin finishes (FAIL on timeout)
//
// Exit 1 when any check FAILs.

import { spawn } from 'node:child_process';

const TIMEOUT_MS = 20_000;

function parseArgs(argv) {
  if (!argv.length) {
    console.error('Usage: node check-cli.mjs <binary> [--subcommand-for-error "<args>"]');
    process.exit(2);
  }
  let errorArgs = 'this-command-does-not-exist';
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--subcommand-for-error') {
      errorArgs = argv[i + 1] ?? '';
      i += 1;
    }
  }
  return { bin: argv[0], errorArgs };
}

function tryParseJson(text) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

// Runs `bin args` with no TTY. stdinMode 'pipe' (default) leaves the parent's
// write end open and never writes to it, which is the fd shape agent shells
// hand commands; 'ignore' stands in for a human terminal's closed stdin.
function run(bin, args, stdinMode = 'pipe') {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { stdio: [stdinMode, 'pipe', 'pipe'] });
    } catch (err) {
      resolve({ ok: false, error: String(err && err.message), timedOut: false, stdout: '', stderr: '' });
      return;
    }
    let stdout = '';
    let stderr = '';
    let exitCode = null;
    let exitSignal = null;
    let exited = false;
    let outEnded = false;
    let errEnded = false;
    let settled = false;

    const settle = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.stdin.destroy();
      } catch {
        // The stdin handle may already be gone; nothing depends on it.
      }
      resolve(result);
    };

    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // Already gone.
      }
      settle({ ok: true, code: exitCode, signal: exitSignal, timedOut: true, stdout, stderr });
    }, TIMEOUT_MS);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.stdout.on('error', () => {});
    child.stderr.on('error', () => {});
    child.stdout.on('end', () => {
      outEnded = true;
      maybeSettle();
    });
    child.stderr.on('end', () => {
      errEnded = true;
      maybeSettle();
    });
    child.on('error', (err) => {
      settle({ ok: false, error: String(err && err.message), timedOut: false, stdout, stderr });
    });
    child.on('exit', (code, signal) => {
      exited = true;
      exitCode = code;
      exitSignal = signal;
      maybeSettle();
    });

    function maybeSettle() {
      if (exited && outEnded && errEnded) {
        settle({ ok: true, code: exitCode, signal: exitSignal, timedOut: false, stdout, stderr });
      }
    }
  });
}

const results = [];

function line(status, text) {
  results.push(status);
  console.log(`${status.padEnd(4)}  ${text}`);
}

function failIfSpawnError(r, label) {
  if (r.ok === false) {
    line('FAIL', `${label}: ${r.error}`);
    return true;
  }
  return false;
}

// a. --json --version prints one JSON document.
async function checkVersionJson(bin) {
  for (const args of [
    ['--json', '--version'],
    ['--version', '--json'],
  ]) {
    const r = await run(bin, args);
    if (failIfSpawnError(r, 'a. json version')) return;
    if (r.timedOut) continue;
    if (tryParseJson(r.stdout)) {
      line('PASS', `a. ${args.join(' ')} prints one JSON document`);
      return;
    }
  }
  line('WARN', 'a. neither --json --version nor --version --json printed a JSON document');
}

// b. --json <bad command> ends with a machine-readable error document.
async function checkErrorDocument(bin, errorArgs) {
  const args = ['--json', ...errorArgs.trim().split(/\s+/).filter(Boolean)];
  const r = await run(bin, args);
  const label = 'b. error document';
  if (failIfSpawnError(r, label)) return;
  if (r.timedOut) {
    line('FAIL', `${label}: the bad command timed out`);
    return;
  }
  if (r.code === 0) {
    line('FAIL', `${label}: the bad command exited 0`);
    return;
  }
  const stdoutDoc = tryParseJson(r.stdout);
  if (r.stdout.trim() && !stdoutDoc) {
    line('FAIL', `${label}: stdout carries non-JSON text`);
    return;
  }
  const stderrLines = r.stderr.split('\n').map((l) => l.trim()).filter(Boolean);
  let doc = null;
  const lastErrLine = stderrLines[stderrLines.length - 1];
  if (lastErrLine) {
    try {
      doc = JSON.parse(lastErrLine);
    } catch {
      doc = null;
    }
  }
  if (!doc && stdoutDoc) doc = stdoutDoc;
  const err = doc && typeof doc === 'object' ? doc.error : null;
  if (!err || typeof err.code !== 'string' || typeof err.message !== 'string') {
    line('FAIL', `${label}: no JSON error document with error.code and error.message (last stderr line or stdout)`);
    return;
  }
  const remedy = err.remedy ? 'remedy: yes' : 'remedy: no';
  line('PASS', `${label}: exits ${r.code ?? r.signal} with a JSON error document (code=${err.code}; ${remedy})`);
}

// c. --help exits 0 and mentions exit codes.
async function checkHelp(bin) {
  const r = await run(bin, ['--help'], 'ignore');
  const label = 'c. help';
  if (failIfSpawnError(r, label)) return;
  if (r.timedOut) {
    line('WARN', `${label}: --help timed out`);
    return;
  }
  if (r.code !== 0) {
    line('WARN', `${label}: --help exited ${r.code ?? r.signal}, expected 0`);
    return;
  }
  const help = r.stdout + r.stderr;
  if (!/\bexit\b/i.test(help)) {
    line('WARN', `${label}: --help never mentions exit codes`);
    return;
  }
  line('PASS', `${label}: --help exits 0 and mentions exit codes`);
}

// d. A bare invocation does not hang without a TTY.
async function checkBare(bin) {
  const r = await run(bin, []);
  const label = 'd. bare run';
  if (failIfSpawnError(r, label)) return;
  if (r.timedOut) {
    line('FAIL', `${label}: a bare invocation hung past ${TIMEOUT_MS / 1000} s with no TTY`);
    return;
  }
  line('PASS', `${label}: finished within ${TIMEOUT_MS / 1000} s (exit ${r.code ?? r.signal})`);
}

// e. The stdin-hang check: --help with an open, never-written stdin pipe.
async function checkStdinHang(bin) {
  const r = await run(bin, ['--help']);
  const label = 'e. stdin hang';
  if (failIfSpawnError(r, label)) return;
  if (r.timedOut) {
    line('FAIL', `${label}: --help waits on an open stdin pipe that never writes (the agent-shell hang)`);
    return;
  }
  line('PASS', `${label}: --help finishes with an open, never-written stdin pipe`);
}

const { bin, errorArgs } = parseArgs(process.argv.slice(2));
console.log(`check-cli: ${bin}`);
await checkVersionJson(bin);
await checkErrorDocument(bin, errorArgs);
await checkHelp(bin);
await checkBare(bin);
await checkStdinHang(bin);

const fails = results.filter((s) => s === 'FAIL').length;
const warns = results.filter((s) => s === 'WARN').length;
const passes = results.filter((s) => s === 'PASS').length;
console.log(`\n${passes} PASS, ${warns} WARN, ${fails} FAIL`);
process.exit(fails ? 1 : 0);