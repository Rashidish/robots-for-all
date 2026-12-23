// A team's slot notices to its adults by email (event builder EV-82, EV-ME-c2; migration 0404):
// *On deck*, *You're next* and the day-before notice, as plain text to the account's own email,
// in the same words as the in-app inbox (content/i18n). Nicknames only: the team's name, or
// "Team from <school>" while it waits for a moderator, and, for a parent, which child it is about.

export interface SlotMailDue {
  id: string;
  email: string;
  body: string;
  nickname: string | null;
  language: string;
}

type Words = (key: string) => string;

/** One line with no line breaks or control characters. */
const line = (s: string) =>
  Array.from(s, (c) => {
    const n = c.charCodeAt(0);
    return n < 32 || n === 127 ? ' ' : c;
  })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();

const fill = (w: Words, key: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), w(key));

/** A time of day in South Africa. */
export const sastTime = (iso: string) =>
  new Date(Date.parse(iso) + 2 * 3_600_000).toISOString().slice(11, 16);
/** A day in South Africa, such as "Thursday 24 December". */
export const sastDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-ZA', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Africa/Johannesburg'
  });

const before = (iso: string, mins: number) =>
  new Date(Date.parse(iso) - mins * 60_000).toISOString();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The subject and body of one notice's email, or null when the note can't be read. */
export function slotEmail(
  d: SlotMailDue,
  site: string,
  w: Words
): { subject: string; text: string } | null {
  let x: Record<string, unknown>;
  try {
    x = JSON.parse(d.body) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (typeof x.c !== 'string' || !UUID.test(x.c)) return null;
  if (typeof x.at !== 'string' || Number.isNaN(Date.parse(x.at))) return null;
  if (typeof x.table !== 'number') return null;
  const n = x.n;
  if (n !== 'on_deck' && n !== 'next' && n !== 'day_before') return null;
  const team = line(
    typeof x.name === 'string' && x.name
      ? x.name
      : typeof x.school === 'string' && x.school
        ? `${w('comp_board_team_from')} ${x.school}`
        : w('comp_board_team')
  );
  const at = x.at;
  const staff = x.staff === true;
  const base = site.replace(/\/$/, '');
  const lines: string[] = [];
  if (d.nickname && !staff) lines.push(line(d.nickname));
  if (n === 'day_before') {
    lines.push(
      fill(w, 'parent_slot_day_before', {
        team,
        day: sastDay(at),
        table: x.table,
        time: sastTime(at)
      })
    );
    const arrive = typeof x.arrive === 'number' ? x.arrive : 30;
    lines.push(fill(w, 'parent_slot_arrive', { time: sastTime(before(at, arrive)) }));
    if (typeof x.inspect === 'number')
      lines.push(fill(w, 'parent_slot_inspect', { time: sastTime(before(at, x.inspect)) }));
    lines.push(w(staff ? 'parent_slot_pass_staff' : 'parent_slot_pass_parent'));
  } else {
    lines.push(
      fill(w, n === 'next' ? 'parent_slot_next' : 'parent_slot_on_deck', {
        team,
        run: typeof x.run === 'number' ? x.run : '',
        table: x.table,
        time: sastTime(at)
      })
    );
  }
  lines.push(
    staff && n === 'day_before'
      ? `${w('parent_slot_pass_link')}: ${base}/competitions/passes/`
      : `${w('parent_team_link')}: ${base}/competitions/follow/?c=${x.c}`
  );
  lines.push(w('parent_slot_email_footer'));
  return {
    subject: fill(
      w,
      n === 'day_before' ? 'parent_slot_email_subject_day' : 'parent_slot_email_subject',
      {
        team: team.slice(0, 40)
      }
    ),
    text: lines.join('\n\n')
  };
}
