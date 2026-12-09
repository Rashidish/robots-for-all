// Newsletter confirmation emails (newsletter NL-a2a, NL-1): double opt-in. Someone subscribes on
// /newsletter/; this email carries the one link that starts the newsletter
// (/newsletter/#confirm=<token>, newsletter_confirm_due in migration 0135). Plain text, no
// tracking, in the language they chose when the site has its words, else English. Nothing is sent
// while the newsletter_subscriptions legal switch is off: the database gives no rows.

export interface NewsletterConfirmDue {
  id: string;
  email: string;
  language: string;
  token: string;
}

const fill = (s: string, v: Record<string, string>) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');

/** The subject and body of one confirmation email. */
export function confirmEmail(
  d: NewsletterConfirmDue,
  site: string,
  words: Record<string, Record<string, string>>
): { subject: string; text: string } {
  const v = { link: `${site.replace(/\/$/, '')}/newsletter/#confirm=${d.token}` };
  const w = (k: string) => fill(words[d.language]?.[k] ?? words['en']?.[k] ?? k, v);
  return {
    subject: w('newsletter_email_confirm_subject'),
    text: [
      w('newsletter_email_confirm_intro'),
      w('newsletter_email_confirm_link'),
      w('newsletter_email_confirm_ignore'),
      w('newsletter_email_footer')
    ].join('\n\n')
  };
}

export interface NewsletterWhatsAppDue {
  id: string;
  phone: string;
  language: string;
  token: string;
}

/**
 * The WhatsApp confirmation (NL-a2b): the newsletter's own approved template (its fixed wording
 * is in docs/specs/newsletter.md §9) with one quick-reply button, "Yes, subscribe", whose payload
 * carries the confirmation token. In the subscriber's language when Meta approved the template in
 * it (`languages`), else English.
 */
export function whatsappConfirmBody(
  d: NewsletterWhatsAppDue,
  template: string,
  languages: string[],
  payload: string
) {
  return {
    messaging_product: 'whatsapp',
    to: d.phone.replace(/^\+/, ''),
    type: 'template',
    template: {
      name: template,
      language: { code: languages.includes(d.language) ? d.language : 'en' },
      components: [
        {
          type: 'button',
          sub_type: 'quick_reply',
          index: '0',
          parameters: [{ type: 'payload', payload }]
        }
      ]
    }
  };
}
