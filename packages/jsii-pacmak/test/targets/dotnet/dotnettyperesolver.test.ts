import { Assembly, AssemblyTargets } from '@jsii/spec';

import { DotNetTypeResolver } from '../../../lib/targets/dotnet/dotnettyperesolver';

test.each<[string, AssemblyTargets | undefined]>([
  ['no targets', undefined],
  ['only other targets', { js: { npm: 'dependency' } }],
])('a dependency with %s is reported by name', (_, targets) => {
  const assembly = {
    name: 'consumer',
    dependencies: { dependency: '^1.2.3' },
    dependencyClosure: { dependency: { targets } },
  } as unknown as Assembly;
  const notCalled = () => {
    throw new Error('Unexpected call');
  };
  const resolver = new DotNetTypeResolver(assembly, notCalled, notCalled, []);

  expect(() => resolver.resolveNamespacesDependencies()).toThrow(
    'Assembly consumer depends on dependency, which does not declare a dotnet target',
  );
});
