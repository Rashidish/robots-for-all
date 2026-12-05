// The district's agreement (assessment spec §5.11 step 4, ASM-3b): the email with the link a
// district official answers on (/district/#<token>), then reminders at 7 and 21 days while there
// is no answer (district_mail_due, migration 0080). Plain text, no tracking, English: district
// offices work in English. A link is a secret: it goes only to the official's address.

export interface DistrictDue {
  id: string;
  kind: 'request' | 'reminder_7' | 'reminder_21';
  email: string;
  token: string;
  school: string;
  expires_at: string;
}

const fill = (s: string, v: Record<string, string>) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');

/** The subject and body of one district email, from the site's own words. */
export function districtEmail(
  d: DistrictDue,
  site: string,
  words: Record<string, string>
): { subject: string; text: string } {
  const v = {
    school: d.school,
    link: `${site.replace(/\/$/, '')}/district/#${d.token}`,
    date: d.expires_at.slice(0, 10)
  };
  const w = (k: string) => fill(words[k] ?? k, v);
  return {
    subject: w(d.kind === 'request' ? 'district_email_subject' : 'district_email_reminder_subject'),
    text: [
      w(d.kind === 'request' ? 'district_email_intro' : 'district_email_reminder'),
      w('district_email_what'),
      w('district_email_link'),
      w('district_email_expires'),
      w('district_email_footer')
    ].join('\n\n')
  };
}
