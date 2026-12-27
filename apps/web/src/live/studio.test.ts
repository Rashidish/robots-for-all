import { describe, expect, it } from 'vitest';
import {
  admit,
  dataUse,
  inviteCohost,
  namesByIdentity,
  uncohost,
  mic,
  remove,
  scheduleArgs,
  sortPeople,
  studioError,
  type Person,
  type ScheduleForm
} from './studio';

const CLASS = '11111111-2222-4333-8444-555555555555';
const NOW = Date.parse('2027-03-01T08:00:00Z');
const form = (over: Partial<ScheduleForm> = {}): ScheduleForm => ({
  title: '  Gears   help ',
  lessons: 'p1-gear-01, p2-motor-01',
  grade: '5',
  date: '2027-03-02',
  time: '14:30',
  duration: '45',
  max: '30',
  audience: 'class',
  place: CLASS,
  ...over
});

describe('the schedule form (FR-1)', () => {
  it('builds the database call from a good form', () => {
    const r = scheduleArgs(form(), NOW);
    expect(r).toMatchObject({
      ok: true,
      args: {
        p_title: 'Gears help',
        p_lessons: ['p1-gear-01', 'p2-motor-01'],
        p_grade: 5,
        p_duration: 45,
        p_max: 30,
        p_audience: 'class',
        p_class: CLASS,
        p_org: null,
        p_view_choice: true,
        p_adaptive: true
      }
    });
    if (r.ok) expect(r.args.p_starts_at).toBe(new Date('2027-03-02T14:30').toISOString());
  });

  it('takes Grade R, no grade, no lessons, and everyone without a place', () => {
    const r = scheduleArgs(form({ grade: 'R', lessons: '', audience: 'public', place: '' }), NOW);
    expect(r).toMatchObject({
      ok: true,
      args: { p_grade: 0, p_lessons: [], p_class: null, p_org: null }
    });
    expect(scheduleArgs(form({ grade: '' }), NOW)).toMatchObject({ args: { p_grade: null } });
  });

  it('names the field that is wrong', () => {
    const wrong = (over: Partial<ScheduleForm>) => {
      const r = scheduleArgs(form(over), NOW);
      return r.ok ? null : r.field;
    };
    expect(wrong({ title: 'Hi' })).toBe('title');
    expect(wrong({ lessons: 'p1 p2 p3 p4 p5 p6' })).toBe('lessons');
    expect(wrong({ lessons: 'Not a lesson!' })).toBe('lessons');
    expect(wrong({ grade: '13' })).toBe('grade');
    expect(wrong({ date: 'tomorrow' })).toBe('date');
    expect(wrong({ date: '2027-02-01' })).toBe('time');
    expect(wrong({ duration: '10' })).toBe('duration');
    expect(wrong({ max: '0' })).toBe('max');
    expect(wrong({ place: '' })).toBe('place');
    expect(wrong({ audience: 'organisation', place: 'x' })).toBe('place');
  });
});

describe('the studio lists', () => {
  const p = (over: Partial<Person>): Person => ({
    identity: 'a',
    role: 'learner',
    status: 'admitted',
    name: 'Bongi',
    joined_at: '2027-03-02T14:00:00Z',
    ...over
  });
  it('splits waiting, learners in and the adults watching, first come first', () => {
    const lists = sortPeople([
      p({ identity: 'w2', status: 'waiting', joined_at: '2027-03-02T14:02:00Z' }),
      p({ identity: 'w1', status: 'waiting', joined_at: '2027-03-02T14:01:00Z' }),
      p({ identity: 'l1' }),
      p({ identity: 'c', role: 'coach' }),
      p({ identity: 'o', role: 'observer' }),
      p({ identity: 'h', role: 'cohost' }),
      p({ identity: 'gone', status: 'removed' }),
      p({ identity: 'left', status: 'left' })
    ]);
    expect(lists.waiting.map((x) => x.identity)).toEqual(['w1', 'w2']);
    expect(lists.learners.map((x) => x.identity)).toEqual(['l1']);
    expect(lists.adults.map((x) => x.identity)).toEqual(['o', 'h']);
  });
});

