// A team's slot notices by email (EV-ME-c2): the words, the links, and the job that sends them.
import { describe, expect, it } from 'vitest';
import en from '../../../content/i18n/en.json';
import { type Env, sendSlotMail, words } from './handler';
import { type SlotMailDue, slotEmail } from './slot-mail';

const C = '0f7a1c3e-1111-4222-8333-444455556666';
const AT = '2026-12-24T07:00:00Z';
const w = (k: string) => words('en', k);
const due = (note: object, nickname: string | null = null): SlotMailDue => ({
  id: 'm1',
  email: 'sam@example.org',
  body: JSON.stringify({ c: C, name: 'Ants', school: 'Sunrise', table: 2, at: AT, ...note }),
  nickname,
  language: 'en'
});

describe('slot notice emails (EV-ME-c2)', () => {
  it('writes the day-before notice with the times worked out', () => {
    const mail = slotEmail(
      due({ n: 'day_before', staff: false, arrive: 45, inspect: 20 }, 'Ant-kid'),
      'https://robotsforall.org.za/',
      w
    );
    expect(mail?.subject).toBe('Ants at the event tomorrow');
    const text = mail?.text ?? '';
    expect(text.startsWith('Ant-kid\n\nTomorrow, Thursday')).toBe(true);
    expect(text).toContain('runs first at table 2, planned for 09:00.');
    expect(text).toContain('Please arrive by 08:15.');
    expect(text).toContain('Robot inspection is at 08:40.');
    expect(text).toContain(en.parent_slot_pass_parent);
    expect(text).toContain(`https://robotsforall.org.za/competitions/follow/?c=${C}`);
    expect(text).toContain(en.parent_slot_email_footer);
  });

  it('links a teacher to the passes, and names a waiting team by its school', () => {
    const day = slotEmail(due({ n: 'day_before', staff: true, arrive: 30 }), 'https://x.test', w);
    expect(day?.text).toContain('https://x.test/competitions/passes/');
    expect(day?.text).not.toContain('Robot inspection');
    const next = slotEmail(
      due({ n: 'next', staff: true, run: 1, name: null }),
      'https://x.test',
      w
    );
    expect(next?.subject).toBe('Team from Sunrise at the event: your slot');
    expect(next?.text.split('\n\n')[0]).toBe(
      'Team from Sunrise is next: run 1 at table 2, planned for 09:00.'
    );
  });

  it('refuses a note it cannot read', () => {
    expect(slotEmail({ ...due({}), body: 'Robot Day' }, 'https://x.test', w)).toBeNull();
    expect(slotEmail(due({ n: 'run' }), 'https://x.test', w)).toBeNull();
  });

  it('sends each fresh notice and marks it sent; an unreadable one is marked and skipped', async () => {
    const env: Env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_KEY: 'service' };
    const marked: unknown[] = [];
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/event_slot_mail_due'))
        return Response.json([
          due({ n: 'on_deck', staff: true, run: 1 }),
          { ...due({}), id: 'm2', body: 'not a note' }
        ]);
      marked.push(JSON.parse(String(init?.body)));
      return new Response('', { status: 200 });
    }) as typeof fetch;
    const sent: string[] = [];
    const n = await sendSlotMail(env, {
      fetch: fetcher,
      email: async (m) => {
        sent.push(`${m.to}: ${m.subject}`);
        return { ok: true, providerId: 'p1' };
      }
    });
    expect(n).toBe(1);
    expect(sent).toEqual(['sam@example.org: Ants at the event: your slot']);
    expect(marked).toEqual([{ p_id: 'm1' }, { p_id: 'm2' }]);
  });
});
