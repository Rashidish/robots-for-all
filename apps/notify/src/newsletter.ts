// Newsletter confirmation emails (newsletter NL-a2a, NL-1): double opt-in. Someone subscribes on
// /newsletter/; this email carries the one link that starts the newsletter
// (/newsletter/#confirm=<token>, newsletter_confirm_due in migration 0135). Plain text, no
// tracking, in the language they chose when the site has its words, else English. Nothing is sent
// while the newsletter_subscriptions legal switch is off: the database gives no rows.

import {
  type AlertWords,
  type EmailEdition,
  type EmailWords,
  alertEmail,
  archiveLink,
  issueEmail,
  unsubscribeLink
} from '../../../packages/settings/src/newsletter-email';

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

export interface IssueDue {
  issue: string;
  subscriber: string;
  email: string;
  language: string;
  unsubscribe_token: string;
  month: string;
  edition: EmailEdition;
}
export interface TestDue {
  id: string;
  email: string;
  language: string;
  month: string;
  edition: EmailEdition;
}

/** The email words in a language (English where it has none yet). */
export function emailWords(
  words: Record<string, Record<string, string>>,
  language: string
): EmailWords & { test: string } {
  const w = (k: string) => words[language]?.[k] ?? words['en']?.[k] ?? k;
  return {
    footer: w('newsletter_email_issue_footer'),
    unsubscribe: w('newsletter_email_unsubscribe'),
    sponsor: w('newsletter_email_sponsor'),
    online: w('newsletter_email_online'),
    test: w('newsletter_email_test_subject')
  };
}

/** One issue for one subscriber, with List-Unsubscribe (NL-3). */
export function subscriberEmail(
  d: IssueDue,
  site: string,
  words: Record<string, Record<string, string>>
): { to: string; subject: string; text: string; headers: Record<string, string> } {
  const leave = unsubscribeLink(site, d.unsubscribe_token);
  return {
    to: d.email,
    ...issueEmail(d.edition, site, leave, emailWords(words, d.language), {
      month: d.month,
      language: d.language
    }),
    headers: { 'List-Unsubscribe': `<${leave}>` }
  };
}

/** A test send to the writer: the subject says so; the unsubscribe link goes nowhere. */
export function testEmail(
  d: TestDue,
  site: string,
  words: Record<string, Record<string, string>>
): { to: string; subject: string; text: string } {
  const w = emailWords(words, d.language);
  const m = issueEmail(d.edition, site, unsubscribeLink(site, '0'.repeat(32)), w, {
    month: d.month,
    language: d.language
  });
  return { to: d.email, subject: w.test.replace('{title}', m.subject), text: m.text };
}

export interface WhatsAppIssueDue {
  issue: string;
  subscriber: string;
  phone: string;
  language: string;
  month: string;
  title: string;
  /** NL-15: up to three headlines, " · " between them (migration 0383). */
  headlines?: string;
}

/**
 * One issue on WhatsApp (NL-d3): the newsletter's approved marketing template (its fixed wording
 * is in docs/specs/newsletter.md §9) with two body values, the issue's title and its link in the
 * public archive, in the subscriber's language where Meta approved the template in it, else
 * English (and the English link). Nothing else from the issue goes on WhatsApp.
 */
export function whatsappIssueBody(
  d: WhatsAppIssueDue,
  template: string,
  languages: string[],
  site: string,
  headlines = false
) {
  const language = languages.includes(d.language) ? d.language : 'en';
  const line = (t: string, n: number) => t.replace(/\s+/g, ' ').trim().slice(0, n);
  return {
    messaging_product: 'whatsapp',
    to: d.phone.replace(/^\+/, ''),
    type: 'template',
    template: {
      name: template,
      language: { code: language },
      components: [
        {
          type: 'body',
          parameters: [
            { type: 'text', text: line(d.title, 120) },
            // NL-15, the short version: a template made with three parameters gets the headlines.
            ...(headlines ? [{ type: 'text', text: line(d.headlines || d.title, 200) }] : []),
            { type: 'text', text: archiveLink(site, d.month, language) }
          ]
        }
      ]
    }
  };
}

/** One alert for one subscriber (newsletter_alert_send_due, migration 0334). */
export interface AlertDue {
  alert: string;
  subscriber: string;
  email: string;
  language: string;
  unsubscribe_token: string;
  title: string;
  body: string;
  link: string | null;
  deadline: string;
  monthly: boolean;
}

