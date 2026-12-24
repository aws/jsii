import { CodeMaker } from 'codemaker';
import { promises as fs } from 'fs';
import { compileJsiiForTest } from 'jsii';
import { Assembly, ClassType, TypeSystem } from 'jsii-reflect';
import { tmpdir } from 'os';
import { join } from 'path';

import { DotNetTypeResolver } from '../../../lib/targets/dotnet/dotnettyperesolver';
import { DotNetNameUtils } from '../../../lib/targets/dotnet/nameutils';
import { ParameterValidator } from '../../../lib/targets/dotnet/runtime-type-checking';

test('switch cases for object arrays come after the arrays they also match', async () => {
  const { assembly: spec } = compileJsiiForTest({
    'index.ts': `
      export class Subject {
        public static take(
          list: Array<boolean | number> | string[][] | string[] | Array<Array<boolean | number>>,
        ): number {
          return list.length;
        }
      }
    `,
  });
  const system = new TypeSystem();
  system.addAssembly(new Assembly(system, spec));
  const resolver = new DotNetTypeResolver(
    spec,
    (fqn) => system.findAssembly(fqn).spec,
    (fqn) => system.findFqn(fqn).spec,
    [],
  );
  const subject = system.findFqn(`${spec.name}.Subject`) as ClassType;

  const code = new CodeMaker();
  code.openFile('Subject.cs');
  ParameterValidator.forParameters(
    subject.allMethods[0].parameters,
    new DotNetNameUtils(),
    { noMangle: false },
  )!.emit(code, resolver);
  code.closeFile('Subject.cs');

  const outDir = await fs.mkdtemp(join(tmpdir(), 'pacmak-dotnet-'));
  try {
    await code.save(outDir);
    const source = await fs.readFile(join(outDir, 'Subject.cs'), 'utf-8');

    // Only the cases of the outermost switch, which is indented the least.
    const cases = [...source.matchAll(/^ {4}case (\S+) cast_/gm)].map(
      (match) => match[1],
    );
    expect(cases).toEqual(['string[][]', 'string[]', 'object[][]', 'object[]']);
  } finally {
    await fs.rm(outDir, { recursive: true, force: true });
  }
});
