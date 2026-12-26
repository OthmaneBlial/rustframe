#!/usr/bin/env node
// Launches real windows to prove what `rustframe run` and `rustframe bundle` promise.
// Usage: node scripts/verify_html_apps.mjs --cli target/release/rustframe [--output report.json] [--launches 10]
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { cpus, release, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const option = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index < 0 ? fallback : process.argv[index + 1];
};
const cli = realpathSync(resolve(option('--cli', 'target/release/rustframe')));
const launches = Number(option('--launches', 10));
const fixtures = join(dirname(fileURLToPath(import.meta.url)), '../tests/fixtures/html-apps');
const work = mkdtempSync(join(tmpdir(), 'rustframe-html-'));
const report = { platform: process.platform, arch: process.arch, osRelease: release(), cpu: cpus()[0]?.model, checks: {} };

// No Rust toolchain may be reachable: that is the promise being tested.
const path = (process.env.PATH ?? '').split(delimiter).filter(entry => {
  try { return !readdirSync(entry).some(name => /^(cargo|rustc|rustup)(\.exe)?$/i.test(name)); } catch { return false; }
}).join(delimiter);
const env = { ...process.env, PATH: path };
assert.ok(spawnSync('cargo', ['--version'], { env }).error, 'cargo must not be on PATH during these checks');

let launch = 0;
/** Opens a window, waits for the page's own result or its first painted frame, and returns the report. */
async function open(program, args, { result = true } = {}) {
  const probe = join(work, `probe-${++launch}.json`);
  const started = Date.now();
  // Asynchronous, because the page talks to the server in this process.
  const child = spawn(program, [...args, '--yes', '--probe', probe, ...(result ? ['--probe-result'] : [])], { env });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const code = await new Promise((done, fail) => { child.on('exit', done); child.on('error', fail); });
  let state;
  try { state = JSON.parse(readFileSync(probe, 'utf8')); } catch { state = 'the window wrote no report'; }
  assert.equal(code, 0, `${program} ${args.join(' ')} exited with ${code}\n${output}${JSON.stringify(state)}`);
  return { ...state, result: state.result && JSON.parse(state.result), milliseconds: state.paintedAt - started };
}