describe('the studio calls', () => {
  const capture = () => {
    const calls: { url: string; auth: string; body: unknown }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      calls.push({
        url,
        auth: new Headers(init.headers).get('authorization') ?? '',
        body: JSON.parse(String(init.body))
      });
      return new Response('1', { status: 200 });
    }) as typeof fetch;
    return { calls, f };
  };
  it('goes to /db/ for the database and /live/api/ for the media server, as the person', async () => {
    const { calls, f } = capture();
    await admit(f, 'tok', 's1', null);
    await remove(f, 'tok', 's1', 'abc');
    await mic(f, 'tok', 's1', null, false);
    expect(calls).toEqual([
      {
        url: '/db/rest/v1/rpc/live_admit',
        auth: 'Bearer tok',
        body: { p_session: 's1', p_identities: null }
      },
      { url: '/live/api/remove', auth: 'Bearer tok', body: { session: 's1', identity: 'abc' } },
      {
        url: '/live/api/mic',
        auth: 'Bearer tok',
        body: { session: 's1', identity: null, on: false }
      }
    ]);
  });

  it('says offline when the network fails, and words refusals', async () => {
    const f = (async () => {
      throw new Error('down');
    }) as unknown as typeof fetch;
    expect(await admit(f, 't', 's', null)).toEqual({ ok: false, error: 'offline' });
    expect(studioError('offline')).toBe('live_offline');
    expect(studioError("live sessions: you can't host for these learners")).toBe(
      'live_studio_cant_host'
    );
    expect(studioError('live sessions: the live server is full at that time')).toBe(
      'live_studio_server_full'
    );
    expect(studioError('live sessions: at most 12 learners in one session here')).toBe(
      'live_studio_too_many'
    );
    expect(studioError('live sessions: sessions here are at most 60 minutes')).toBe(
      'live_studio_too_long'
    );
    expect(
      studioError(
        'live sessions: your school or club already has 2 sessions at that time, the most it may run at once'
      )
    ).toBe('live_studio_at_once');
    expect(studioError('The session has ended')).toBe('live_ended');
    expect(studioError('something else')).toBe('live_problem');
  });
});

describe('co-hosts, names and the data meter (LS-4c)', () => {
  it('asks the session service to take the co-host role back', async () => {
    const calls: { url: string; body: unknown }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ media: true }), { status: 200 });
    }) as typeof fetch;
    const r = await uncohost(f, 'tok', 'sess', 'user-1');
    expect(r).toEqual({ ok: true, value: { media: true } });
    expect(calls).toEqual([
      { url: '/live/api/uncohost', body: { session: 'sess', user: 'user-1' } }
    ]);
    await inviteCohost(f, 'tok', 'sess', 'user-2');
    expect(calls[1]).toEqual({
      url: '/db/rest/v1/rpc/live_control',
      body: { p_session: 'sess', p_action: 'cohost', p_user: 'user-2' }
    });
  });

  it('matches names to identities only through learner ids, skipping the rest', () => {
    expect(
      namesByIdentity(
        [
          { identity: 'aaa', learner_id: 'l1' },
          { identity: 'bbb', learner_id: 'l2' }
        ],
        [
          { learner: 'l1', name: 'Thandi R.' },
          { learner: 'l9', name: 'Other P.' }
        ]
      )
    ).toEqual({ aaa: 'Thandi R.' });
  });

  it('estimates what each learner has downloaded so far and the rate', () => {
    const start = Date.parse('2026-12-16T10:00:00Z');
    const none = dataUse({ viewChoice: true, adaptive: true }, ['Face'], 'Face', start, start);
    expect(none.standard).toBe(0);
    const half = dataUse(
      { viewChoice: true, adaptive: true },
      ['Face'],
      'Face',
      start,
      start + 30 * 60_000
    );
    expect(half.standard).toBe(half.per30);
    expect(half.dataSaver).toBeLessThan(half.standard);
    expect(half.per30).toBeGreaterThan(0);
    // Two cameras cost more than one.
    const two = dataUse(
      { viewChoice: true, adaptive: true },
      ['Face', 'Desk'],
      'Face',
      start,
      start
    );
    expect(two.per30).toBeGreaterThanOrEqual(half.per30);
  });

  it('says why names cannot be shown', () => {
    expect(studioError('recent sign-in needed')).toBe('live_studio_names_signin');
    expect(studioError('names can be shown once the school or club is verified')).toBe(
      'live_studio_names_unverified'
    );
  });
});
