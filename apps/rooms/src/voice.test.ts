// Build together voice in the rooms service (build together spec BT-B2): tokens only while the
// database allows, minutes added, voice ended for everyone on Report, a change or the cap.
import { describe, expect, it } from 'vitest';
import { Room } from './room';
import { Voice, type VoiceEnv, type VoiceOut, voiceIdentity, voiceRoomName } from './voice';

const ROOM = '11111111-1111-4111-8111-111111111111';
const env: VoiceEnv = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_SERVICE_KEY: 'service',
  ROOM_KEY: 'a-long-room-key-for-tests',
  LIVEKIT_URL: 'wss://media.example',
  LIVEKIT_API_KEY: 'key',
  LIVEKIT_API_SECRET: 'secret-secret-secret-secret-secret'
};

function setUp(
  answers: Record<string, unknown>[],
  over: Partial<VoiceEnv> = {},
  asks: string[] = []
) {
  let clock = 1_000_000;
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const out: { to: string; m: VoiceOut }[] = [];
  const fetchFake = (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    calls.push({ url, body });
    if (url.endsWith('/room_voice_ask')) {
      return new Response(JSON.stringify({ state: asks.shift() ?? 'waiting' }), { status: 200 });
    }
    if (url.endsWith('/room_voice_check')) {
      const a = answers.shift() ?? { allowed: true, why: null, max_minutes: 30, used_minutes: 0 };
      return new Response(JSON.stringify(a), { status: 200 });
    }
    return new Response(
      url.endsWith('/room_voice_used') || url.endsWith('/room_voice_minute') ? '1' : '',
      { status: 200 }
    );
  }) as typeof fetch;
  const voice = new Voice({ ...env, ...over }, { fetch: fetchFake, now: () => clock }, ROOM, {
    send: (to, m) => out.push({ to, m }),
    broadcast: (m) => out.push({ to: '*', m })
  });
  return {
    voice,
    calls,
    out,
    tick: (ms: number) => {
      clock += ms;
    }
  };
}
const adults = { learners: [], adults: ['ann', 'ben'] };

