import * as fs from 'fs-extra';
import * as os from 'os';
import * as path from 'path';

import FileBuffer from './filebuff';

test('file buffer', async () => {
  const fb = new FileBuffer('hello.source');
  fb.write('hello');
  fb.write('\n');
  fb.write('world');

  // save the file
  const tempdir = await fs.mkdtemp(path.join(os.tmpdir(), 'test-file-buffer'));
  await fb.save(tempdir);

  // verify the contents was as expected
  const data = (await fs.readFile(path.join(tempdir, fb.filePath))).toString();
  expect(data).toBe('hello\nworld');
});

describe('path traversal', () => {
  /**
   * Creates `<tmp>/sandbox/out` and returns both, so that a traversing write
   * can be observed landing in `sandbox` (next to `out`) without the test ever
   * writing outside of the temporary directory.
   */
  async function makeOutDir() {
    const sandbox = await fs.mkdtemp(
      path.join(os.tmpdir(), 'test-file-buffer-traversal'),
    );
    const outDir = path.join(sandbox, 'out');
    await fs.mkdirs(outDir);
    return { sandbox, outDir };
  }

  /**
   * Note that a naive `relative(parent, child).startsWith('..')` is *not* a
   * containment check: it also rejects contained paths whose first segment
   * merely begins with two dots, such as `..rc`. The separator matters.
   */
  function isInside(parent: string, child: string) {
    const rel = path.relative(parent, child);
    return (
      rel !== '' &&
      rel !== '..' &&
      !rel.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(rel)
    );
  }

  /**
   * Every field below is copied out of a `.jsii` assembly, which is attacker
   * controlled when pacmak runs against a third-party package. None of them is
   * validated as an identifier before it becomes a path segment, so the
   * containment check in `save()` is the last line of defence.
   *
   * See P600344389.
   */
  const payloads: Array<[description: string, filePath: string]> = [
    ['go type name', `greeter/${'../'.repeat(6)}PWNED.go`],
    ['dotnet packageId', `${'../'.repeat(6)}PWNED/AssemblyInfo.cs`],
    ['dotnet type name', `Greeter/Greeter/Greet/${'../'.repeat(6)}PWNED.cs`],
    ['python bin key', `src/greeter/bin/${'../'.repeat(6)}PWNED`],
    ['parent directory', '../PWNED'],
    ['bare parent directory', '..'],
    ['the root directory itself', ''],
  ];

  test.each(payloads)(
    'rejects a %s that escapes the output directory',
    async (_description, filePath) => {
      const { outDir } = await makeOutDir();

      const fb = new FileBuffer(filePath);
      fb.write('PWNED');

      await expect(fb.save(outDir)).rejects.toThrow(/outside of/);
    },
  );

  test('does not create any file or directory when it rejects', async () => {
    const { sandbox, outDir } = await makeOutDir();

    // Pre-existing file a traversing write would clobber, one level above outDir.
    const victim = path.join(sandbox, 'VICTIM.txt');
    await fs.writeFile(victim, 'original');

    const fb = new FileBuffer('out/../../VICTIM.txt');
    fb.write('PWNED');

    await expect(fb.save(outDir)).rejects.toThrow(/outside of/);

    // The write must be refused before `mkdirs` runs, so neither the contents
    // nor any stray parent directory may change.
    expect((await fs.readFile(victim)).toString()).toBe('original');
    expect(await fs.readdir(outDir)).toEqual([]);
    expect((await fs.readdir(sandbox)).sort()).toEqual(['VICTIM.txt', 'out']);
  });

  test('names the offending path and the output directory in the error', async () => {
    const { outDir } = await makeOutDir();

    const fb = new FileBuffer('../PWNED.go');
    fb.write('PWNED');

    const error = await fb.save(outDir).then(
      () => undefined,
      (e: Error) => e,
    );

    expect(error).toBeDefined();
    expect(error!.message).toContain('../PWNED.go');
    expect(error!.message).toContain(outDir);
  });

  test.each([
    ['a plain file name', 'hello.source'],
    ['a nested file', path.join('a', 'b', 'c.source')],
    ['an explicitly relative path', './hello.source'],
    ['a path that normalises back inside', path.join('a', '..', 'b.source')],
    // A leading `..` is only traversal when followed by a separator — a file
    // genuinely named `..rc` must still be writable.
    ['a name beginning with two dots', '..rc'],
    ['a directory beginning with two dots', path.join('..rc', 'x.source')],
  ])('still writes %s', async (_description, filePath) => {
    const { sandbox, outDir } = await makeOutDir();

    const fb = new FileBuffer(filePath);
    fb.write('hello');

    const written = await fb.save(outDir);

    expect(written).toBe(path.join(outDir, filePath));
    expect((await fs.readFile(written)).toString()).toBe('hello');
    // Belt and braces: whatever was written is genuinely under outDir.
    expect(isInside(outDir, written)).toBe(true);
    expect(await fs.readdir(sandbox)).toEqual(['out']);
  });

  test('contains an absolute file path inside the output directory', async () => {
    const { sandbox, outDir } = await makeOutDir();

    // `path.join` discards the leading separator rather than escaping, so an
    // absolute path is contained rather than rejected. Pinned so that a future
    // change to the guard cannot start treating it as an escape (or an escape
    // as containment) unnoticed.
    const fb = new FileBuffer(path.join(path.sep, 'etc', 'passwd'));
    fb.write('hello');

    const written = await fb.save(outDir);

    expect(written).toBe(path.join(outDir, 'etc', 'passwd'));
    expect(await fs.readdir(sandbox)).toEqual(['out']);
  });
});
