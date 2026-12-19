import { describe, expect, it } from 'vitest';
import { allBadges, badgeArt, badgeProblems, liveBadges } from './badges';
import { tryItChallenges } from '../tryit/load';

const lessons = [
  { id: 'p1-lever-01', phase: 1, mechanism: 'lever' },
  { id: 'p1-lever-02', phase: 1, mechanism: 'lever' },
  { id: 'p1-crank-01', phase: 1, mechanism: 'crank' },
  { id: 'p1-cam-01', phase: 1, mechanism: 'cam' },
  { id: 'p1-gear-01', phase: 1, mechanism: 'gear' },
  { id: 'p1-wheel-01', phase: 1, mechanism: 'wheel and axle' },
  { id: 'p2-motor-01', phase: 2, mechanism: 'motor' },
  { id: 'p2-display-01', phase: 2, mechanism: 'display' },
  { id: 'p2-button-01', phase: 2, mechanism: 'buttons' },
  { id: 'p2-python-01', phase: 2, mechanism: 'display', stage: 1 },
  { id: 'p2-python-05', phase: 2, mechanism: 'light', stage: 2 },
  { id: 'p2-python-09', phase: 2, mechanism: 'loops', stage: 3 },
  { id: 'p3-python-01', phase: 3, mechanism: 'sensor-control', stage: 4 },
  // The Lookout activities (cyber CY-d2a)
  { id: 'p2-chain-01', phase: 2, mechanism: 'radio' },
  { id: 'p2-codekeeper-01', phase: 2, mechanism: 'radio' },
  { id: 'p2-whosent-01', phase: 2, mechanism: 'radio' },
  { id: 'p2-redflag-01', phase: 2, mechanism: 'radio' },
  { id: 'p2-beacon-01', phase: 2, mechanism: 'radio' },
  { id: 'p2-challenge-01', phase: 2, mechanism: 'radio' },
  { id: 'p2-pause-01', phase: 2, mechanism: 'radio' },
  { id: 'p2-readend-01', phase: 2, mechanism: 'radio' },
  { id: 'p2-heartbeat-01', phase: 2, mechanism: 'radio' },
  { id: 'p2-callback-01', phase: 2, mechanism: 'radio' },
  { id: 'p2-lookalike-01', phase: 2, mechanism: 'radio' },
  { id: 'p2-double-01', phase: 2, mechanism: 'radio' },
  { id: 'p2-cheap-01', phase: 2, mechanism: 'radio' },
  { id: 'p2-lockbox-01', phase: 2, mechanism: 'radio' },
  // Board care first (board care BC-2): the Board Keeper badge
  { id: 'p2-care-01', phase: 2, mechanism: 'board-care' },
  // The AI badges (AI Lab AI-25)
  { id: 'p2-moves-01', phase: 2, mechanism: 'ai' },
  { id: 'p2-collar-01', phase: 2, mechanism: 'ai' },
  { id: 'p2-learner-01', phase: 2, mechanism: 'ai' }
];

describe('badge content (M5 FR-17)', () => {
  it('every badge file is right, with its picture and words', () => {
    expect(
      badgeProblems(lessons, [], { all: tryItChallenges(true), live: tryItChallenges(false) })
    ).toEqual([]);
    expect(allBadges().length).toBeGreaterThanOrEqual(5);
  });

  it('badge pictures carry no words', () => {
    for (const b of allBadges()) expect(badgeArt(b.id)).not.toMatch(/<text[\s>]/);
  });

  it('only published badges go live; drafts show in the preview', () => {
    const drafts = allBadges().filter((b) => b.status !== 'published').length;
    expect(liveBadges(true).length - liveBadges(false).length).toBe(drafts);
  });
});
