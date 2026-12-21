import { SPEC_FILE_NAME } from '@jsii/spec';
import { promises as fs } from 'fs';
import { compileJsiiForTest } from 'jsii';
import { TypeSystem } from 'jsii-reflect';
import { RosettaTabletReader } from 'jsii-rosetta';
import { tmpdir } from 'os';
import { join } from 'path';

import Python from '../../../lib/targets/python';

// Characters that JSON.stringify escapes with a backslash
const DESCRIPTION =
  'A "quoted" word, a C:\\path\\name, a \\\\ pair, a\ttab and a\nsecond line';

test('setup.py reads back metadata that JSON escapes', async () => {
  const { assembly: spec } = compileJsiiForTest(
    'export class Foo { public bar() { return 1; } }',
  );

  const outDir = await fs.mkdtemp(join(tmpdir(), 'pacmak-python-'));
  try {
    const assemblyFile = join(outDir, SPEC_FILE_NAME);
    await fs.writeFile(
      assemblyFile,
      JSON.stringify({
        ...spec,
        description: DESCRIPTION,
        targets: { python: { distName: 'testpkg', module: 'testpkg' } },
      }),
    );
    const tarball = join(outDir, 'mock-tarball.tgz');
    await fs.writeFile(tarball, 'Mock Tarball');

    const assembly = await new TypeSystem().load(assemblyFile);
    const subject = new Python({
      arguments: {},
      assembly,
      packageDir: '',
      rosetta: new RosettaTabletReader(),
      runtimeTypeChecking: true,
      targetName: 'python',
    });
    await subject.generateCode(outDir, tarball);

    const setupPy = await fs.readFile(join(outDir, 'setup.py'), 'utf-8');
    const match = /json\.loads\(\s*r"""([\s\S]*?)"""\s*\)/.exec(setupPy);
    expect(match).not.toBeNull();
    expect(JSON.parse(match![1]).description).toBe(DESCRIPTION);
  } finally {
    await fs.rm(outDir, { recursive: true });
  }
});
