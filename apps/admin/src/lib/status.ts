// Configuration → Status (resilience and security RS-12): turn the form into a checked
// content/site/status.json, ready for a pull request. Same checks as the public build.
import { prettyJson } from '../../../../packages/settings/src/json';
import {
  checkStatus,
  SERVICES,
  STATES,
  type Service,
  type State,
  type StatusProblem
} from '../../../../packages/settings/src/status';

export const STATUS_PATH = 'content/site/status.json';

/** Names of the parts as admins see them, with what each covers. */
export const SERVICE_LABELS: Record<Service, string> = {
  site: 'The public site: lessons, templates and the code editor (Cloudflare Pages)',
  accounts: 'Accounts: signing in, classes and progress (Supabase, /db/, /signin/)',
  helper: 'AI helper (/helper/)',
  messages: 'Messages to parents (/notify/)',
  certificates: 'Certificates and badges (/cert/)',
  competitions: 'Competitions and events (/compete/)',
  files: 'Handing in work and project photos (/files/)',
  store: 'Kit store (/shop/)'
};

export const STATE_LABELS: Record<State, string> = {
  ok: 'Working',
  degraded: 'Slow or partly working',
  down: 'Not working',
  maintenance: 'Switched off for planned work'
};

/** The time now as the status file writes it: UTC, to the minute. */
export const nowMinute = (d = new Date()): string => `${d.toISOString().slice(0, 16)}Z`;

/** The status file from the form's fields; problems are listed, nothing is thrown. */
export function statusFromForm(
  form: FormData,
  now = new Date()
): { text: string; problems: StatusProblem[] } {
  const services = Object.fromEntries(
    SERVICES.map((s) => {
      const v = String(form.get(`service_${s}`) ?? '');
      return [s, (STATES as readonly string[]).includes(v) ? v : ''];
    })
  );
  const words = String(form.get('note_en') ?? '').trim();
  const spec = { updated: nowMinute(now), services, note: words ? { en: words } : null };
  return { text: prettyJson(spec), problems: checkStatus(spec) };
}

/** Did anything but the time change? */
export function sameStatus(a: unknown, b: unknown): boolean {
  const strip = (v: unknown) => JSON.stringify({ ...(v as object), updated: '' });
  return strip(a) === strip(b);
}
