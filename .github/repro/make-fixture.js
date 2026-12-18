// Builds a tiny yarn 4 workspace with two packages whose `test` script is the real jsii diff-test.
// usage: node make-fixture.js <jsii checkout> <dest>
const fs = require('fs');
const path = require('path');
const [src, dest] = process.argv.slice(2);
const w = (p, s) => { fs.mkdirSync(path.dirname(path.join(dest, p)), { recursive: true }); fs.writeFileSync(path.join(dest, p), s); };
const j = (o) => JSON.stringify(o, null, 2) + '\n';

w('package.json', j({ name: 'fx', private: true, packageManager: 'yarn@4.13.0', workspaces: ['tools/*', 'packages/*'], devDependencies: { nx: '24.1.1' } }));
w('.yarnrc.yml', 'nodeLinker: node-modules\n');
w('nx.json', '{}\n');
w('.gitignore', 'node_modules\n.nx\n');
w('tools/build-tools/package.json', j({ name: '@fx/build-tools', version: '1.0.0', bin: { 'diff-test': 'bin/diff-test.bin' }, dependencies: { chalk: '^4.1.2', diff: '^5.2.2' } }));
fs.mkdirSync(path.join(dest, 'tools/build-tools/bin'), { recursive: true });
fs.copyFileSync(path.join(src, 'tools/jsii-build-tools/bin/diff-test.bin'), path.join(dest, 'tools/build-tools/bin/diff-test.bin'));
fs.chmodSync(path.join(dest, 'tools/build-tools/bin/diff-test.bin'), 0o755);
const asm = fs.readFileSync(path.join(src, 'packages/@scope/jsii-calc-base/test/assembly.jsii'));
for (const n of ['pkg-a', 'pkg-b']) {
  w(`packages/${n}/package.json`, j({ name: `@fx/${n}`, version: '1.0.0', scripts: { test: 'diff-test test/assembly.jsii .jsii' }, devDependencies: { '@fx/build-tools': '*' } }));
  fs.mkdirSync(path.join(dest, `packages/${n}/test`), { recursive: true });
  fs.writeFileSync(path.join(dest, `packages/${n}/test/assembly.jsii`), asm);
  fs.writeFileSync(path.join(dest, `packages/${n}/.jsii`), asm);
}
