import { createHash } from 'crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { digestFile, readFileChunks } from './digest-file';

let dir: string;
beforeAll(() => (dir = mkdtempSync(join(tmpdir(), 'jsii-digest-'))));
afterAll(() => rmSync(dir, { force: true, recursive: true }));

test.each([0, 1, 262_144, 262_145, 1_000_000])(
  'digests a file of %d bytes',
  (size) => {
    const content = Buffer.alloc(size);
    for (let i = 0; i < size; i++) {
      content[i] = i % 251;
    }
    const file = join(dir, `${size}.bin`);
    writeFileSync(file, content);

    const expected = createHash('sha256')
      .update(content)
      .update('\0name')
      .update('\0version')
      .digest();

    expect(digestFile(file, 'name', 'version')).toEqual(expected);
    expect(readFileChunks(file, () => undefined, 'name', 'version')).toEqual(
      expected,
    );
  },
);
