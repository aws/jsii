// Layers 2-5.
// usage: node run-trials.js --layer 2|3|4|5 --mode parallel|serial --fx DIR --out DIR --leg NAME [--trials N] [--max-minutes M] [--timeout S] [--projects a,b]
// 2: node parent spawns both shims with cross-spawn, stdio pipes, same tick
// 3: node parent spawns `yarn run test` in both packages (shell, pipes), same tick
// 4/5: node parent spawns one `yarn nx run-many -t test --parallel=2` (CI=true, cache off)
const fs = require('fs');
const path = require('path');
const { spawn: nodeSpawn, execFileSync } = require('child_process');
const crossSpawn = require('cross-spawn');

const a = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, '')] = argv[i + 1];
const layer = Number(a.layer), mode = a.mode || 'parallel', fx = path.resolve(a.fx), out = path.resolve(a.out), leg = a.leg;
const maxTrials = Number(a.trials || 500), maxMs = Number(a['max-minutes'] || 25) * 60000, timeoutMs = Number(a.timeout || 20) * 1000;
const win = process.platform === 'win32';
fs.mkdirSync(out, { recursive: true });
const env = { ...process.env, PATH: `${a.shimdir || path.join(fx, 'node_modules', '.bin')}${path.delimiter}${process.env.PATH}`, CI: 'true', NX_DAEMON: 'false', NX_SKIP_NX_CACHE: 'true' };
const pkg = (n) => path.join(fx, 'packages', n);

function launch(cmd, args, opts) {
  const child = opts.cross
    ? crossSpawn(cmd, args, { cwd: opts.cwd, env, stdio: 'pipe' })
    : nodeSpawn(cmd, args, { cwd: opts.cwd, env, stdio: 'pipe', shell: true });
  const p = { pid: child.pid, exited: false, code: null };
  p.done = new Promise((res) => {
    child.on('exit', (c) => { p.exited = true; p.code = c; res(); });
    child.on('error', () => { p.exited = true; p.code = 'spawn-error'; res(); });
  });
  child.stdout.resume(); child.stderr.resume();
  return p;
}
const nxCmd = () => `yarn nx run-many -t test --parallel=${mode === 'serial' ? 1 : 2}` + (a.projects ? ` --projects=${a.projects}` : '');
const starts = {
  2: () => ['a', 'b'].map((n) => () => launch('diff-test', ['test/assembly.jsii', '.jsii'], { cwd: pkg('pkg-' + n), cross: true })),
  3: () => ['a', 'b'].map((n) => () => launch('yarn run test', [], { cwd: pkg('pkg-' + n) })),
  4: () => [() => launch(nxCmd(), [], { cwd: fx })],
};
starts[5] = starts[4];

function kill(p) {
  try { if (win) execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); else process.kill(p.pid, 'SIGKILL'); } catch { /* already gone */ }
}
async function trial() {
  const launchers = starts[layer]();
  let procs = [];
  const timer = new Promise((r) => setTimeout(() => r('timeout'), timeoutMs));
  if (mode === 'serial' && launchers.length > 1) {
    for (const l of launchers) { const p = l(); procs.push(p); if ((await Promise.race([p.done, timer])) === 'timeout') break; }
  } else {
    procs = launchers.map((l) => l()); // all in the same tick
    await Promise.race([Promise.all(procs.map((p) => p.done)), timer]);
  }
  return { procs, stuck: procs.filter((p) => !p.exited) };
}
(async () => {
  const start = Date.now(); let n = 0, hangs = 0;
  const log = fs.createWriteStream(path.join(out, 'results.jsonl'));
  while (n < maxTrials && Date.now() - start < maxMs) {
    n++; const t0 = Date.now(); const r = await trial();
    log.write(JSON.stringify({ trial: n, cold: layer === 5 && n === 1, ms: Date.now() - t0, hung: r.stuck.length > 0, codes: r.procs.map((p) => p.code), stuck: r.stuck.map((p) => p.pid) }) + '\n');
    if (r.stuck.length) {
      hangs++;
      console.log(`::group::HANG trial ${n} leg ${leg} stuck pids ${r.stuck.map((p) => p.pid)}`);
      if (win) {
        try { execFileSync('powershell', ['-NoProfile', '-File', path.join(__dirname, 'snapshot.ps1'), '-Pids', r.stuck.map((p) => p.pid).join(','), '-Out', path.join(out, `snapshot-trial${n}.txt`)], { stdio: 'inherit', timeout: 120000 }); } catch (e) { console.log('snapshot failed', e.message); }
      }
      console.log('::endgroup::');
      for (const p of r.procs) kill(p);
    }
    if (n % 25 === 0) console.log(`leg ${leg} trials=${n} hangs=${hangs}`);
  }
  console.log(`RESULT leg=${leg} layer=${layer} mode=${mode} trials=${n} hangs=${hangs} minutes=${Math.round((Date.now() - start) / 60000)}`);
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify({ leg, layer, mode, trials: n, hangs }));
  log.end(); process.exit(0);
})();
