// BT-27: Build together voice reports emailed to the safeguarding address an owner set.
import { describe, expect, it } from 'vitest';
import { type Env, sendRoomReportMail } from './handler';
import { type RoomReportDue, roomReportEmail } from './room-report';

const env: Env = {
  SUPABASE_URL: 'https://db.test',
  SUPABASE_SERVICE_KEY: 'service',
  SITE_URL: 'https://robotsforall.org.za'
};

const row: RoomReportDue = {
  id: 'r1',
  email: 'safeguarding@example.org',
  reported_at: '2026-12-22T08:00:00Z',
  circle_kind: 'class',
  organisation: 'Sizwe\r\nBcc: x@evil.test Primary',
  reported_by: 'learner',
  parents_told: 3
};

describe('voice report emails (BT-27)', () => {
  it('says when, where and who in plain text, with no name and a back-office link', () => {
    const m = roomReportEmail(row, 'https://admin.robotsforall.org.za/');
    expect(m.subject).toBe('Build together voice report: Sizwe Bcc: x@evil.test Primary');
    expect(m.subject).not.toMatch(/[\r\n]/);
    expect(m.text).toContain(
      'A learner reported a problem in a class room of Sizwe Bcc: x@evil.test Primary on 2026-12-22 10:00 (South Africa).'
    );
    expect(m.text).toContain('3 parents of the children in the room were told in their inbox.');
    expect(m.text).toContain('Nothing was recorded');
    expect(m.text).toContain('https://admin.robotsforall.org.za/build-together/');
    expect(m.text).not.toContain('\r');
  });

  it('words one parent and no parents plainly', () => {
    expect(roomReportEmail({ ...row, parents_told: 1 }, 'https://a.test').text).toContain(
      'The parent of the child in the room was told'
    );
    expect(
      roomReportEmail(
        { ...row, parents_told: 0, reported_by: 'adult', circle_kind: 'staff' },
        'https://a.test'
      ).text
    ).toMatch(/An adult reported a problem in a staff room[\s\S]*No parents were told/);
  });

  it('marks a report mailed only once the email went', async () => {
    const calls: { fn: string; body: unknown }[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      const fn = String(url).split('/rpc/')[1] ?? '';
      calls.push({ fn, body: JSON.parse(String(init?.body ?? '{}')) });
      return new Response(fn === 'room_report_mail_due' ? JSON.stringify([row]) : '', {
        status: 200
      });
    }) as typeof globalThis.fetch;
    const failed = await sendRoomReportMail(env, {
      fetch,
      email: () => Promise.resolve({ ok: false, error: 'down', final: false })
    });
    expect(failed).toBe(0);
    expect(calls.map((c) => c.fn)).toEqual(['room_report_mail_due']);
    const sent: string[] = [];
    const n = await sendRoomReportMail(env, {
      fetch,
      email: (m) => {
        sent.push(m.to);
        return Promise.resolve({ ok: true, providerId: null });
      }
    });
    expect(n).toBe(1);
    expect(sent).toEqual(['safeguarding@example.org']);
    expect(calls.at(-1)).toEqual({ fn: 'room_report_mailed', body: { p_id: 'r1' } });
  });
});
