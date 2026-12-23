import * as path from 'path';

import { JsiiFault } from './errors';

/**
 * Resolves the path of the `script` entry declared in the `bin` field of a
 * package's `package.json`.
 *
 * @param packageDir the directory the package is installed in.
 * @param bin        the `bin` field of the package's `package.json`.
 * @param script     the name of the script to resolve.
 *
 * @throws JsiiFault if `script` is not declared in `bin`, or if it resolves to
 *         a path outside of `packageDir`.
 */
export function resolveBinScript(
  packageDir: string,
  bin: unknown,
  script: string,
): string {
  const scriptPath =
    typeof bin === 'object' &&
    bin != null &&
    Object.prototype.hasOwnProperty.call(bin, script)
      ? (bin as Record<string, unknown>)[script]
      : undefined;

  if (typeof scriptPath !== 'string' || scriptPath === '') {
    throw new JsiiFault(`Script with name ${script} was not defined.`);
  }

  const command = path.join(packageDir, scriptPath);

  const relative = path.relative(packageDir, command);
  if (
    relative === '' ||
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw new JsiiFault(
      `Script with name ${script} resolves outside of the package directory: ${JSON.stringify(scriptPath)}`,
    );
  }

  return command;
}

/**
 * The command, arguments and environment that start a bin script with the
 * node binary running this kernel, placed first on `PATH`.
 *
 * Windows cannot start a script file itself: `CreateProcess` fails with
 * "%1 is not a valid Win32 application" and `cmd.exe` ignores the shebang,
 * so there the script is passed to node. Windows also separates `PATH`
 * entries with `;`, and usually spells the variable `Path`.
 *
 * @param script   the path of the script, from `resolveBinScript`.
 * @param args     the arguments to pass to the script.
 * @param env      the environment to start the script with.
 * @param execPath the node binary to start the script with.
 * @param platform the platform the script runs on.
 */
export function binScriptCommand(
  script: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  execPath: string = process.execPath,
  platform: NodeJS.Platform = process.platform,
): { command: string; args: string[]; env: Record<string, string> } {
  const windows = platform === 'win32';
  const paths = windows ? path.win32 : path.posix;
  const isPath = (name: string) =>
    windows ? name.toUpperCase() === 'PATH' : name === 'PATH';

  const scriptEnv: Record<string, string> = {};
  let searchPath: string | undefined;
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) continue;
    if (isPath(name)) {
      searchPath ??= value;
    } else {
      scriptEnv[name] = value;
    }
  }
  // Make sure "this" node is ahead of $PATH just in case
  const nodeDir = paths.dirname(execPath);
  scriptEnv.PATH = searchPath
    ? `${nodeDir}${paths.delimiter}${searchPath}`
    : nodeDir;

  return windows
    ? { command: execPath, args: [script, ...args], env: scriptEnv }
    : { command: script, args: [...args], env: scriptEnv };
}
