// Access and profile AP-b4b1 (docs/specs/access-and-profile.md AP-6, migration 0400): the dormancy
// warning at 10 and 11 months, by WhatsApp, for an adult who registered with only a phone number.
// Others get it by email from the certificate service's daily job (apps/cert/src/daily.ts). It goes
// as Meta's approved utility template (WHATSAPP_ACCOUNT_DORMANT_TEMPLATE), never as free text; its
// two parameters are the months and the account page's link. The number is never stored or logged.

export interface DormantDue {
  user_id: string;
  months: number;
  phone: string;
}

/** The Cloud API body for one warning (exported for tests). */
export function dormantBody(d: DormantDue, template: string, site: string) {
  const link = `${site.replace(/\/$/, '')}/account/`;
  return {
    messaging_product: 'whatsapp',
    to: d.phone.replace(/^\+/, ''),
    type: 'template',
    template: {
      name: template,
      // Like the email warning, in English until accounts keep a language.
      language: { code: 'en' },
      components: [
        {
          type: 'body',
          parameters: [
            { type: 'text', text: String(d.months) },
            { type: 'text', text: link }
          ]
        }
      ]
    }
  };
}
