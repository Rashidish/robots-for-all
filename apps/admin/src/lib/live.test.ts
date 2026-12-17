import { describe, expect, it } from 'vitest';
import {
  checkState,
  coachState,
  namesOf,
  reasonOk,
  sortReports,
  type CoachRow,
  type OpenedLog,
  type ReportRow
} from './live';

const coach = (over: Partial<CoachRow> = {}): CoachRow => ({
  user_id: 'u1',
  display_name: 'Thabo',
  applied_at: '2026-12-01T10:00:00Z',
  verified_at: null,
  revoked_at: null,
  checks_done: 2,
  checks_needed: 6,
  verified: false,
  ...over
});

describe('live coaches and reports (LS-7b)', () => {
  it('says where each coach stands', () => {
    expect(coachState(coach())).toBe('waiting');
    expect(coachState(coach({ checks_done: 6 }))).toBe('ready');
    expect(coachState(coach({ verified_at: 'x', verified: true }))).toBe('verified');
    expect(coachState(coach({ verified_at: 'x', verified: false }))).toBe('lapsed');
    expect(coachState(coach({ revoked_at: 'x', verified: false }))).toBe('stopped');
  });

  it('marks a check missing, done or run out', () => {
    const c = { kind: 'k', about: 'a', required: true, recorded_at: null };
    expect(checkState({ ...c, done_on: null, expires_on: null }, '2026-12-16')).toBe('missing');
    expect(checkState({ ...c, done_on: '2026-01-01', expires_on: null }, '2026-12-16')).toBe(
      'done'
    );
    expect(
      checkState({ ...c, done_on: '2025-01-01', expires_on: '2026-01-01' }, '2026-12-16')
    ).toBe('expired');
  });

  it('puts safety reports first, then the oldest', () => {
    const r = (id: number, kind: ReportRow['kind'], created_at: string): ReportRow => ({
      id,
      session_id: 's',
      title: 't',
      starts_at: '',
      host_name: null,
      kind,
      body: null,
      status: 'open',
      outcome: null,
      created_at,
      closed_at: null
    });
    const sorted = sortReports([
      r(1, 'technical', '2026-12-01'),
      r(2, 'safety', '2026-12-03'),
      r(3, 'behaviour', '2026-11-30'),
      r(4, 'safety', '2026-12-02')
    ]);
    expect(sorted.map((x) => x.id)).toEqual([4, 2, 3, 1]);
  });

  it('turns identities into names in an opened log, and checks the reason', () => {
    const log: OpenedLog = {
      session: null,
      people: [
        {
          identity: 'abc',
          role: 'learner',
          status: 'admitted',
          name: 'Thandi R',
          joined_at: '',
          left_at: null
        }
      ],
      log: [],
      questions: [],
      reports: []
    };
    const name = namesOf(log);
    expect(name('abc')).toBe('Thandi R (learner)');
    expect(name('zzz')).toBe('zzz');
    expect(name(null)).toBe('');
    expect(reasonOk('short')).toBe(false);
    expect(reasonOk('A parent asked about report 3')).toBe(true);
    expect(reasonOk('x'.repeat(301))).toBe(false);
  });
});
