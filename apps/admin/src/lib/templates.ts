// Communications → Templates and Notices (parent engagement PE-15, PE-16): checks the forms before
// they reach the database (migration 0066), which checks roles, the second person and the audit.
import { PROVINCES } from '../../../web/src/account/classes';

export const KINDS = [
  'question',
  'badge',
  'notice',
  'plan',
  'report',
  'live',
  'event_names',
  'library_share'
] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_LABELS: Record<Kind, string> = {
  question: 'Weekly question',
  badge: 'Badge earned',
  notice: 'Notice',
  plan: 'School assessment plan published',
  report: 'Term report entries signed off',
  live: 'Live help session reminder',
  event_names: "Children's names at an event: Yes or No",
  library_share: "A child's project waits to be shared: Yes, share it or Not yet"
};
export const META_STATUSES = ['not_submitted', 'pending', 'approved', 'rejected'] as const;
export type MetaStatus = (typeof META_STATUSES)[number];

export interface TemplateRow {
  kind: Kind;
  language: string;
  body: string;
  whatsapp_name: string | null;
  meta_status: MetaStatus;
  status: 'in_review' | 'published';
  written_by: string | null;
  written_at: string;
  reviewed_by: string | null;
}

/** A template form, or the problems with it. */
export function templateForm(
  form: FormData,
  languages: readonly string[]
):
  { kind: Kind; language: string; body: string; whatsapp: string | null } | { problems: string[] } {
  const problems: string[] = [];
  const kind = String(form.get('kind') ?? '') as Kind;
  const language = String(form.get('language') ?? '');
  const body = String(form.get('body') ?? '').trim();
  const whatsapp = String(form.get('whatsapp_name') ?? '').trim();
  if (!KINDS.includes(kind)) problems.push('Choose a message kind.');
  if (!languages.includes(language)) problems.push('Choose one of the site’s languages.');
  if (body.length < 10 || body.length > 600) problems.push('Wording: 10 to 600 characters.');
  if (whatsapp && !/^[a-z0-9_]{1,512}$/.test(whatsapp))
    problems.push(
      'WhatsApp template name: lower-case letters, digits and _ as in WhatsApp Manager.'
    );
  return problems.length ? { problems } : { kind, language, body, whatsapp: whatsapp || null };
}

export type Audience = 'all' | 'province' | 'school';
/** The same province names organisations are registered with (apps/web account forms). */
export { PROVINCES };

/** A notice form, or the problems with it. */
export function noticeForm(
  form: FormData,
  languages: readonly string[],
  schools: readonly string[]
):
  | {
      body: string;
      language: string;
      audience: Audience;
      province: string | null;
      org: string | null;
    }
  | { problems: string[] } {
  const problems: string[] = [];
  const body = String(form.get('body') ?? '').trim();
  const language = String(form.get('language') ?? '');
  const audience = String(form.get('audience') ?? '') as Audience;
  const province = String(form.get('province') ?? '');
  const org = String(form.get('organisation') ?? '');
  if (body.length < 10 || body.length > 300) problems.push('Notice: 10 to 300 characters.');
  if (!languages.includes(language)) problems.push('Choose one of the site’s languages.');
  if (!['all', 'province', 'school'].includes(audience)) problems.push('Choose who it goes to.');
  if (audience === 'province' && !(PROVINCES as readonly string[]).includes(province))
    problems.push('Choose a province.');
  if (audience === 'school' && !schools.includes(org))
    problems.push('Choose a school that has agreed to notices.');
  return problems.length
    ? { problems }
    : {
        body,
        language,
        audience,
        province: audience === 'province' ? province : null,
        org: audience === 'school' ? org : null
      };
}
