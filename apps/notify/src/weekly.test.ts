// The weekly question chooser and the daily job (parent engagement PE-2, PE-5, PE-6).
import { describe, expect, it } from 'vitest';
import {
  type Env,
  queueLiveReminders,
  queueSlotNotes,
  queueTeamNotes,
  sendDue,
  writeWeek
} from './handler';
import { bandOf, type DueChild, type HomeWords, questionFor, questionsFor, quiet } from './weekly';

const words: HomeWords = {
  lessons: {
    'p1-crank-01': {
      grades: [3, 4],
      next: 'p1-cam-01',
      q: { en: 'What did the crank do?', zu: 'Yini?' }
    },
    'p1-cam-01': { grades: [3, 4], next: null, q: { en: 'What did the cam lift?' } },
    'p1-gear-01': { grades: [3, 4], next: null, q: { en: 'Which way did the gear turn?' } }
  },
  national: [
    {
      week: '2027-W02',
      band: '3-4',
      question: { en: 'Where do you see wheels at home?' },
      lesson: null
    }
  ]
};
const child = (extra: Partial<DueChild> = {}): DueChild => ({
  week: '2027-W02',
  user_id: 'u1',
  learner_id: 'l1',
  grade: 4,
  language: 'en',
  class_id: 'c1',
  class_language: 'en',
  lesson: null,
  off: false,
  recent_lesson: null,
  last_lesson: null,
  ...extra
});

describe('choosing the question (PE-2)', () => {
  it('the teacher’s choice, then this week’s lesson, then the next lesson, then the national one', () => {
    expect(
      questionFor(child({ lesson: 'p1-gear-01', recent_lesson: 'p1-crank-01' }), words)
    ).toMatchObject({
      lesson: 'p1-gear-01',
      rank: 0
    });
    expect(questionFor(child({ recent_lesson: 'p1-crank-01' }), words)).toMatchObject({
      lesson: 'p1-crank-01',
      body: 'What did the crank do?',
      rank: 0
    });
    expect(questionFor(child({ last_lesson: 'p1-crank-01' }), words)).toMatchObject({
      lesson: 'p1-cam-01',
      rank: 1
    });
    expect(questionFor(child({ last_lesson: 'p1-cam-01' }), words)).toMatchObject({
      lesson: null,
      body: 'Where do you see wheels at home?',
      rank: 2
    });
    expect(questionFor(child({ class_id: null }), words)?.rank).toBe(2);
  });

  it('in the child’s language when the lesson has it, else English', () => {
    expect(
      questionFor(child({ recent_lesson: 'p1-crank-01', language: 'zu' }), words)
    ).toMatchObject({
      body: 'Yini?',
      language: 'zu'
    });
    expect(
      questionFor(child({ recent_lesson: 'p1-gear-01', language: 'zu' }), words)
    ).toMatchObject({
      language: 'en'
    });
  });

  it('a week or school switched off, a withdrawn lesson or no national question asks nothing', () => {
    expect(questionFor(child({ off: true, recent_lesson: 'p1-crank-01' }), words)).toBeNull();
    expect(questionFor(child({ class_id: null, grade: 8 }), words)).toBeNull();
    // A lesson no longer on the site falls back to the national question.
    expect(questionFor(child({ recent_lesson: 'p1-gone-01' }), words)?.rank).toBe(2);
  });

  it('one question per parent, the class’s recent lesson first (PE-5)', () => {
    const qs = questionsFor(
      [
        child({ learner_id: 'a', class_id: null }),
        child({ learner_id: 'b', last_lesson: 'p1-crank-01' }),
        child({ learner_id: 'c', recent_lesson: 'p1-gear-01' }),
        child({ user_id: 'u2', learner_id: 'd', off: true })
      ],
      words
    );
    expect(qs.map((q) => [q.user, q.learner, q.lesson])).toEqual([['u1', 'c', 'p1-gear-01']]);
  });

  it('bands and quiet hours', () => {
    expect([0, 2, 3, 6, 9, 12].map(bandOf)).toEqual(['R-2', 'R-2', '3-4', '5-6', '7-9', '10-12']);
    expect(quiet(new Date('2027-01-16T15:00:00Z'))).toBe(false); // 17:00
    expect(quiet(new Date('2027-01-16T17:00:00Z'))).toBe(true); // 19:00
    expect(quiet(new Date('2027-01-16T04:59:00Z'))).toBe(true); // 06:59
    expect(quiet(new Date('2027-01-16T05:00:00Z'))).toBe(false); // 07:00
  });
});

