// The lessons a foundation can put in a programme (foundations FO-b1, FO-6 to FO-9): each live
// lesson's id, title, phase, grades and CAPS codes. The Foundation console reads it to name the
// lessons, show CAPS coverage against the CAPS reference, and flag a lesson that is no longer available (withdrawn or gone).
import type { APIRoute } from 'astro';
import { getLessons } from '../lessons/load';
import { hidden } from '../withdrawn';
import { CAPS_PHASES } from '../../../../packages/settings/src/caps-data';

export const GET: APIRoute = async () => {
  const lessons = (await getLessons()).filter((l) => !hidden('lesson', l.id));
  return new Response(
    JSON.stringify({
      lessons: lessons.map((l) => ({
        id: l.id,
        title: l.data.title,
        phase: l.data.phase,
        grades: l.data.grades,
        caps: l.data.caps
      })),
      // The CAPS reference (caps-reference CR-1): every code with its grades and summary.
      caps: CAPS_PHASES.flatMap((p) =>
        p.codes.map((c) => ({ code: c.code, grades: c.grades, summary: c.summary }))
      )
    }),
    { headers: { 'content-type': 'application/json' } }
  );
};