export function alertWords(
  words: Record<string, Record<string, string>>,
  language: string
): AlertWords {
  const w = (k: string) => words[language]?.[k] ?? words['en']?.[k] ?? k;
  return {
    subject: w('newsletter_email_alert_subject'),
    deadline: w('newsletter_email_alert_deadline'),
    stop: w('newsletter_email_alert_stop'),
    leave: w('newsletter_email_alert_leave'),
    footer: w('newsletter_email_alert_footer')
  };
}

/** One single alert for one subscriber (The Build TB-k3), with List-Unsubscribe. */
export function subscriberAlertEmail(
  d: AlertDue,
  site: string,
  words: Record<string, Record<string, string>>
): { to: string; subject: string; text: string; headers: Record<string, string> } {
  return {
    to: d.email,
    ...alertEmail(d, site, d.unsubscribe_token, alertWords(words, d.language), d.language),
    headers: { 'List-Unsubscribe': `<${unsubscribeLink(site, d.unsubscribe_token)}>` }
  };
}

export interface InviteDue {
  id: string;
  email: string;
  language: string;
  token: string;
  unsubscribe_token: string;
  organisation: string;
}

/**
 * The one-time invitation to the STEM Brief (FR-29, NL-18): Yes is the double opt-in link, No
 * thanks the unsubscribe link (which records the decline). Sent only while the newsletter_invite
 * legal switch is on: the database gives no rows otherwise.
 */
export function inviteEmail(
  d: InviteDue,
  site: string,
  words: Record<string, Record<string, string>>
): { to: string; subject: string; text: string; headers: Record<string, string> } {
  const base = site.replace(/\/$/, '');
  const leave = unsubscribeLink(site, d.unsubscribe_token);
  const v = {
    organisation: d.organisation.replace(/\s+/g, ' ').trim(),
    link: `${base}/newsletter/#confirm=${d.token}`
  };
  const w = (k: string, extra: Record<string, string> = {}) =>
    fill(words[d.language]?.[k] ?? words['en']?.[k] ?? k, { ...v, ...extra });
  return {
    to: d.email,
    subject: w('newsletter_email_invite_subject'),
    text: [
      w('newsletter_email_invite_intro'),
      w('newsletter_email_invite_yes'),
      w('newsletter_email_invite_no', { link: leave }),
      w('newsletter_email_footer')
    ].join('\n\n'),
    headers: { 'List-Unsubscribe': `<${leave}>` }
  };
}

export interface RegisterDue {
  issue: string;
  outside: string;
  email: string;
  unsubscribe_token: string;
  month: string;
  edition: EmailEdition;
}

/**
 * The STEM Brief to a register address (FR-28, NL-17), only while partners_mailing_register is
 * on; its footer says why it came and unsubscribes at once.
 */
export function registerEmail(
  d: RegisterDue,
  site: string,
  words: Record<string, Record<string, string>>
): { to: string; subject: string; text: string; headers: Record<string, string> } {
  const leave = unsubscribeLink(site, d.unsubscribe_token);
  const w = emailWords(words, 'en');
  return {
    to: d.email,
    ...issueEmail(
      d.edition,
      site,
      leave,
      { ...w, footer: words['en']?.['newsletter_email_brief_footer'] ?? w.footer },
      { month: d.month, language: 'en' }
    ),
    headers: { 'List-Unsubscribe': `<${leave}>` }
  };
}

/** One alert for one WhatsApp subscriber (newsletter_alert_whatsapp_due, migration 0383). */
export interface WhatsAppAlertDue {
  alert: string;
  subscriber: string;
  phone: string;
  language: string;
  title: string;
  link: string | null;
  deadline: string;
}

/**
 * A single alert on WhatsApp (NL-15, NL-41): the approved alert template with the headline and one
 * link (the alert's own, else the newsletter page); the template's fixed words say Reply STOP.
 */
export function whatsappAlertBody(
  d: WhatsAppAlertDue,
  template: string,
  languages: string[],
  site: string
) {
  const base = site.replace(/\/$/, '');
  const link = d.link
    ? d.link.startsWith('/')
      ? `${base}${d.link}`
      : d.link
    : `${base}/newsletter/`;
  return {
    messaging_product: 'whatsapp',
    to: d.phone.replace(/^\+/, ''),
    type: 'template',
    template: {
      name: template,
      language: { code: languages.includes(d.language) ? d.language : 'en' },
      components: [
        {
          type: 'body',
          parameters: [
            { type: 'text', text: d.title.replace(/\s+/g, ' ').trim().slice(0, 120) },
            { type: 'text', text: link }
          ]
        }
      ]
    }
  };
}
