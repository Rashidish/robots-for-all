// Email (parent engagement PE-10, assessment ASM-3b): the provider is the owner's mailbox host,
// sending through its SMTP login (ADR-0021). The adapter is added once the owner gives the
// server, port and sender address; the password is a secret on this Worker only. Until then
// every email reports "not set up": parent emails fall back to the next channel at once, and the
// district's emails stay queued and are tried again on the next run.
import type { SendResult } from './whatsapp';

export interface EmailEnv {
  EMAIL_PROVIDER?: string;
}

export interface Email {
  to: string;
  subject: string;
  text: string;
  /** Extra headers, e.g. List-Unsubscribe on every newsletter (NL-3). */
  headers?: Record<string, string>;
}

/** Sends one email. Not built yet: always "not set up" (retried on the next run). */
export function sendEmail(env: EmailEnv): Promise<SendResult> {
  return Promise.resolve({
    ok: false,
    final: false,
    error: env.EMAIL_PROVIDER
      ? `email provider "${env.EMAIL_PROVIDER}" not built yet`
      : 'not set up'
  });
}
