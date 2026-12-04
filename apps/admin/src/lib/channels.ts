// Communications → Channels (parent engagement PE-13, PE-14, PE-17): turns the forms into the
// changes the database takes (channel_settings_update, migration 0065) and shapes the dashboard.
// The database checks the owner role and the ranges and writes the audit log; provider keys are
// Worker secrets (docs/deploy.md §11) and never shown here.

export const CHANNELS = ['whatsapp', 'sms', 'email'] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_LABELS: Record<Channel, string> = {
  whatsapp: 'WhatsApp',
  sms: 'SMS',
  email: 'Email'
};

export interface ChannelRow {
  channel: Channel;
  enabled: boolean;
  month_messages: number;
  month_budget_cents: number;
  cost_cents: number;
  warn_percent: number;
  sent: number;
  spend_cents: number;
  warned: boolean;
}
export interface General {
  per_parent_week: number;
  quiet_from: number;
  quiet_to: number;
}
export interface Settings {
  channels: ChannelRow[];
  general: General;
}

const RAND = /^\d+(\.\d{1,2})?$/;
const cents = (raw: string) => Math.round(Number(raw) * 100);
const whole = (raw: string, min: number, max: number) =>
  /^\d+$/.test(raw) && Number(raw) >= min && Number(raw) <= max ? Number(raw) : null;

type Changes = Record<string, number | boolean>;

/** One channel's form: the changes to send, and any problems (nothing is sent while there are). */
export function channelChanges(
  form: FormData,
  current: ChannelRow
): { changes: Changes; problems: string[] } {
  const problems: string[] = [];
  const changes: Changes = {};
  const get = (k: string) => String(form.get(k) ?? '').trim();
  const set = (k: keyof ChannelRow, v: number | boolean) => {
    if (current[k] !== v) changes[k] = v;
  };
  set('enabled', form.get('enabled') === 'on');
  const messages = whole(get('month_messages'), 0, 10_000_000);
  if (messages === null) problems.push('Messages a month: a whole number from 0 to 10 000 000.');
  else set('month_messages', messages);
  const warn = whole(get('warn_percent'), 1, 100);
  if (warn === null) problems.push('Warning level: a percentage from 1 to 100.');
  else set('warn_percent', warn);
  for (const [field, key, max, label] of [
    ['month_budget_rand', 'month_budget_cents', 1_000_000, 'Monthly budget'],
    ['cost_rand', 'cost_cents', 100, 'Cost of one message']
  ] as const) {
    const raw = get(field);
    if (!RAND.test(raw) || Number(raw) > max)
      problems.push(`${label}: an amount in rand up to ${max}, e.g. 0.85.`);
    else set(key, cents(raw));
  }
  if (changes['enabled'] === true && (messages ?? current.month_messages) === 0)
    problems.push('Set a message cap above 0 before switching the channel on.');
  return { changes: problems.length ? {} : changes, problems };
}

/** The general form: per-parent limit and quiet hours. */
export function generalChanges(
  form: FormData,
  current: General
): { changes: Changes; problems: string[] } {
  const problems: string[] = [];
  const changes: Changes = {};
  for (const [key, min, max, label] of [
    ['per_parent_week', 1, 2, 'Messages per parent a week: 1 or 2.'],
    ['quiet_from', 0, 23, 'Quiet from: an hour from 0 to 23.'],
    ['quiet_to', 0, 23, 'Quiet until: an hour from 0 to 23.']
  ] as const) {
    const v = whole(String(form.get(key) ?? '').trim(), min, max);
    if (v === null) problems.push(label);
    else if (v !== current[key]) changes[key] = v;
  }
  return { changes: problems.length ? {} : changes, problems };
}

export interface DayRow {
  day: string;
  channel: Channel;
  sent: number;
  delivered: number;
  failed: number;
  spend_cents: number;
}
export interface Dashboard {
  days: DayRow[];
  opt_outs: { day: string; channel: Channel; n: number }[];
  reached: number;
  spend_cents: number;
}

/** Totals per channel over the days shown, with opt-outs. */
export function channelTotals(d: Dashboard) {
  const out = Object.fromEntries(
    CHANNELS.map((c) => [c, { sent: 0, delivered: 0, failed: 0, spend_cents: 0, opt_outs: 0 }])
  ) as Record<
    Channel,
    { sent: number; delivered: number; failed: number; spend_cents: number; opt_outs: number }
  >;
  for (const r of d.days) {
    const t = out[r.channel];
    t.sent += r.sent;
    t.delivered += r.delivered;
    t.failed += r.failed;
    t.spend_cents += r.spend_cents;
  }
  for (const o of d.opt_outs) out[o.channel].opt_outs += o.n;
  return out;
}

/** Spend this month per parent reached, in cents, or null when nobody was reached. */
export const costPerParent = (d: Dashboard): number | null =>
  d.reached > 0 ? Math.round(d.spend_cents / d.reached) : null;

export const rand = (cents: number) => `R${(cents / 100).toFixed(2)}`;
