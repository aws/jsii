import * as path from 'path';

import { binScriptCommand, resolveBinScript } from './bin-script';

const packageDir = path.resolve('/install/node_modules/pkg');

test.each([
  ['bin/run', path.join(packageDir, 'bin', 'run')],
  ['./bin/run', path.join(packageDir, 'bin', 'run')],
  ['bin/../lib/cli.js', path.join(packageDir, 'lib', 'cli.js')],
  // npm treats absolute bin paths as relative to the package
  ['/bin/sh', path.join(packageDir, 'bin', 'sh')],
])('resolves %j inside the package directory', (scriptPath, expected) => {
  expect(resolveBinScript(packageDir, { cli: scriptPath }, 'cli')).toBe(
    expected,
  );
});

test.each([
  '..',
  '../other/bin/run',
  '../../../etc/passwd',
  'bin/../../escape',
  '.',
  './',
])('rejects %j, which does not resolve inside the package', (scriptPath) => {
  expect(() =>
    resolveBinScript(packageDir, { cli: scriptPath }, 'cli'),
  ).toThrow(/resolves outside of the package directory/);
});

test.each<[string, unknown, string]>([
  ['no bin field', undefined, 'cli'],
  ['null bin field', null, 'cli'],
  ['bin field as a string', 'bin/run', 'cli'],
  ['script not declared', { other: 'bin/run' }, 'cli'],
  ['inherited property', {}, 'toString'],
  ['non-string script path', { cli: 42 }, 'cli'],
  ['empty script path', { cli: '' }, 'cli'],
])('rejects %s', (_, bin, script) => {
  expect(() => resolveBinScript(packageDir, bin, script)).toThrow(
    `Script with name ${script} was not defined.`,
  );
});

describe('binScriptCommand', () => {
  test('runs the script itself on Linux and macOS', () => {
    expect(
      binScriptCommand(
        '/install/node_modules/pkg/bin/run',
        ['arg1', 'with space'],
        { HOME: '/home/user', PATH: '/usr/bin:/bin' },
        '/opt/node/bin/node',
        'linux',
      ),
    ).toEqual({
      command: '/install/node_modules/pkg/bin/run',
      args: ['arg1', 'with space'],
      env: { HOME: '/home/user', PATH: '/opt/node/bin:/usr/bin:/bin' },
    });
  });

  test('passes the script to node on Windows, with a ; separated PATH', () => {
    expect(
      binScriptCommand(
        'C:\\install\\node_modules\\pkg\\bin\\run',
        ['arg1', 'with space'],
        {
          USERPROFILE: 'C:\\Users\\user',
          Path: 'C:\\Windows\\system32;C:\\Windows',
        },
        'C:\\Program Files\\nodejs\\node.exe',
        'win32',
      ),
    ).toEqual({
      command: 'C:\\Program Files\\nodejs\\node.exe',
      args: ['C:\\install\\node_modules\\pkg\\bin\\run', 'arg1', 'with space'],
      env: {
        USERPROFILE: 'C:\\Users\\user',
        PATH: 'C:\\Program Files\\nodejs;C:\\Windows\\system32;C:\\Windows',
      },
    });
  });

  test('leaves out unset variables, and works without a PATH', () => {
    expect(
      binScriptCommand(
        '/pkg/bin/run',
        [],
        { UNSET: undefined },
        '/opt/node/bin/node',
        'darwin',
      ).env,
    ).toEqual({ PATH: '/opt/node/bin' });
  });
});