describe('Build together voice (BT-B2)', () => {
  it('gives a microphone-only token for the room only when the database allows', async () => {
    const s = setUp([{ allowed: true, why: null, max_minutes: 30, used_minutes: 4 }]);
    await s.voice.ask('ann', adults);
    const check = s.calls.find((c) => c.url.endsWith('/room_voice_check'));
    expect(check?.body).toEqual({ p_room: ROOM, p_learners: [], p_adults: ['ann', 'ben'] });
    const token = s.out.find((o) => o.m.t === 'voice_token');
    expect(token?.to).toBe('ann');
    if (token?.m.t !== 'voice_token') throw new Error('no token');
    expect(token.m.minutesLeft).toBe(26);
    expect(token.m.identity).toBe(await voiceIdentity(env.ROOM_KEY, ROOM, 'ann'));
    expect(token.m.identity).not.toContain('ann');
    const [, payload] = token.m.token.split('.');
    const claims = JSON.parse(atob((payload ?? '').replace(/-/g, '+').replace(/_/g, '/'))) as {
      video: { room: string; canPublishSources: string[]; canPublishData: boolean };
      name: string;
    };
    expect(claims.video).toMatchObject({
      room: voiceRoomName(ROOM),
      canPublishSources: ['microphone'],
      canPublishData: false
    });
    expect(claims.name).toBe('');
    expect(s.out.at(-1)).toEqual({
      to: '*',
      m: { t: 'voice_on', minutesLeft: 26, identities: { ann: token.m.identity }, children: false }
    });
    expect(s.voice.on).toBe(true);
  });

  it('refuses with the database’s reason; no media server, no voice', async () => {
    const s = setUp([{ allowed: false, why: 'children', max_minutes: 30, used_minutes: 0 }]);
    await s.voice.ask('ann', { learners: ['kid'], adults: ['ann'] });
    expect(s.out).toEqual([{ to: 'ann', m: { t: 'voice_off', why: 'children' } }]);
    expect(s.voice.on).toBe(false);

    const none = setUp([], { LIVEKIT_URL: '' });
    await none.voice.ask('ann', adults);
    expect(none.out).toEqual([{ to: 'ann', m: { t: 'voice_off', why: 'unavailable' } }]);
    expect(none.calls).toEqual([]);
  });

  it('adds a minute a minute and stops at the cap, deleting the media room', async () => {
    const s = setUp([
      { allowed: true, why: null, max_minutes: 2, used_minutes: 0 },
      { allowed: true, why: null, max_minutes: 2, used_minutes: 1 },
      { allowed: false, why: 'time', max_minutes: 2, used_minutes: 2 }
    ]);
    await s.voice.ask('ann', adults);
    s.tick(30_000);
    await s.voice.tick(adults);
    expect(s.calls.filter((c) => c.url.endsWith('/room_voice_used'))).toHaveLength(0);
    s.tick(30_000);
    await s.voice.tick(adults);
    s.tick(60_000);
    await s.voice.tick(adults);
    expect(s.calls.filter((c) => c.url.endsWith('/room_voice_used'))).toHaveLength(2);
    expect(s.out.at(-1)).toEqual({ to: '*', m: { t: 'voice_off', why: 'time' } });
    expect(s.calls.at(-1)?.url).toBe('https://media.example/twirp/livekit.RoomService/DeleteRoom');
    expect(s.calls.at(-1)?.body).toEqual({ room: voiceRoomName(ROOM) });
    // Asking again after the cap: refused without asking the database.
    const before = s.calls.length;
    await s.voice.ask('ben', adults);
    expect(s.calls.length).toBe(before);
    expect(s.out.at(-1)).toEqual({ to: 'ben', m: { t: 'voice_off', why: 'time' } });
  });

  it("children's voice: the sign on every phone, each child's minutes, the teacher's reasons (BT-C2)", async () => {
    const kids = { learners: ['kim', 'lee'], adults: ['tess'] };
    const s = setUp([
      { allowed: true, why: null, max_minutes: 30, used_minutes: 0, children: true },
      { allowed: true, why: null, max_minutes: 30, used_minutes: 1, children: true },
      { allowed: false, why: 'child_time', max_minutes: 30, used_minutes: 2, children: false }
    ]);
    await s.voice.ask('kim', kids);
    expect(s.out.at(-1)?.m).toMatchObject({ t: 'voice_on', children: true });
    s.tick(60_000);
    await s.voice.tick(kids);
    const minute = s.calls.filter((c) => c.url.endsWith('/room_voice_minute'));
    expect(minute).toHaveLength(1);
    expect(minute[0]?.body).toEqual({ p_room: ROOM, p_learners: ['kim', 'lee'] });
    expect(s.calls.filter((c) => c.url.endsWith('/room_voice_used'))).toHaveLength(0);
    s.tick(60_000);
    await s.voice.tick(kids);
    expect(s.out.at(-1)).toEqual({ to: '*', m: { t: 'voice_off', why: 'child_time' } });
    // A child's day is not the room's: another group may still ask (the database decides).
    await s.voice.ask('lee', { learners: ['lee'], adults: ['tess'] });
    expect(s.out.at(-2)?.m).toMatchObject({ t: 'voice_token' });
    // The teacher's and the parent's reasons reach the phone as they are.
    for (const why of ['teacher', 'consent'] as const) {
      const t = setUp([{ allowed: false, why, max_minutes: 30, used_minutes: 0 }]);
      await t.voice.ask('kim', kids);
      expect(t.out).toEqual([{ to: 'kim', m: { t: 'voice_off', why } }]);
    }
  });

  it('children’s rooms: only approved children talk; others ask their own parent (BT-D3)', async () => {
    const kids = { learners: ['kim', 'lee'], adults: ['tess'] };
    const ok = (approved: string[]) => ({
      allowed: true,
      why: null,
      max_minutes: 30,
      used_minutes: 0,
      children: true,
      approved
    });
    const s = setUp([ok([]), ok([]), ok([]), ok(['kim']), ok(['kim'])], {}, ['waiting', 'no']);
    // Lee isn't approved: the ask goes to her parent, and she hears where it stands.
    await s.voice.ask('lee', kids);
    expect(s.calls.find((c) => c.url.endsWith('/room_voice_ask'))?.body).toEqual({
      p_room: ROOM,
      p_learner: 'lee'
    });
    expect(s.out).toEqual([{ to: 'lee', m: { t: 'voice_wait', state: 'waiting' } }]);
    await s.voice.ask('lee', kids);
    expect(s.out.at(-1)).toEqual({ to: 'lee', m: { t: 'voice_wait', state: 'no' } });
    // The teacher never talks in a children's room.
    await s.voice.ask('tess', kids);
    expect(s.out.at(-1)).toEqual({ to: 'tess', m: { t: 'voice_off', why: 'adult' } });
    expect(s.voice.on).toBe(false);
    // Kim's parent said yes: she gets a token; Lee still builds with picture messages.
    await s.voice.ask('kim', kids);
    expect(s.out.find((o) => o.m.t === 'voice_token')?.to).toBe('kim');
    expect(s.voice.on).toBe(true);
    // Kim's minutes for today run out: she stops, the media server drops her, voice ends.
    const t = setUp([ok(['kim']), ok([])]);
    await t.voice.ask('kim', kids);
    t.tick(60_000);
    await t.voice.tick(kids);
    expect(t.out).toContainEqual({ to: 'kim', m: { t: 'voice_off', why: 'child_time' } });
    expect(t.calls.some((c) => c.url.endsWith('/RemoveParticipant'))).toBe(true);
    expect(t.voice.on).toBe(false);
  });

  it('a parent listens, muted, only while their child is in the room (BT-25)', async () => {
    const ok = {
      allowed: true,
      why: null,
      max_minutes: 30,
      used_minutes: 0,
      children: true,
      approved: ['kim']
    };
    const s = setUp([ok, ok, ok]);
    const here = { learners: ['kim', 'lee'], adults: [] };
    expect(await s.voice.listen({ user: 'pat', children: ['zed'] }, here)).toEqual({
      ok: false,
      why: 'not_here'
    });
    const r = await s.voice.listen({ user: 'pat', children: ['kim'] }, here);
    if (!r.ok) throw new Error('no token');
    const [, payload] = r.token.split('.');
    const claims = JSON.parse(atob((payload ?? '').replace(/-/g, '+').replace(/_/g, '/'))) as {
      video: { canPublish: boolean; hidden?: boolean; canSubscribe: boolean };
    };
    expect(claims.video.canPublish).toBe(false);
    expect(claims.video.canSubscribe).toBe(true);
    expect(r.identity).not.toContain('pat');
    expect(s.out).toEqual([{ to: '*', m: { t: 'listening', on: true } }]);
    expect(s.voice.listening).toBe(true);
    // Kim leaves: her parent stops listening, and every phone hears so.
    await s.voice.changed({ learners: ['lee'], adults: [] }, 'kim');
    expect(s.out.at(-1)).toEqual({ to: '*', m: { t: 'listening', on: false } });
    expect(s.calls.some((c) => c.url.endsWith('/RemoveParticipant'))).toBe(true);
    // Not in an adults' or family room (no approved list), and not without a media server.
    const f = setUp([{ allowed: true, why: null, max_minutes: 30, used_minutes: 0 }]);
    expect(await f.voice.listen({ user: 'pat', children: ['kim'] }, here)).toEqual({
      ok: false,
      why: 'off'
    });
    const n = setUp([], { LIVEKIT_URL: '' });
    expect(await n.voice.listen({ user: 'pat', children: ['kim'] }, here)).toEqual({
      ok: false,
      why: 'unavailable'
    });
  });

  it('someone joining who changes the answer ends voice for everyone', async () => {
    const s = setUp([
      { allowed: true, why: null, max_minutes: 30, used_minutes: 0 },
      { allowed: true, why: null, max_minutes: 30, used_minutes: 0 },
      { allowed: false, why: 'guardian', max_minutes: 30, used_minutes: 0 }
    ]);
    await s.voice.ask('mum', { learners: ['kid'], adults: ['mum'] });
    // A second parent of the same child: still on, and the newcomer hears that.
    await s.voice.changed({ learners: ['kid'], adults: ['mum', 'dad'] });
    expect(s.out.at(-1)?.m.t).toBe('voice_on');
    // Another family's adult: off at once.
    await s.voice.changed({ learners: ['kid'], adults: ['mum', 'dad', 'stranger'] });
    expect(s.out.at(-1)).toEqual({ to: '*', m: { t: 'voice_off', why: 'guardian' } });
    expect(s.voice.on).toBe(false);
  });

  it('Report logs who, ends voice for the rest of the room and never asks again', async () => {
    const s = setUp([{ allowed: true, why: null, max_minutes: 30, used_minutes: 0 }]);
    await s.voice.ask('ann', adults);
    await s.voice.report('ben', 'adult', { learners: ['kid'], adults: ['ann', 'ben'] });
    const report = s.calls.find((c) => c.url.endsWith('/room_voice_report'));
    // The children present go with it, so their parents are told (BT-27).
    expect(report?.body).toEqual({
      p_room: ROOM,
      p_learner: null,
      p_user: 'ben',
      p_present: ['kid']
    });
    expect(s.out.at(-1)).toEqual({ to: '*', m: { t: 'voice_off', why: 'reported' } });
    const before = s.calls.length;
    await s.voice.ask('ann', adults);
    expect(s.calls.length).toBe(before);
    expect(s.out.at(-1)).toEqual({ to: 'ann', m: { t: 'voice_off', why: 'reported' } });
  });

  it('the room passes voice asks and reports to the service', () => {
    const events: string[] = [];
    let clock = 5_000_000;
    const room = new Room(
      {
        send: () => undefined,
        close: () => undefined,
        voice: (event, from) => events.push(`${event}:${from.id}`)
      },
      () => clock,
      'staff'
    );
    room.join({ id: 'ann', kind: 'adult', name: 'Ann', avatar: 'robot', guardianOf: [] });
    room.join({ id: 'ben', kind: 'adult', name: 'Ben', avatar: 'robot', guardianOf: [] });
    room.message('ann', JSON.stringify({ t: 'voice' }));
    room.message('ann', JSON.stringify({ t: 'voice' })); // too soon: ignored
    clock += 1500;
    room.message('ben', JSON.stringify({ t: 'report' }));
    expect(events).toEqual(['ask:ann', 'report:ben']);
    expect(room.present()).toEqual({ learners: [], adults: ['ann', 'ben'] });
  });
});
