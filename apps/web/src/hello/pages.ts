// The staff Hello pages this build makes (staff kit SK-1), from content/site/staff.json. A bad
// file fails the build (packages/settings/src/staff.ts), so no page goes out with a wrong address.
import file from '../../../../content/site/staff.json';
import { checkStaffFile, type StaffPage } from '../../../../packages/settings/src/staff';

export function staffPages(data: unknown = file): StaffPage[] {
  const problems = checkStaffFile(data);
  if (problems.length > 0) {
    throw new Error(
      `content/site/staff.json: ${problems.map((p) => `${p.at} ${p.problem}`).join('; ')}`
    );
  }
  return (data as { pages: StaffPage[] }).pages;
}

/** The headers for every staff page and its vCard, appended to dist/_headers at build. */
export function staffHeaders(
  pages: readonly StaffPage[],
  vcardHeaders: (s: string) => string
): string {
  const out = [
    '',
    '# Staff Hello pages (staff kit SK-1): hidden from search engines; the vCard as a download.'
  ];
  for (const p of pages) {
    out.push(`/${p.slug}/`, '  X-Robots-Tag: noindex', '');
    if (p.status === 'active') out.push(vcardHeaders(p.slug));
  }
  return `${out.join('\n')}\n`;
}
