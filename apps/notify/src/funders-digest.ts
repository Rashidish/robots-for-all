// The funders register's weekly digest (funders register FR-25; migration 0378): made by the
// database on Mondays and, when the owners chose email, sent to each owner. Business data only
// (organisations, calls and dates, never a named person); the register itself is the back office.

interface Named {
  name: string;
}
export interface DigestBody {
  today: string;
  new_cards: (Named & { score: number })[];
  deadlines: (Named & { title: string; deadline: string })[];
  reminders: (Named & { title: string; deadline: string; days: number })[];
  follow_ups: (Named & { why: 'snoozed' | 'try_again'; on: string })[];
  reports: (Named & { due: string })[];
  flags: (Named & { fact: string; flag: 'dead' | 'changed' })[];
  rechecks_due: number;
}
export interface DigestDue {
  id: string;
  email: string;
  week: string;
  body: DigestBody;
}

const list = (title: string, lines: string[], none = 'None.') =>
  `${title}\n${lines.length ? lines.map((l) => `- ${l}`).join('\n') : none}`;

/** The subject and body of one owner's digest email. */
export function digestEmail(d: DigestDue, adminUrl: string): { subject: string; text: string } {
  const b = d.body;
  const base = adminUrl.replace(/\/$/, '');
  const deadlines = b.deadlines.length;
  return {
    subject: `Funders this week (${d.week}): ${deadlines} deadline${deadlines === 1 ? '' : 's'} in the next 30 days`,
    text: [
      list(
        'Top new cards to check',
        b.new_cards.map((c) => `${c.name} (score ${c.score})`)
      ),
      list(
        'Deadlines in the next 30 days',
        b.deadlines.map((x) => `${x.deadline}: ${x.name}, ${x.title}`)
      ),
      list('Follow-ups due', [
        ...b.reminders.map((r) => `${r.name}: ${r.title} closes ${r.deadline} (${r.days} days)`),
        ...b.follow_ups.map((f) =>
          f.why === 'snoozed'
            ? `${f.name}: snoozed until ${f.on}`
            : `${f.name}: declined, try again from ${f.on}`
        )
      ]),
      list(
        'Reports owed',
        b.reports.map((r) => `${r.due}: ${r.name}`)
      ),
      list(
        'Sources to look at',
        b.flags.map(
          (f) => `${f.name}: ${f.fact} (${f.flag === 'dead' ? 'not reachable' : 'changed'})`
        ),
        b.rechecks_due > 0 ? `None flagged; ${b.rechecks_due} due a re-check.` : 'None.'
      ),
      `This week in the back office (sign-in needed): ${base}/funders/week/`,
      'Nothing is sent to a funder by the register: letters and proposals are sent by a person.',
      'You get this because you are an owner of the Robots For All back office and chose the digest by email.'
    ].join('\n\n')
  };
}
