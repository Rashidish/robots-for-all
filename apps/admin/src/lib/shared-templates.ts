// Events → Shared templates (event builder EV-60, migration 0304): what a competition manager's
// form asks the database to do with an offered template. The database checks it all again.

export type SharedTemplateCall =
  | { fn: 'review_shared_template'; args: { p_id: string; p_list: boolean; p_note: string | null } }
  | { fn: 'take_down_shared_template'; args: { p_id: string; p_reason: string } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The call for a submitted form, or the problems to show. */
export function sharedTemplateCall(form: FormData): SharedTemplateCall | { problems: string[] } {
  const id = String(form.get('id') ?? '');
  const action = String(form.get('action') ?? '');
  const note = String(form.get('note') ?? '').trim();
  if (!UUID.test(id)) return { problems: ['Choose a template.'] };
  if (action === 'list') {
    return { fn: 'review_shared_template', args: { p_id: id, p_list: true, p_note: null } };
  }
  if (action === 'decline' || action === 'take_down') {
    if (note.length < 10 || note.length > 300)
      return { problems: ['Say why in 10 to 300 characters: the organiser sees it.'] };
    return action === 'decline'
      ? { fn: 'review_shared_template', args: { p_id: id, p_list: false, p_note: note } }
      : { fn: 'take_down_shared_template', args: { p_id: id, p_reason: note } };
  }
  return { problems: ['Unknown action.'] };
}
