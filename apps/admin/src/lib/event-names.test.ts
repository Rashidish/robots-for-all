import { describe, expect, it } from 'vitest';
import { levelsUpTo, type NameRequest, readDecision } from './event-names';

const req: NameRequest = {
  id: 'r1',
  status: 'asked',
  event: 'Club Championship',
  event_id: 'c1',
  official: false,
  organiser: 'Robot Club',
  justification: 'Prize-giving at the club championship.',
  places: ['results', 'certificates'],
  name_level: 'first_initial',
  days: 90,
  other_bodies: null,
  outside_sa: false,
  asked_at: '2026-12-20T08:00:00Z',
  decided_at: null,
  decision_reason: null,
  names_until: null,
  transfer_check: null,
  rules_link: null
};
const form = (fields: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of fields) f.append(k, v);
  return f;
};

describe('event names decision form (EN-3)', () => {
  it('offers only the level asked for and lower ones', () => {
    expect(levelsUpTo('first')).toEqual(['first']);
    expect(levelsUpTo('full')).toEqual(['first', 'first_initial', 'full']);
  });

  it('always needs a reason', () => {
    expect(readDecision(form([['decision', 'refuse']]), req)).toEqual({
      error: 'Give a reason for the decision.'
    });
    expect(
      readDecision(
        form([
          ['decision', 'refuse'],
          ['reason', 'Not needed']
        ]),
        req
      )
    ).toEqual({
      id: 'r1',
      approve: false,
      reason: 'Not needed',
      level: null,
      places: null,
      days: null
    });
  });

  it('approves within what was asked, never more', () => {
    const ok = readDecision(
      form([
        ['decision', 'approve'],
        ['reason', 'Real prize-giving'],
        ['level', 'first'],
        ['place', 'results'],
        ['place', 'big_screen'],
        ['days', '30']
      ]),
      req
    );
    expect(ok).toMatchObject({ approve: true, level: 'first', places: ['results'], days: 30 });
    const base: [string, string][] = [
      ['decision', 'approve'],
      ['reason', 'Real prize-giving'],
      ['place', 'results']
    ];
    expect(readDecision(form([...base, ['level', 'full']]), req)).toHaveProperty('error');
    expect(readDecision(form([...base, ['days', '120']]), req)).toHaveProperty('error');
    expect(
      readDecision(
        form([
          ['decision', 'approve'],
          ['reason', 'Real prize-giving']
        ]),
        req
      )
    ).toHaveProperty('error');
  });
});
