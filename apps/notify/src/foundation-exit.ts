// Access and profile AP-b4b2a (docs/specs/access-and-profile.md AP-6; foundations FO-45, migration
// 0405): when a foundation's agreement ends, a parent who registered with only a phone number is
// asked to keep or delete the child's profile by WhatsApp, at once and at 30, 40 and 50 days. Others
// get the email from the certificate service's daily job (apps/cert/src/daily.ts). It goes as Meta's
// approved utility template (WHATSAPP_FOUNDATION_EXIT_TEMPLATE), never as free text; its two
// parameters are the foundation's name and the account page's link. No child's nickname and no
// one-time link go to Meta: the parent signs in and answers under Children. The number is never
// stored or logged.

export interface FoundationExitDue {
  id: string;
  user_id: string;
  phone: string;
  foundation_name: string;
  reminder: boolean;
}

/** The Cloud API body for one message (exported for tests). */
export function foundationExitBody(d: FoundationExitDue, template: string, site: string) {
  const link = `${site.replace(/\/$/, '')}/account/`;
  return {
    messaging_product: 'whatsapp',
    to: d.phone.replace(/^\+/, ''),
    type: 'template',
    template: {
      name: template,
      // Like the email, in English until accounts keep a language.
      language: { code: 'en' },
      components: [
        {
          type: 'body',
          parameters: [
            // Meta refuses a parameter with new lines or long runs of spaces.
            { type: 'text', text: d.foundation_name.replace(/\s+/g, ' ').trim().slice(0, 120) },
            { type: 'text', text: link }
          ]
        }
      ]
    }
  };
}
