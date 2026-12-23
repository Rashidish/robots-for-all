// Staff notices by email (inventory IN-4a; IN-a3b, migration 0391): an adult who is an admin of an
// organisation and ticked *Also email me* for running low gets one plain-text email per new
// running-low message in their staff inbox, with the item as it is now and a link to the
// inventory. Nothing about a learner. No tracking; the site's own words.

export interface StaffMailDue {
  id: number;
  email: string;
  organisation: string;
  item_kind: string;
  part: string | null;
  name: string | null;
  place: string | null;
  quantity: number;
  reorder_level: number;
}

const fill = (s: string, v: Record<string, string>) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');

/** One line with no line breaks or control characters (typed names and places). */
const line = (s: string) =>
  Array.from(s, (c) => {
    const n = c.charCodeAt(0);
    return n < 32 || n === 127 ? ' ' : c;
  })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();

/** The item's name: the name typed for it, else the catalogue part's name, else its id. */
function itemName(d: StaffMailDue, words: Record<string, string>): string {
  if (d.name) return line(d.name);
  if (d.part) return words[`part_${d.part.replace(/-/g, '_')}_name`] ?? d.part;
  return '';
}

/** The subject and body of one running-low email, from the site's own words. */
export function staffLowEmail(
  d: StaffMailDue,
  site: string,
  words: Record<string, string>
): { subject: string; text: string } {
  const name = itemName(d, words);
  const v = {
    item: name.slice(0, 80),
    where: d.place
      ? fill(words['account_staff_inbox_place'] ?? '{name} ({at})', {
          name,
          at: line(d.place)
        })
      : name,
    n: String(d.quantity),
    level: String(d.reorder_level),
    organisation: line(d.organisation),
    link: `${site.replace(/\/$/, '')}/inventory/`,
    account: `${site.replace(/\/$/, '')}/account/`
  };
  const w = (k: string) => fill(words[k] ?? k, v);
  return {
    subject: w('staff_email_low_subject'),
    text: [w('staff_email_low_intro'), w('staff_email_low_link'), w('staff_email_footer')].join(
      '\n\n'
    )
  };
}
