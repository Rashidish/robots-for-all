import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FORMAL_STATEMENT_VERSION } from './formal';

const root = join(import.meta.dirname, '../../../..');

describe('the school compliance statement version (ASM-3a)', () => {
  it('matches the document', () => {
    const doc = readFileSync(join(root, 'docs/school-compliance-statement.md'), 'utf8');
    expect(doc).toMatch(
      new RegExp(`\\*\\*Version:\\*\\* ${FORMAL_STATEMENT_VERSION.replace('.', '\\.')}\\b`)
    );
  });

  it('matches the newest database version', () => {
    const dir = join(root, 'packages/db/migrations');
    const versions = readdirSync(dir)
      .sort()
      .flatMap((f) => {
        const m = /formal_statement_version\(\)[\s\S]*?select '([^']+)'/.exec(
          readFileSync(join(dir, f), 'utf8')
        );
        return m ? [m[1]] : [];
      });
    expect(versions.at(-1)).toBe(FORMAL_STATEMENT_VERSION);
  });
});
