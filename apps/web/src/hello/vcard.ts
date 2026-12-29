// "Save my contact" on a staff Hello page (staff kit SK-1, spec §2): GET /<slug>.vcf returns a
// vCard 3.0 (text/vcard, as an attachment) with the name, Robots For All, the role, the work phone
// (only when given), the work email and the page's address. Never a photo. The phone number is
// only here and in the page's tel: link, never page text.
import type { StaffPage } from '../../../../packages/settings/src/staff';

export const SITE = 'https://robotsforall.org.za';

/** vCard 3.0 text escaping (RFC 2426 §4): backslash, comma, semicolon and new lines. */
export function escapeText(v: string): string {
  return v
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/** Folds a line at 75 octets (RFC 2425 §5.8.1), never inside a UTF-8 character. */
export function fold(line: string): string {
  const enc = new TextEncoder();
  const parts: string[] = [];
  let cur = '';
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74; // a continuation starts with one space
    if (size + n > limit) {
      parts.push(cur);
      cur = '';
      size = 0;
    }
    cur += ch;
    size += n;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

export const pageUrl = (slug: string): string => `${SITE}/${slug}`;

/** The vCard for an active staff member's page, lines ending in CRLF. */
export function vcard(p: StaffPage): string {
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${escapeText(`${p.first_name} ${p.surname}`)}`,
    `N:${escapeText(p.surname)};${escapeText(p.first_name)};;;`,
    'ORG:Robots For All',
    `TITLE:${escapeText(p.role)}`,
    ...(p.work_phone ? [`TEL;TYPE=WORK:${p.work_phone}`] : []),
    `EMAIL;TYPE=WORK:${p.work_email}`,
    `URL:${pageUrl(p.slug)}`,
    'END:VCARD'
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

/** The headers Cloudflare Pages sends with /<slug>.vcf (added to dist/_headers at build). */
export function vcardHeaders(slug: string): string {
  return [
    `/${slug}.vcf`,
    '  Content-Type: text/vcard; charset=utf-8',
    `  Content-Disposition: attachment; filename="${slug}.vcf"`,
    '  X-Robots-Tag: noindex',
    ''
  ].join('\n');
}
