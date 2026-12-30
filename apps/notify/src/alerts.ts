// Telemetry alerts to the back office's owners (resilience and security RS-g3a, RS-23 to RS-25;
// migration 0197). One plain-text email per alert when it opens (or rises to critical), when a
// critical one is escalated, and when it clears. It says which figure and how much, never a
// person, a secret or a link that works without signing in: the link opens the back office,
// behind Cloudflare Access and a passkey (RS-24). Back-office words, in English.

export interface AlertDue {
  alert_id: number;
  kind: 'opened' | 'escalated' | 'cleared';
  metric: string;
  about: string;
  unit: 'count' | 'bytes' | 'ms' | 'rand' | 'percent';
  quota: number | string | null;
  severity: 'warning' | 'critical';
  value: number | string;
  peak: number | string;
  opened_at: string;
  cleared_at: string | null;
  emails: string[];
}

const BYTES = ['B', 'KB', 'MB', 'GB', 'TB'];

/** A figure in its unit, in words. */
export function amount(unit: AlertDue['unit'], raw: number | string | null): string {
  const value = Number(raw);
  if (raw === null || !Number.isFinite(value)) return '—';
  if (unit === 'bytes') {
    let v = value;
    let i = 0;
    while (v >= 1024 && i < BYTES.length - 1) {
      v /= 1024;
      i += 1;
    }
    return `${i === 0 ? v : v.toFixed(1)} ${BYTES[i]}`;
  }
  if (unit === 'ms') return `${value} ms`;
  if (unit === 'rand') return `R${value.toFixed(2)}`;
  if (unit === 'percent') return `${value}%`;
  return String(value);
}

const sast = (iso: string) =>
  new Date(Date.parse(iso) + 2 * 3600000).toISOString().slice(0, 16).replace('T', ' ');

/** The subject and body of one alert email. */
export function alertEmail(d: AlertDue, adminUrl: string): { subject: string; text: string } {
  const level = d.severity === 'critical' ? 'Critical' : 'Warning';
  const quota = d.quota === null ? null : Number(d.quota);
  const pct = quota && quota > 0 ? Math.round((Number(d.value) / quota) * 100) : null;
  const now =
    amount(d.unit, d.value) +
    (quota ? ` of ${amount(d.unit, quota)}${pct === null ? '' : ` (${pct}%)`}` : '');
  const link = `${adminUrl.replace(/\/$/, '')}/capacity/`;
  if (d.kind === 'cleared') {
    return {
      subject: `Cleared: ${d.about}`,
      text: [
        `${d.about} is back under its watermark: now ${now}.`,
        `The ${level.toLowerCase()} alert opened ${sast(d.opened_at)} (South Africa) and cleared ${sast(d.cleared_at ?? d.opened_at)}; highest ${amount(d.unit, d.peak)}.`,
        `Capacity in the back office (sign-in needed): ${link}`
      ].join('\n\n')
    };
  }
  const escalated = d.kind === 'escalated';
  return {
    subject: `${escalated ? 'Not yet acknowledged: ' : ''}${level}: ${d.about}: ${now}`,
    text: [
      `${d.about}: ${now}.`,
      escalated
        ? 'Nobody has acknowledged this critical alert in 30 minutes, so it comes to you as the second contact.'
        : d.severity === 'critical'
          ? 'This is critical. If nobody acknowledges it in 30 minutes, the second contacts are told.'
          : 'A warning: the figure is over its warning mark.',
      `Open since ${sast(d.opened_at)} (South Africa); highest ${amount(d.unit, d.peak)}.`,
      `See it and acknowledge it in the back office (sign-in needed): ${link}`,
      'You get this because you are an owner of the Robots For All back office.'
    ].join('\n\n')
  };
}

/** A critical alert to text to owners' verified phones (RS-g3b1, migration 0401). */
export interface TextDue {
  alert_id: number;
  kind: 'opened' | 'escalated';
  about: string;
  unit: AlertDue['unit'];
  quota: number | string | null;
  value: number | string;
  phones: string[];
  /** The phones reached by SMS (RS-g3b2, migration 0574). */
  sms_phones?: string[];
}

/** A phone's code to send (RS-g3b1). */
export interface CodeDue {
  user_id: string;
  phone: string;
  code: string;
  /** By SMS instead of WhatsApp (RS-g3b2). */
  by_sms?: boolean;
}

/** The one line a critical alert's WhatsApp carries: the figure and how much, nothing else. */
export function alertLine(d: Pick<TextDue, 'kind' | 'about' | 'unit' | 'quota' | 'value'>) {
  const quota = d.quota === null ? null : Number(d.quota);
  const pct = quota && quota > 0 ? Math.round((Number(d.value) / quota) * 100) : null;
  const now =
    amount(d.unit, d.value) +
    (quota ? ` of ${amount(d.unit, quota)}${pct === null ? '' : ` (${pct}%)`}` : '');
  const line = `${d.kind === 'escalated' ? 'Not yet acknowledged: ' : ''}${d.about}: ${now}`;
  return line.replace(/\s+/g, ' ').trim().slice(0, 120);
}

/**
 * The approved alert template (English, back-office words): one parameter, the line. The
 * template's own fixed words say it is critical and to acknowledge it in the back office; no link.
 */
export function adminAlertBody(phone: string, line: string, template: string) {
  return {
    messaging_product: 'whatsapp',
    to: phone.replace(/^\+/, ''),
    type: 'template',
    template: {
      name: template,
      language: { code: 'en' },
      components: [{ type: 'body', parameters: [{ type: 'text', text: line }] }]
    }
  };
}

/** Meta's authentication template: the code in the body and in its copy-code button. */
export function adminCodeBody(phone: string, code: string, template: string) {
  return {
    messaging_product: 'whatsapp',
    to: phone.replace(/^\+/, ''),
    type: 'template',
    template: {
      name: template,
      language: { code: 'en' },
      components: [
        { type: 'body', parameters: [{ type: 'text', text: code }] },
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] }
      ]
    }
  };
}
