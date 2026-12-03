// What a course certificate needs (teacher PD spec PD-7, TPD-2): each course the site shows, with
// its title, notional hours, modules and SACE endorsement. The certificate service reads this, so
// it prints only courses the site shows and asks the database about exactly these modules.
import type { APIRoute } from 'astro';
import { getCourses } from '../courses/load';

export const GET: APIRoute = async () =>
  new Response(
    JSON.stringify(
      (await getCourses()).map(({ course: c }) => ({
        id: c.id,
        title: c.title,
        hours: c.hours,
        modules: c.modules,
        endorsement: c.endorsement
      }))
    ),
    { headers: { 'content-type': 'application/json' } }
  );
