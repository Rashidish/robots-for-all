// A new enquiry from the foundation page (foundation page §2, FP-2; migration 0353): one
// plain-text email to the address an owner set in the back office (Foundation enquiries → Where
// enquiries go), with what the form holds and a link to the back office, behind Cloudflare Access
// and a passkey. The form asks people not to write about a child. Back-office words, in English,
// like the owners' alerts.

export interface EnquiryDue {
  id: string;
  email: string;
  organisation: string;
  contact_name: string;
  contact: string;
  province: string;
  centres: number;
  message: string;
  created_at: string;
}

const PROVINCES: Record<string, string> = {
  EC: 'Eastern Cape',
  FS: 'Free State',
  GP: 'Gauteng',
  KZN: 'KwaZulu-Natal',
  LP: 'Limpopo',
  MP: 'Mpumalanga',
  NC: 'Northern Cape',
  NW: 'North West',
  WC: 'Western Cape'
};

/** Control characters become spaces; line feeds stay only when `keepLines` is set. */
const clean = (s: string, keepLines = false) =>
  Array.from(s.replace(/\r\n?/g, '\n'), (c) => {
    const n = c.charCodeAt(0);
    return (n < 32 || n === 127) && !(keepLines && c === '\n') ? ' ' : c;
  }).join('');

/** One line with no line breaks or control characters (for the subject and short fields). */
const line = (s: string) => clean(s).replace(/\s+/g, ' ').trim();

const sast = (iso: string) =>
  new Date(Date.parse(iso) + 2 * 3600000).toISOString().slice(0, 16).replace('T', ' ');

/** The subject and body of one enquiry's email. */
export function enquiryEmail(d: EnquiryDue, adminUrl: string): { subject: string; text: string } {
  const message = clean(d.message, true).trim();
  return {
    subject: `New enquiry from the foundation page: ${line(d.organisation).slice(0, 80)}`,
    text: [
      `${line(d.organisation)} sent an enquiry through Talk to us on ${sast(d.created_at)} (South Africa).`,
      [
        `Contact: ${line(d.contact_name)}`,
        `Email or phone: ${line(d.contact)}`,
        `Province: ${PROVINCES[d.province] ?? line(d.province)}`,
        `Centres: ${d.centres}`
      ].join('\n'),
      message ? `Message:\n${message}` : 'No message.',
      `Reply to them yourself, then mark it answered in the back office (sign-in needed): ${adminUrl.replace(/\/$/, '')}/enquiries/`,
      'You get this because an owner set this address under Foundation enquiries → Where enquiries go.'
    ].join('\n\n')
  };
}
