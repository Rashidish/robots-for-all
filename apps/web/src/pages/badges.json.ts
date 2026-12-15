// What the badge rules need (M5 step 7): the live badges and their rules, the lessons they count
// (id, phase, mechanism) and each answer sheet's number of boxes. The certificate service reads
// this to award badges (7b), so it awards only what the site shows. The Try it challenges and
// their topics come too, for Machines badges (machines spec TI-14).
import type { APIRoute } from 'astro';
import { audienceOf } from '../../../../packages/badges/src/badge';
import { liveBadges } from '../lessons/badges';
import { getLessons, lessonFacts, showDrafts } from '../lessons/load';
import { sheetBoxes, type SheetSummary } from '../lessons/answers';
import past from '../../../../content/sheets/codes.json';
import { tryItChallenges } from '../tryit/load';

export const GET: APIRoute = async () => {
  const lessons = await getLessons();
  const boxes = Object.fromEntries(
    Object.entries(past as Record<string, SheetSummary>).map(([code, s]) => [code, sheetBoxes(s)])
  );
  return new Response(
    JSON.stringify({
      // Parent badges are awarded by the database (migration 0067), never from answer sheets.
      badges: liveBadges(showDrafts)
        .filter((b) => audienceOf(b) === 'learner')
        .map((b) => ({ id: b.id, rule: b.rule })),
      lessons: lessons.map((l) => lessonFacts(l)),
      // The Try it challenges Machines badges count (TI-14).
      challenges: tryItChallenges(showDrafts),
      boxes
    }),
    { headers: { 'content-type': 'application/json' } }
  );
};