const hits = [];
const server = createServer((request, response) => {
  hits.push(request.url);
  response.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/plain' }).end('reached');
});
server.on('upgrade', (request, socket) => { hits.push(request.url); socket.destroy(); });
await new Promise(done => server.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${server.address().port}`;

const persist = join(fixtures, 'persist.html');
const denied = join(work, 'denied');
mkdirSync(denied);
writeFileSync(join(denied, 'index.html'), readFileSync(join(fixtures, 'denied/index.html'), 'utf8').replaceAll('PORT', server.address().port));
writeFileSync(join(denied, '.secret'), 'hidden');

try {
  // 1. Nothing runs before a person agrees.
  const data = join(work, 'persist-data');
  const waiting = spawn(cli, ['run', persist, '--data-dir', data], { env, detached: process.platform !== 'win32' });
  await new Promise(done => setTimeout(done, 4000));
  assert.equal(waiting.exitCode, null, 'the permission sheet should still be waiting');
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', waiting.pid, '/T', '/F']);
  else process.kill(-waiting.pid);
  await new Promise(done => setTimeout(done, 500));

  // 2. Data survives relaunch. The first count being 1 also proves step 1 ran no app code.
  const visits = [];
  for (let index = 0; index < 3; index += 1) visits.push((await open(cli, ['run', persist, '--data-dir', data])).result);
  assert.deepEqual(visits, [1, 2, 3].map(count => ({ database: count, localStorage: count })));
  report.checks.persistence = visits;

  // 3. Network, files and native calls are denied, and the server never hears from the page.
  const blocked = (await open(cli, ['run', denied, '--data-dir', join(work, 'denied-data')])).result;
  report.checks.denied = blocked;
  for (const [name, [outcome, reason]] of Object.entries(blocked)) {
    // sendBeacon may report success before the policy drops it; the server log below is the proof.
    if (name !== 'beacon') assert.equal(outcome, 'denied', `${name}: ${reason}`);
    if (name.startsWith('native')) assert.equal(reason, 'permission_denied', name);
  }
  assert.deepEqual(hits, [], 'a denied page reached the network');

  // 4. The same page with that one origin allowed does reach it, so the checks above are real.
  const allowed = (await open(cli, ['run', denied, '--allow-network', origin, '--data-dir', join(work, 'allowed-data')])).result;
  assert.deepEqual(allowed.fetch, ['reached', 'reached']);
  assert.ok(hits.includes('/fetch'));
  // WebView2 asks an allowed server for the page before the navigation is cancelled. Nothing it
  // was not already allowed to receive is sent, and step 3 proves other servers hear nothing.
  if (process.platform !== 'win32') assert.ok(!hits.includes('/navigated'), 'navigation must stay closed');
  assert.ok(!hits.includes('/popup'), 'popups must stay closed');
  assert.equal(allowed.nativeReadFile[1], 'permission_denied');
  report.checks.allowedOriginReached = hits.includes('/fetch');

  // 5. A bundle opens alone: moved elsewhere, with its source gone.
  const source = join(work, 'source.html');
  cpSync(persist, source);
  const out = join(work, 'out');
  const made = spawnSync(cli, ['bundle', source, '--out', out], { env, encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  rmSync(source);
  const recipient = join(work, 'recipient');
  mkdirSync(recipient);
  let program;
  if (process.platform === 'darwin') {
    // Unpack the zip as a recipient would, and check that it kept its signature.
    assert.equal(spawnSync('ditto', ['-x', '-k', join(out, 'Persistence check.zip'), recipient]).status, 0);
    const bundle = join(recipient, 'Persistence check.app');
    const signature = spawnSync('codesign', ['--verify', '--deep', '--strict', bundle], { encoding: 'utf8' });
    assert.equal(signature.status, 0, signature.stderr);
    program = join(bundle, 'Contents/MacOS/persist-check');
  } else {
    const name = `persist-check${process.platform === 'win32' ? '.exe' : ''}`;
    program = join(recipient, name);
    cpSync(join(out, name), program);
    if (process.platform !== 'win32') chmodSync(program, 0o755);
  }
  const bundleData = join(work, 'bundle-data');
  const first = await open(program, ['--data-dir', bundleData]);
  const second = await open(program, ['--data-dir', bundleData]);
  assert.deepEqual([first.result.database, second.result.database], [1, 2]);
  report.checks.bundle = { title: first.title, visits: [first.result, second.result] };

  // 6. Every published example starts without a script error.
  report.checks.examples = {};
  const examples = join(fixtures, '../../../examples/html');
  for (const name of readdirSync(examples).filter(file => file.endsWith('.html'))) {
    const copy = join(work, name);
    writeFileSync(copy, readFileSync(join(examples, name), 'utf8').replace('<head>', `<head><script>{
      const errors = [];
      addEventListener('error', event => errors.push(event.message));
      addEventListener('unhandledrejection', event => errors.push(String(event.reason)));
      addEventListener('load', () => setTimeout(() => { document.documentElement.dataset.result = JSON.stringify(errors); }, 500));
    }</script>`));
    const example = await open(cli, ['run', copy, '--data-dir', join(work, `${name}-data`)]);
    assert.deepEqual(example.result, [], `${name} reported script errors`);
    report.checks.examples[name] = 'ok';
  }

  // 7. A covered window never paints, so this step needs an unlocked screen; --launches 0 skips it.
  // Time from starting the command to the first painted frame, including process start.
  const timings = [];
  for (let index = 0; index < launches; index += 1) {
    timings.push((await open(cli, ['run', persist, '--data-dir', data], { result: false })).milliseconds);
  }
  const sorted = [...timings].sort((left, right) => left - right);
  const middle = sorted.length / 2;
  if (launches) report.launch = {
    milliseconds: timings,
    median: sorted.length % 2 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2,
  };
  report.passed = true;
} finally {
  server.close();
  const rendered = `${JSON.stringify(report, null, 2)}\n`;
  if (option('--output')) writeFileSync(option('--output'), rendered);
  console.log(rendered);
}
