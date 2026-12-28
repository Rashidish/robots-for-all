// The Nuggets a teacher's *Where my class is stuck* panel names (nuggets NG-d2, NG-6): each
// counted Nugget's title and its three goals in words, in the order of the Nuggets list. Machines
// Nuggets are left out: their Try it keeps stars, not tries (NG-d1). Empty while Nuggets are off.
import type { APIRoute } from 'astro';
import { m } from '../i18n';
import { nuggetsShown } from '../site';
import { getLabNuggets, getNuggets, getQuizNuggets, nuggetWord } from '../nuggets/load';

export const GET: APIRoute = () => {
  const nuggets = nuggetsShown()
    ? [
        ...getNuggets().map((n) => ({
          id: n.id,
          title: nuggetWord(n.id, 'title'),
          goals: [m.nuggets_works(), m.nuggets_short({ n: String(n.short) }), m.nuggets_every_map()]
        })),
        ...getLabNuggets().map((n) => ({
          id: n.id,
          title: nuggetWord(n.id, 'title'),
          goals: [
            m.nuggets_works(),
            m.nuggets_short_wires({ n: String(n.short) }),
            m.nuggets_tidy()
          ]
        })),
        ...getQuizNuggets().map((n) => ({
          id: n.id,
          title: nuggetWord(n.id, 'title'),
          goals: [m.nuggets_quiz_all_right(), m.nuggets_quiz_first_go(), m.nuggets_quiz_mixed()]
        }))
      ]
    : [];
  return new Response(JSON.stringify({ nuggets }), {
    headers: { 'content-type': 'application/json' }
  });
};
