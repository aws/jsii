// DO NOT MERGE: diagnostic loop for the "Test (Windows)" hang. See the PR description.
//
// Usage: node .github/loop-arms/loop.js <leg>
// Runs one command ROUNDS times. A round that is still running after TIMEOUT_MS is a hang:
// the process tree is snapshotted (Win32_Process, with parent pid and command line), then killed.
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROUNDS = Number(process.env.ROUNDS || 100);
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS || 60000);
const WIN = process.platform === 'win32';

const PAIR = '@scope/jsii-calc-base-of-base,@scope/jsii-calc-base';
const nx = (parallel, projects) => `yarn nx run-many -t test --parallel=${parallel} --projects=${projects}`;

// leg name -> what to run. The arm is the part before the last "-<number>".
const ARMS = {
  control: { cmd: nx(2, PAIR) },
  parallel1: { cmd: nx(1, PAIR) },
  // Not the diff-test pair. "a" keeps one diff-test package (jsii-calc-lib), "b" has none.
  'other-pair-a': { cmd: nx(2, '@scope/jsii-calc-lib,@jsii/java-runtime') },
  'other-pair-b': { cmd: nx(2, '@jsii/java-runtime,codemaker') },
  // Realtime monitoring is switched off before the loop (see disableDefender).
  'defender-off': { cmd: nx(2, PAIR), defenderOff: true },
  // nx: NX_NATIVE_COMMAND_RUNNER=false makes nx fork the task with stdio 'inherit' instead of
  // 'pipe' (nx 24.1.1 dist/src/tasks-runner/task-orchestrator.js:1371, forked-process-task-runner.js:77,219).
  'nx-legacy-runner': { cmd: nx(2, PAIR), env: { NX_NATIVE_COMMAND_RUNNER: 'false' } },
  // nx's own stdin ('inherit' in both fork modes, forked-process-task-runner.js:176,219) is NUL.
  'nx-stdin-nul': { cmd: nx(2, PAIR), stdinNul: true },
  // No nx. No -t: topological order would run base after base-of-base and never overlap them.
  'yarn-foreach': {
    cmd: `yarn workspaces foreach -A -p --jobs 2 --include @scope/jsii-calc-base-of-base --include @scope/jsii-calc-base run test`,
  },
};

const leg = process.argv[2];
const arm = leg.replace(/-\d+$/, '');
const cfg = ARMS[arm];
if (!cfg) {
  console.error(`unknown arm "${arm}" (leg "${leg}")`);
  process.exit(2);
}

const outDir = path.join(process.env.RUNNER_TEMP || process.env.TEMP || '/tmp', 'hang', leg);
fs.mkdirSync(outDir, { recursive: true });
const summaryFile = process.env.GITHUB_STEP_SUMMARY;

function ps(script) {
  const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', maxBuffer: 64 << 20 });
  return (r.stdout || '') + (r.stderr || '');
}

function processList() {
  if (WIN) {
    const out = ps(
      'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CreationDate,CommandLine | ConvertTo-Json -Compress',
    );
    try {
      const j = JSON.parse(out);
      return (Array.isArray(j) ? j : [j]).map((p) => ({
        pid: p.ProcessId,
        ppid: p.ParentProcessId,
        name: p.Name,
        created: p.CreationDate,
        cmd: p.CommandLine,
      }));
    } catch {
      return [];
    }
  }
  const r = spawnSync('ps', ['-eo', 'pid=,ppid=,comm=,args='], { encoding: 'utf8' });
  return r.stdout
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const m = l.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/);
      return m && { pid: +m[1], ppid: +m[2], name: m[3], cmd: m[4] };
    })
    .filter(Boolean);
}

function descendants(list, root) {
  const out = new Set([root]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const p of list) {
      if (out.has(p.ppid) && !out.has(p.pid)) {
        out.add(p.pid);
        grew = true;
      }
    }
  }
  return out;
}

function printTree(list, ids, parent, depth, seen = new Set()) {
  for (const p of list.filter((q) => q.ppid === parent && ids.has(q.pid) && !seen.has(q.pid))) {
    seen.add(p.pid);
    console.log(`${'  '.repeat(depth)}${p.name} pid=${p.pid} ppid=${p.ppid} created=${p.created || ''} cmd=${p.cmd}`);
    printTree(list, ids, p.pid, depth + 1, seen);
  }
}

