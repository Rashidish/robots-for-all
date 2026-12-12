// The export's zip writer (foundations FO-36), checked against the system's own unzip.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { crc32, zip } from './zip';

describe('zip', () => {
  it('works out the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('writes a zip that unzips to the same files', () => {
    const bytes = zip([
      { name: 'README.txt', data: 'Hello' },
      { name: 'lessons/f-abc/index.md', data: '---\ntitle: "Ukuhamba ★"\n---\n' },
      { name: 'lessons/f-abc/images/a.webp', data: new Uint8Array([0, 1, 2, 255]) }
    ]);
    const dir = mkdtempSync(join(tmpdir(), 'zip-'));
    const file = join(dir, 'x.zip');
    writeFileSync(file, bytes);
    let listing: string;
    try {
      listing = execFileSync('unzip', ['-l', file]).toString();
    } catch {
      // No unzip here: check the end record instead.
      const end = new DataView(bytes.buffer, bytes.length - 22);
      expect(end.getUint32(0, true)).toBe(0x06054b50);
      expect(end.getUint16(10, true)).toBe(3);
      return;
    }
    expect(listing).toContain('lessons/f-abc/index.md');
    expect(listing).toContain('3 files');
    expect(execFileSync('unzip', ['-p', file, 'README.txt']).toString()).toBe('Hello');
    expect(execFileSync('unzip', ['-t', file]).toString()).toContain('No errors');
  });
});
