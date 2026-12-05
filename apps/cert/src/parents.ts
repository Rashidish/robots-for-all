// Parent badge certificates (parent engagement PE-19, migration 0068), for a signed-in parent:
//   POST /cert/parent-badge {badge, name, language?}  the certificate for a badge they hold. The
//   name is typed for each printing, drawn into the PDF and forgotten: it is never stored, logged
//   or echoed. The code on it is checked on /verify/ (the badge and date, never a name).
import { PARENT_BADGES } from '../../../packages/badges/src/badge';
import { dateIn } from './courses';
import { type Deps, type Env, rpc } from './handler';
import { words } from './mail';
import { type CertificateData, drawPdf, type Fonts } from './pdf';

const LANGUAGE = /^[a-z]{2,3}$/;
const fail = (status: number, message: string) =>
  new Response(JSON.stringify({ message }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });

export async function parentBadgeCertificate(
  body: Record<string, unknown>,
  who: { id: string },
  name: string | null,
  env: Env,
  deps: Deps,
  fonts: () => Promise<Fonts>
): Promise<Response> {
  const badge = body['badge'];
  if (typeof badge !== 'string' || !(PARENT_BADGES as readonly string[]).includes(badge)) {
    return fail(400, 'which badge?');
  }
  if (!name) return fail(422, 'name');
  const language =
    typeof body['language'] === 'string' && LANGUAGE.test(body['language'])
      ? body['language']
      : 'en';
  const made = await rpc<{ code: string; awarded_at: string }[]>(
    env,
    deps,
    'parent_badge_certificate_code',
    { p_user: who.id, p_badge: badge }
  );
  if (!made.ok) return fail(made.status === 403 ? 409 : made.status, made.message);
  const row = made.body[0];
  if (!row) return fail(502, 'try again');
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const art = await deps.fetch(`${site}/badges/${badge}.svg`);
  if (!art.ok) return fail(502, 'badge picture');

  const w = (k: string) => words(language, k, {});
  const id = badge.replace(/-/g, '_');
  const item: CertificateData = {
    name,
    badgeName: w(`badge_${id}_name`),
    badgeAbout: w(`badge_${id}_about`),
    badgeSvg: await art.text(),
    label: 'Robots For All',
    date: dateIn(language, row.awarded_at),
    code: row.code,
    words: {
      title: w('cert_title'),
      awardedTo: w('cert_awarded_to'),
      forBadge: w('cert_for_badge'),
      awardedByRfa: w('verify_awarded_by_rfa'),
      check: w('cert_check')
    },
    site
  };
  const pdf = await drawPdf('certificate', [item], await fonts());
  return new Response(new Blob([pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="certificate-${badge}.pdf"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });
}
