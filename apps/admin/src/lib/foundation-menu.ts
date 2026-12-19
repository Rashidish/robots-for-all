// People → Foundations: the event menu the licence allows (event builder EV-63; migration 0306).
// Each item's select says whether the licence leaves it out, includes it, or has it paid per event.

export type MenuBasis = 'included' | 'per_event';

/** The menu from the form's item_<id> fields, for the given item ids; unknown values are left out. */
export function menuFromForm(form: FormData, ids: readonly string[]): Record<string, MenuBasis> {
  const out: Record<string, MenuBasis> = {};
  for (const id of ids) {
    const v = String(form.get(`item_${id}`) ?? '');
    if (v === 'included' || v === 'per_event') out[id] = v;
  }
  return out;
}
