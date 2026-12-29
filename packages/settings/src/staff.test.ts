// Staff kit SK-1: the staff file the public site builds Hello pages from.
import { describe, expect, it } from 'vitest';
import file from '../../../content/site/staff.json';
import { checkStaffFile, initials, RESERVED_SLUGS, type StaffPage } from './staff';

const page: StaffPage = {
  slug: 'rashid',
  first_name: 'Rashid',
  surname: 'Ishmail',
  role: 'Founder',
  work_email: 'info@robotsforall.org.za',
  work_phone: null,
  status: 'active'
};
const problems = (p: Partial<StaffPage> & Record<string, unknown>, more: StaffPage[] = []) =>
  checkStaffFile({ pages: [{ ...page, ...p }, ...more] }).map((x) => x.problem);

describe('staff file (SK-1)', () => {
  it('the published file is good, and its first page is Rashid at /rashid with no phone', () => {
    expect(checkStaffFile(file)).toEqual([]);
    expect(file.pages[0]).toEqual(page);
  });

  it('takes E.164 South African phones only', () => {
    expect(problems({ work_phone: '+27821234567' })).toEqual([]);
    for (const bad of ['0821234567', '+27 82 123 4567', '+2782123456', '+4420712345678', ''])
      expect(problems({ work_phone: bad })).toHaveLength(1);
  });

  it('checks the address, names, role, email and status', () => {
    expect(problems({ slug: 'Rashid' })).toHaveLength(1);
    expect(problems({ slug: 'rashid-2' })).toHaveLength(1);
    expect(problems({ slug: 'mary-jane' })).toEqual([]);
    expect(problems({}, [page])).toEqual(['slug "rashid" is used twice']);
    expect(problems({ first_name: ' Rashid' })).toHaveLength(1);
    expect(problems({ role: '' })).toHaveLength(1);
    expect(problems({ work_email: 'not an email' })).toHaveLength(1);
    expect(problems({ status: 'gone' as never })).toHaveLength(1);
    expect(problems({ photo: 'x.jpg' })).toEqual(['unknown field "photo"']);
    expect(checkStaffFile(null)).toHaveLength(1);
  });

  it('keeps the reserved list free of repeats', () => {
    expect(new Set(RESERVED_SLUGS).size).toBe(RESERVED_SLUGS.length);
  });

  it('makes the initials circle as the kit shows it ("Ri")', () => {
    expect(initials(page)).toBe('Ri');
    expect(initials({ first_name: 'thandi', surname: 'Mokoena' })).toBe('Tm');
  });
});
