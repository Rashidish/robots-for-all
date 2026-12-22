// The staff inbox (inventory IN-4a; IN-a3a, migration 0388): one in-app inbox for adults acting as
// staff, separate from the parents' inbox. Running-low alerts come first; the words are built here
// from the item as it is now, so nothing is kept on the server but which alert it was.

export interface StaffItem {
  kind: 'kit' | 'part' | 'consumable' | 'tool';
  part: string | null;
  name: string | null;
  place: string | null;
  quantity: number;
}
export interface StaffMessage {
  id: number;
  kind: 'running_low';
  at: string;
  read: boolean;
  done: boolean;
  organisation: string;
  organisation_id: string;
  item: StaffItem;
  reorder_level: number;
}
export interface StaffInbox {
  staff: boolean;
  messages: StaffMessage[];
}

const fill = (text: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), text);

/** The item's name: the name typed for it, else the catalogue part's name, else its id. */
export function itemName(item: StaffItem, labels: Record<string, string>): string {
  if (item.name) return item.name;
  if (item.part) return labels[`part_${item.part.replace(/-/g, '_')}_name`] ?? item.part;
  return '';
}

/** One message as a line of words: "Glue sticks (Cupboard 2): 4 left, reorder at 5." */
export function messageText(m: StaffMessage, labels: Record<string, string>): string {
  const t = (key: string) => labels[key] ?? key;
  const name = itemName(m.item, labels);
  const where = m.item.place
    ? fill(t('account_staff_inbox_place'), { name, at: m.item.place })
    : name;
  return fill(t('account_staff_inbox_low'), {
    name: where,
    n: m.item.quantity,
    level: m.reorder_level
  });
}

/** How many messages are unread and still open. */
export const unread = (list: StaffMessage[]): number =>
  list.filter((m) => !m.read && !m.done).length;

/** The inbox kept on the phone, so it still shows with no signal; anything broken reads as empty. */
export function parseKept(text: string | null): StaffInbox | null {
  if (!text) return null;
  try {
    const box = JSON.parse(text) as StaffInbox;
    return typeof box.staff === 'boolean' && Array.isArray(box.messages) ? box : null;
  } catch {
    return null;
  }
}