function killAll(rootPid, ids) {
  for (const pid of ids) {
    if (WIN) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    else
      try {
        process.kill(pid, 'SIGKILL');
      } catch {}
  }
}

function disableDefender() {
  console.log('::group::Defender before');
  console.log(ps('Get-MpComputerStatus | Select-Object AMServiceEnabled,RealTimeProtectionEnabled,IsTamperProtected,AntivirusEnabled | Format-List | Out-String'));
  console.log('::endgroup::');
  if (!cfg.defenderOff) return 'not requested';
  console.log(ps('try { Set-MpPreference -DisableRealtimeMonitoring $true; "Set-MpPreference ok" } catch { "Set-MpPreference FAILED: $_" }'));
  const after = ps(
    '$s = Get-MpComputerStatus; "RealTimeProtectionEnabled=$($s.RealTimeProtectionEnabled) IsTamperProtected=$($s.IsTamperProtected) DisableRealtimeMonitoring=$((Get-MpPreference).DisableRealtimeMonitoring)"',
  ).trim();
  console.log('Defender after: ' + after);
  return after;
}

function runRound(i) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const env = { ...process.env, NX_DAEMON: 'false', NX_SKIP_NX_CACHE: 'true', ...(cfg.env || {}) };
    // stdin NUL: run through cmd so the redirect applies to the whole command.
    const cmd = cfg.stdinNul && WIN ? `${cfg.cmd} < NUL` : cfg.cmd;
    const child = spawn(cmd, { shell: true, env, stdio: 'inherit' });
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      const list = processList();
      const ids = descendants(list, child.pid);
      const snap = { leg, round: i, elapsedMs: Date.now() - t0, rootPid: child.pid, processes: list.filter((p) => ids.has(p.pid)) };
      fs.writeFileSync(path.join(outDir, `hang-round-${i}.json`), JSON.stringify(snap, null, 2));
      fs.writeFileSync(path.join(outDir, `hang-round-${i}-all.json`), JSON.stringify(list));
      console.log(`::group::HANG leg=${leg} round=${i}: process tree under pid ${child.pid}`);
      printTree(list, ids, list.find((p) => p.pid === child.pid)?.ppid ?? 0, 0);
      console.log('::endgroup::');
      killAll(child.pid, ids);
      done = true;
      resolve({ i, result: 'HANG', ms: Date.now() - t0 });
    }, TIMEOUT_MS);
    child.on('exit', (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ i, result: code === 0 ? 'ok' : `fail(${code})`, ms: Date.now() - t0 });
    });
    child.on('error', (e) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ i, result: `fail(${e.message})`, ms: Date.now() - t0 });
    });
  });
}

(async () => {
  console.log(`leg=${leg} arm=${arm} rounds=${ROUNDS} timeout=${TIMEOUT_MS}ms`);
  console.log(`cmd: ${cfg.cmd}${cfg.env ? '  env: ' + JSON.stringify(cfg.env) : ''}${cfg.stdinNul ? '  (stdin=NUL)' : ''}`);
  const defender = WIN ? disableDefender() : 'n/a';
  const results = [];
  for (let i = 1; i <= ROUNDS; i++) {
    const r = await runRound(i);
    results.push(r);
    console.log(`ROUND leg=${leg} n=${i} result=${r.result} ms=${r.ms}`);
    // Stop early only if the setup is broken (every one of the first 5 rounds failed).
    if (i === 5 && results.every((x) => x.result.startsWith('fail'))) {
      console.log('first 5 rounds all failed: setup is broken, stopping');
      break;
    }
  }
  const hangs = results.filter((r) => r.result === 'HANG').map((r) => r.i);
  const fails = results.filter((r) => r.result.startsWith('fail')).length;
  const oks = results.filter((r) => r.result === 'ok');
  const line = `RESULT leg=${leg} arm=${arm} rounds=${results.length} ok=${oks.length} hangs=${hangs.length} fails=${fails} hang_rounds=[${hangs.join(',')}] median_ok_ms=${oks.map((r) => r.ms).sort((a, b) => a - b)[oks.length >> 1] ?? 'n/a'} defender=${JSON.stringify(defender)}`;
  console.log(line);
  fs.writeFileSync(path.join(outDir, 'result.txt'), line + '\n');
  if (summaryFile) fs.appendFileSync(summaryFile, `\`${line}\`\n`);
  process.exit(oks.length + hangs.length === 0 ? 1 : 0);
})();
