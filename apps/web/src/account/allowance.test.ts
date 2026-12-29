// Allowances AL-c: the database's refusals read as which allowance ran out, and every sentence the
// reader expects is still in the migrations (a reworded refusal would lose its buttons).
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../../../content/i18n/en.json';
import { ALLOWANCES, allowanceRefusal, refusalWords } from './allowance';

const dir = new URL('../../../../packages/db/migrations/', import.meta.url);
const sql = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .map((f) => readFileSync(new URL(f, dir), 'utf8'))
  .join('\n');

describe('allowance refusals (AL-c)', () => {
  it('reads each refusal the database makes', () => {
    const says = (unit: string, n = 1) =>
      allowanceRefusal(
        `your school or club's allowance is ${n} ${unit}: ask your admin about more, or ask a sponsor`
      );
    expect(says('teacher')).toEqual({
      allowance: 'accounts.teachers_per_organisation',
      n: 1,
      grade: null
    });
    expect(says('grades', 2)?.allowance).toBe('accounts.grades_per_organisation');
    expect(says('teacher per grade')?.allowance).toBe('accounts.teachers_per_grade');
    expect(says('classes per teacher', 3)).toMatchObject({
      allowance: 'accounts.classes_per_teacher',
      n: 3
    });
    expect(says('learners', 40)).toMatchObject({
      allowance: 'accounts.learners_per_organisation',
      n: 40
    });
    expect(
      allowanceRefusal(
        'this class is full: its allowance is 40 learners; ask your admin about more, or ask a sponsor'
      )
    ).toEqual({ allowance: 'accounts.learners_per_class', n: 40, grade: null });
    expect(
      allowanceRefusal(
        "your school's allowance doesn't include grades 5-6: ask your admin about more, or ask a sponsor"
      )
    ).toEqual({ allowance: 'allowance.grades', n: null, grade: '5-6' });
  });

  it('leaves every other message alone, the term rule included', () => {
    expect(allowanceRefusal('only an owner sees these')).toBeNull();
    expect(
      allowanceRefusal(
        'your class can move to another grade at the start of a term: the next term starts on 12 January 2027'
      )
    ).toBeNull();
    expect(
      allowanceRefusal("your school or club's allowance is 2 owls: ask your admin about more")
    ).toBeNull();
  });

  it("matches the migrations' sentences", () => {
    expect(sql).toContain(
      "'your school or club''s allowance is % %: ask your admin about more, or ask a sponsor'"
    );
    expect(sql).toContain(
      "'this class is full: its allowance is % learners; ask your admin about more, or ask a sponsor'"
    );
    expect(sql).toContain(
      "'your school''s allowance doesn''t include grades %: ask your admin about more, or ask a sponsor'"
    );
    for (const [one, many] of [
      ['grade', 'grades'],
      ['teacher', 'teachers'],
      ['teacher per grade', 'teachers per grade'],
      ['class per teacher', 'classes per teacher'],
      ['learner', 'learners']
    ])
      expect(sql).toContain(`allowance_refuse(v_n, '${one}', '${many}')`);
  });

  it('has the words for every allowance, with its value', () => {
    const t = (key: string) => (en as Record<string, string>)[key] ?? key;
    for (const allowance of ALLOWANCES) {
      const words = refusalWords({ allowance, n: 3, grade: '5-6' }, t);
      expect(words, allowance).not.toMatch(/^account_allowance_|[{}]/);
    }
    expect(
      refusalWords({ allowance: 'accounts.learners_per_class', n: 40, grade: null }, t)
    ).toContain('40');
  });
});
