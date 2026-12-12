// A foundation's monthly report (foundations FO-33): each admin gets one plain-text email with a
// link to the Foundation console, where the report is kept and its PDF is made on our domain
// (foundation_monthly_make and foundation_report_mail_due, migration 0174). The numbers are not in
// the email. No tracking; English, like the console.

export interface FoundationReportDue {
  id: string;
  email: string;
  foundation: string;
  month: string;
}

const fill = (s: string, v: Record<string, string>) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');

/** The subject and body of one admin's email, from the site's own words. */
export function foundationReportEmail(
  d: FoundationReportDue,
  site: string,
  words: Record<string, string>
): { subject: string; text: string } {
  const v = {
    name: d.foundation,
    month: d.month.slice(0, 7),
    link: `${site.replace(/\/$/, '')}/foundation/#monthly`
  };
  const w = (k: string) => fill(words[k] ?? k, v);
  return {
    subject: w('foundation_email_subject'),
    text: [
      w('foundation_email_intro'),
      w('foundation_email_link'),
      w('foundation_email_footer')
    ].join('\n\n')
  };
}
