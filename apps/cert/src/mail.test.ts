import { describe, expect, it } from 'vitest';
import { mailerFrom, words } from './mail';

describe('email to parents', () => {
  it('has no mailer until the mail queue key is set (EMAIL-CERT)', () => {
    expect(mailerFrom({})).toBeNull();
    expect(
      mailerFrom({
        SUPABASE_URL: 'https://db.test',
        SUPABASE_SERVICE_KEY: 's',
        MAIL_QUEUE_KEY: 'k'
      })
    ).not.toBeNull();
  });

  it('says not sent when the queue refuses the email', async () => {
    const refuse = (async () => new Response('{}', { status: 400 })) as unknown as typeof fetch;
    const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
    const mailer = mailerFrom(
      { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_KEY: 's', MAIL_QUEUE_KEY: key },
      refuse
    );
    expect(await mailer?.send('parent@example.org', 'Subject', 'Words')).toBe(false);
  });

  it('fills the message in the class language, falling back to English', () => {
    const values = {
      organisation: 'Sizwe Primary',
      class: 'Grade 4B',
      link: 'https://x/enrol/confirm/#t'
    };
    expect(words('en', 'email_enrol_body', values)).toContain('Sizwe Primary');
    expect(words('en', 'email_enrol_body', values)).toContain('https://x/enrol/confirm/#t');
    expect(words('zu', 'email_enrol_subject', values)).not.toBe(
      words('en', 'email_enrol_subject', values)
    );
    expect(words('xh', 'email_enrol_subject', values)).toBe(
      words('en', 'email_enrol_subject', values)
    );
  });
});
