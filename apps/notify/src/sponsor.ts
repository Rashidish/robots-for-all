// The sponsor's thank-you (kit store KS-d3): once the school confirms its sponsored kits arrived,
// the sponsor gets one plain-text email with the school, the kits, the learners the school says
// will use them and the order's reference (sponsor_mail_due, migration 0133). No tracking;
// English, like the store's invoices.

export interface SponsorDue {
  id: string;
  email: string;
  school: string;
  kit: string;
  qty: number;
  learners: number;
  reference: string;
  delivered_at: string;
}

const fill = (s: string, v: Record<string, string>) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');

/** The subject and body of one sponsor's email, from the site's own words. */
export function sponsorEmail(
  d: SponsorDue,
  site: string,
  words: Record<string, string>
): { subject: string; text: string } {
  const v = {
    school: d.school,
    kit: d.kit,
    n: String(d.qty),
    learners: String(d.learners),
    reference: d.reference,
    date: d.delivered_at.slice(0, 10),
    link: `${site.replace(/\/$/, '')}/sponsor/kits/`
  };
  const w = (k: string) => fill(words[k] ?? k, v);
  return {
    subject: w('sponsor_email_subject'),
    text: [
      w('sponsor_email_intro'),
      w('sponsor_email_learners'),
      w('sponsor_email_more'),
      w('sponsor_email_footer')
    ].join('\n\n')
  };
}
