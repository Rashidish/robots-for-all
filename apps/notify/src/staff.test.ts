// Staff notices by email (IN-a3b, migration 0391): the running-low email and its sending.
import { describe, expect, it } from 'vitest';
import en from '../../../content/i18n/en.json';
import { type Env, sendStaffMail } from './handler';
import { type StaffMailDue, staffLowEmail } from './staff';

const row: StaffMailDue = {
  id: 7,
  email: 'admin@example.org',
  organisation: 'Sizwe Primary',
  item_kind: 'consumable',
  part: null,
  name: 'Glue sticks',
  place: 'Cupboard 2',
  quantity: 4,
  reorder_level: 5
};
const env = {
  SUPABASE_URL: 'https://db.example.org',
  SUPABASE_SERVICE_ROLE_KEY: 'k'
} as unknown as Env;

describe('the running-low email (IN-4a)', () => {
  it('says what is low, where, and how to stop', () => {
    const m = staffLowEmail(row, 'https://robotsforall.org.za/', en);
    expect(m.subject).toBe('Sizwe Primary: Glue sticks is running low');
    expect(m.text).toContain('Glue sticks (Cupboard 2): 4 left, reorder at 5.');
    expect(m.text).toContain('https://robotsforall.org.za/inventory/');
    expect(m.text).toContain('untick it on Your account: https://robotsforall.org.za/account/');
    expect(m.text).not.toMatch(/\{\w+\}/);
  });

  it('uses the catalogue name for a part and keeps typed words on one line', () => {
    const m = staffLowEmail(
      { ...row, name: null, part: 'zzz-unknown', place: 'Shelf\r\nBcc: x@y.z' },
      'https://robotsforall.org.za',
      en
    );
    expect(m.subject).toBe('Sizwe Primary: zzz-unknown is running low');
    expect(m.text).toContain('zzz-unknown (Shelf Bcc: x@y.z): 4 left');
    const named = staffLowEmail({ ...row, organisation: 'A\nB' }, 'https://x.org', en);
    expect(named.subject).toBe('A B: Glue sticks is running low');
  });

  it('marks an email sent only once it went', async () => {
    const calls: string[] = [];
    const fetch = (async (url: string) => {
      const fn = String(url).split('/rpc/')[1] ?? '';
      calls.push(fn);
      return new Response(fn === 'staff_mail_due' ? JSON.stringify([row]) : '{}', { status: 200 });
    }) as typeof globalThis.fetch;
    const down = await sendStaffMail(env, {
      fetch,
      email: () => Promise.resolve({ ok: false, error: 'down', final: false })
    });
    expect(down).toBe(0);
    expect(calls).toEqual(['staff_mail_due']);
    const sent: string[] = [];
    const n = await sendStaffMail(env, {
      fetch,
      email: (m) => {
        sent.push(m.to);
        return Promise.resolve({ ok: true, providerId: null });
      }
    });
    expect(n).toBe(1);
    expect(sent).toEqual(['admin@example.org']);
    expect(calls.slice(-1)).toEqual(['staff_mail_sent']);
  });
});
