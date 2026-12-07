import { describe, expect, it } from 'vitest';
import { summaryCards } from './home';

const all = {
  review: '/lessons/',
  events: '/competitions/',
  switches: '/legal-switches/',
  helper: '/helper/'
};
const owner = {
  waiting_review: 3,
  events_this_month: 2,
  legal_switches_on: 1,
  legal_switches_total: 4,
  ai_spend_cents: 123456,
  ai_budget_cents: 500000
};

describe('back-office summary cards', () => {
  it('shows the four cards to an owner', () => {
    const lines = summaryCards(owner, all).map((c) => `${c.label}: ${c.value}`);
    expect(lines.slice(0, 3)).toEqual([
      'Waiting for review: 3',
      'Legal switches on: 1 of 4',
      'Events this month: 2'
    ]);
    expect(lines[3]).toMatch(/^AI spend this month: R1\s?235 of R5\s?000$/);
  });

  it('leaves out what the database withheld or this person cannot open', () => {
    const editor = {
      ...owner,
      legal_switches_on: null,
      legal_switches_total: null,
      ai_spend_cents: null,
      ai_budget_cents: null
    };
    expect(summaryCards(editor, all).map((c) => c.label)).toEqual([
      'Waiting for review',
      'Events this month'
    ]);
    expect(
      summaryCards(owner, {
        review: null,
        events: null,
        switches: '/legal-switches/',
        helper: null
      }).map((c) => c.label)
    ).toEqual(['Legal switches on']);
    expect(summaryCards(null, all)).toEqual([]);
  });
});
