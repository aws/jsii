// DEBUG ONLY (do not merge). Wraps `yarn test`. On Windows it timestamps every output line, logs when the
// test command exits, and runs scripts/debug-windows-watchdog.ps1 which dumps all processes if the tests
// stall. Elsewhere it just runs the command.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const command = process.argv[2];
if (process.platform !== 'win32') {
  spawn(command, { shell: true, stdio: 'inherit' }).on('exit', (c) => process.exit(c ?? 1));
  return;
}

const ts = () => new Date().toISOString().slice(11, 19);
const dir = path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'hang');
fs.mkdirSync(dir, { recursive: true });
const log = path.join(dir, 'test-output.log');
fs.writeFileSync(log, '');
const say = (line) => {
  const l = `[${ts()}] ${line}`;
  fs.appendFileSync(log, l + '\n');
  process.stdout.write(l + '\n');
};

say(`starting: ${command}`);
const startIso = new Date().toISOString();
const watchdog = spawn(
  'pwsh',
  ['-NoProfile', '-File', path.join(__dirname, 'debug-windows-watchdog.ps1'), '-Dir', dir, '-StartIso', startIso, '-KeepPid', String(process.pid)],
  { detached: true, stdio: 'ignore', windowsHide: true },
);
watchdog.on('exit', (c) => say(`watchdog exited with code ${c}`));
watchdog.on('error', (e) => say(`watchdog failed to start: ${e}`));
watchdog.unref();

const child = spawn(command, { shell: true, stdio: ['inherit', 'pipe', 'pipe'] });
for (const stream of [child.stdout, child.stderr]) {
  let rest = '';
  stream.setEncoding('utf8');
  stream.on('data', (d) => {
    const lines = (rest + d).split(/\r?\n/);
    rest = lines.pop();
    lines.forEach(say);
  });
  stream.on('end', () => rest && say(rest));
}
let code = 1;
child.on('exit', (c, sig) => {
  code = c ?? 1;
  say(`command exited with code ${c} signal ${sig}; waiting for its output pipes to close`);
});
child.on('close', () => {
  say('output pipes closed');
  fs.writeFileSync(path.join(dir, 'done'), '');
  const triggered = fs.existsSync(path.join(dir, 'triggered'));
  for (const f of ['progress.log', 'hang-dump.txt']) {
    const p = path.join(dir, f);
    if (fs.existsSync(p)) process.stdout.write(`::group::${f}\n${fs.readFileSync(p, 'utf8')}\n::endgroup::\n`);
  }
  process.exit(triggered ? 1 : code);
});
