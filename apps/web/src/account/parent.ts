// Parent engagement PE-b (spec PE-7, PE-11): the parent's channels for the weekly question, in
// order of preference, and the in-app inbox. The database keeps the consent record per channel
// (migration 0062); this file holds what the screens need.

/** The version of the weekly-question notice the parent agrees to (shown next to the choices). */
export const PARENT_NOTICE_VERSION = '1.0';

export const CHANNELS = ['whatsapp', 'sms', 'email', 'inbox'] as const;
export type Channel = (typeof CHANNELS)[number];
/** Channels that need the parent's phone number. */
export const PHONE_CHANNELS: readonly Channel[] = ['whatsapp', 'sms'];

export interface ParentSettings {
  is_parent: boolean;
  saved: boolean;
  channels: Channel[];
  send_day: number;
  show_nickname: boolean;
  phone: string | null;
  consents: Partial<Record<Channel, { given: boolean; at: string; notice: string }>>;
}

export type Reply = 'did_it' | 'not_yet' | 'help';

export interface ParentMessage {
  id: string;
  kind: 'question' | 'badge' | 'notice';
  nickname: string | null;
  lesson_id: string | null;
  body: string;
  language: string;
  created_at: string;
  reply: Reply | null;
  teacher_told: boolean;
  can_reply: boolean;
  can_tell_teacher: boolean;
}

/**
 * A South African or international phone number in the form the database keeps (+27821234567),
 * or null when it isn't one. Spaces, dashes and brackets are ignored; 082… becomes +2782….
 */
export function normalisePhone(input: string): string | null {
  const s = input.replace(/[\s\-().]/g, '');
  let out: string;
  if (/^0[1-9]\d{8}$/.test(s)) out = `+27${s.slice(1)}`;
  else if (/^27[1-9]\d{8}$/.test(s)) out = `+${s}`;
  else if (/^00[1-9]\d{7,14}$/.test(s)) out = `+${s.slice(2)}`;
  else out = s;
  return /^\+[1-9]\d{7,14}$/.test(out) ? out : null;
}

/** The chosen channels in order, the inbox always last unless the parent moved it. */
export function withInbox(chosen: readonly Channel[]): Channel[] {
  const list = chosen.filter((c, i) => chosen.indexOf(c) === i);
  return list.includes('inbox') ? list : [...list, 'inbox'];
}

/** Moves a chosen channel one place earlier (-1) or later (+1) in the order of preference. */
export function moveChannel(list: readonly Channel[], channel: Channel, by: -1 | 1): Channel[] {
  const out = [...list];
  const i = out.indexOf(channel);
  const j = i + by;
  if (i < 0 || j < 0 || j >= out.length) return out;
  [out[i], out[j]] = [out[j] as Channel, out[i] as Channel];
  return out;
}

/** True when the choices need a phone number. */
export const needsPhone = (list: readonly Channel[]): boolean =>
  list.some((c) => PHONE_CHANNELS.includes(c));
