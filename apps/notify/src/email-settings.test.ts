// EMAIL-SMTP (owner, 2026-12-27; docs/deploy.md §11): the committed email settings are the owner's
// mailbox at Domains.co.za, and they send nothing until the password secret is set.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type EmailEnv, smtpConfig } from './email';

const text = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
// The file has whole-line comments only.
const config = JSON.parse(
  text
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n')
) as { vars: Record<string, string> };
const vars = config.vars as EmailEnv & Record<string, string>;

describe('the platform email settings', () => {
  it('use the host name with a valid certificate, port 465 and the info mailbox', () => {
    expect(vars.EMAIL_SMTP_HOST).toBe('cp58.domains.co.za');
    expect(vars.EMAIL_SMTP_PORT).toBe('465');
    expect(vars.EMAIL_FROM).toBe('info@robotsforall.org.za');
    expect(vars.EMAIL_FROM_NAME).toBe('Robots For All');
    expect(vars.EMAIL_HOURLY_LIMIT).toBe('60');
    expect(vars.EMAIL_SMTP_USER).toBe('');
  });

  it('keep no password in the file', () => {
    expect(vars).not.toHaveProperty('EMAIL_SMTP_PASSWORD');
    expect(text).not.toMatch(/PASSWORD"\s*:/);
  });

  it('send nothing until the password secret is set, then log in as the sender', () => {
    expect(smtpConfig(vars)).toBeNull();
    const ready = smtpConfig({ ...vars, EMAIL_SMTP_PASSWORD: 'set-by-wrangler' });
    expect(ready).toMatchObject({
      host: 'cp58.domains.co.za',
      port: 465,
      user: 'info@robotsforall.org.za',
      fromName: 'Robots For All',
      hourlyLimit: 60
    });
  });
});