describe('the daily job', () => {
  const env: Env = {
    SUPABASE_URL: 'https://db.test',
    SUPABASE_SERVICE_KEY: 'service',
    SITE_URL: 'https://robotsforall.org.za'
  };
  it('reads the site’s words, asks who is due and writes one question each', async () => {
    const calls: { url: string; body: unknown }[] = [];
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body: unknown = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ url, body });
      if (url === 'https://robotsforall.org.za/home-questions.json') return Response.json(words);
      if (url.endsWith('/rpc/home_due'))
        return Response.json([
          child({ recent_lesson: 'p1-crank-01' }),
          child({ user_id: 'u2', off: true })
        ]);
      if (url.endsWith('/rpc/write_home_question')) return Response.json(true);
      return Response.json([]);
    }) as typeof fetch;
    const now = new Date('2027-01-16T15:00:00Z');
    expect(await writeWeek(env, { fetch: fetcher }, now)).toBe(1);
    expect(calls.find((c) => c.url.endsWith('/rpc/write_home_question'))?.body).toEqual({
      p_user: 'u1',
      p_learner: 'l1',
      p_lesson: 'p1-crank-01',
      p_body: 'What did the crank do?',
      p_language: 'en',
      p_now: '2027-01-16T15:00:00.000Z'
    });
  });

  it('sends nothing in quiet hours', async () => {
    const calls: string[] = [];
    const fetcher = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return Response.json([]);
    }) as typeof fetch;
    expect(await sendDue(env, { fetch: fetcher }, 50, new Date('2027-01-16T20:00:00Z'))).toBe(0);
    // Only the settings were read: nothing was taken from the queue.
    expect(calls).toEqual(['https://db.test/rest/v1/rpc/notify_config']);
  });
});

describe('live help session reminders (LS-7c2)', () => {
  it('asks the database to write the reminders that are due', async () => {
    const env: Env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_KEY: 'service' };
    const urls: string[] = [];
    const fetcher = (async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return new Response('4', { status: 200 });
    }) as typeof fetch;
    expect(await queueLiveReminders(env, { fetch: fetcher })).toBe(4);
    expect(urls).toEqual(['https://db.test/rest/v1/rpc/live_queue_reminders']);
  });
});

describe('followed teams (EV-FO-b2)', () => {
  it('asks the database to write the notes that are due', async () => {
    const env: Env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_KEY: 'service' };
    const urls: string[] = [];
    const fetcher = (async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return new Response('2', { status: 200 });
    }) as typeof fetch;
    expect(await queueTeamNotes(env, { fetch: fetcher })).toBe(2);
    expect(urls).toEqual(['https://db.test/rest/v1/rpc/event_team_queue_notes']);
  });
});

describe("a team's slot notices to its adults (EV-ME-c1)", () => {
  it('asks the database to write the notices that are due', async () => {
    const env: Env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_KEY: 'service' };
    const urls: string[] = [];
    const fetcher = (async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return new Response('3', { status: 200 });
    }) as typeof fetch;
    expect(await queueSlotNotes(env, { fetch: fetcher })).toBe(3);
    expect(urls).toEqual(['https://db.test/rest/v1/rpc/event_slot_queue_notes']);
  });
});
