// Every video folder in content/videos passes the checks, and each video's `bytes` is its real
// size (board-care spec OV-2), so the "Watch a … MB" button never understates the data.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { videoProblems } from './check';

const root = join(import.meta.dirname, '../../../../content/videos');
const ids = existsSync(root)
  ? readdirSync(root).filter((n) => statSync(join(root, n)).isDirectory())
  : [];

describe('content/videos', () => {
  it('has a README describing the format', () => {
    expect(existsSync(join(root, 'README.md'))).toBe(true);
  });

  for (const id of ids) {
    it(`${id} passes the checks and states its real size`, () => {
      const folder = readdirSync(join(root, id));
      const spec = JSON.parse(readFileSync(join(root, id, 'video.json'), 'utf8')) as {
        file: string;
        bytes: number;
      };
      expect(videoProblems(id, spec, folder)).toEqual([]);
      expect(statSync(join(root, id, spec.file)).size).toBe(spec.bytes);
    });
  }
});
