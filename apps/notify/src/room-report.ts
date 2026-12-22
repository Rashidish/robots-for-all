// A Build together voice report (build together §2a, BT-27; migration 0377): one plain-text email
// to the safeguarding address an owner set in the back office (Build together → Safeguarding).
// It says when, which kind of room and organisation, whether a learner or an adult reported, and
// how many parents were told in their inbox: never a name, and no words, since nothing in a room
// is recorded. Back-office words, in English, like the owners' alerts.

export interface RoomReportDue {
  id: string;
  email: string;
  reported_at: string;
  circle_kind: string;
  organisation: string;
  reported_by: string;
  parents_told: number;
}

const ROOMS: Record<string, string> = {
  class: 'a class room',
  team: 'a team room',
  staff: 'a staff room'
};

/** One line with no line breaks or control characters. */
const line = (s: string) =>
  Array.from(s, (c) => {
    const n = c.charCodeAt(0);
    return n < 32 || n === 127 ? ' ' : c;
  })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();

const sast = (iso: string) =>
  new Date(Date.parse(iso) + 2 * 3600000).toISOString().slice(0, 16).replace('T', ' ');

/** The subject and body of one report's email. */
export function roomReportEmail(
  d: RoomReportDue,
  adminUrl: string
): { subject: string; text: string } {
  const org = line(d.organisation);
  const who = d.reported_by === 'learner' ? 'A learner' : 'An adult';
  const parents =
    d.parents_told === 0
      ? 'No parents were told: no children were in the room.'
      : d.parents_told === 1
        ? 'The parent of the child in the room was told in their inbox.'
        : `${d.parents_told} parents of the children in the room were told in their inbox.`;
  return {
    subject: `Build together voice report: ${org.slice(0, 80)}`,
    text: [
      `${who} reported a problem in ${ROOMS[d.circle_kind] ?? 'a room'} of ${org} on ${sast(d.reported_at)} (South Africa).`,
      `Voice ended in that room for good. ${parents} Nothing was recorded, so there is no audio or text to see.`,
      `See the reports and the room in the back office (sign-in needed): ${adminUrl.replace(/\/$/, '')}/build-together/`,
      'You get this because an owner set this address under Build together → Safeguarding.'
    ].join('\n\n')
  };
}
