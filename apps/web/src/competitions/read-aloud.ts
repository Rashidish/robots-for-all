// Read aloud on event passes, My event and Follow (event builder EV-96, EV-VA-c; voice VO-8, VO-9):
// what each card says, built from the words already on it, for the shared read-aloud button
// (GuideSpeak: a reviewed phrase recording when there is one, else the phone's voice). Only
// moderated nicknames are spoken: a team name that waits for its check is left out (My event and
// Follow never receive one; a pass says so with team_checked). Every voice that is not a human
// recording is labelled "voice made with AI". Browser-safe: no build-time imports.
import type { GuideVoice } from '../guides/read-aloud';
import type { EventPass } from './passes';

/** What a page hands its read-aloud buttons: the event voice switch and its phrases. */
export type EventVoice = GuideVoice;

/** The read-aloud button's words, from the page's comp_read_* labels. */
export function readWords(t: (key: string) => string): Record<string, string> {
  return {
    guide_read_aloud: t('comp_read_aloud'),
    guide_read_stop: t('comp_read_stop'),
    read_voice_ai: t('comp_read_voice_ai'),
    // The phone's voice is not a human recording either (EV-96).
    read_phone_voice: t('comp_read_phone_voice')
  };
}

/** Joins the parts that have words into sentences, each ending in a full stop. */
export function sentences(parts: readonly (string | null | undefined | false)[]): string {
  return parts
    .map((p) =>
      p
        ? p
            .replace(/\s+/g, ' ')
            .replace(/[\s:]+$/, '')
            .trim()
        : ''
    )
    .filter((p) => p !== '' && !/^[\s:·.,–-]*$/.test(p))
    .map((p) => (/[.!?]$/.test(p) ? p : `${p}.`))
    .join(' ');
}

/** The team name to say: only once it has passed its check. */
export const spokenTeam = (p: Pick<EventPass, 'team_name' | 'team_checked'>): string | null =>
  p.team_checked === true && p.team_name ? p.team_name : null;

/** What a pass says: the event, the kind of pass (the team only when checked), its tables. */
export function passSpoken(
  p: EventPass,
  t: (key: string) => string,
  tables: readonly { code: string; place: string }[] = [],
  closed: string | null = null
): string {
  const team = spokenTeam(p);
  const kind =
    p.kind === 'team'
      ? team
        ? `${t('comp_pass_team')}: ${team}`
        : t('comp_pass_team')
      : p.kind === 'ticket'
        ? `${t('comp_pass_ticket')}: ${p.ticket ?? ''}`
        : `${t('comp_pass_staff')}: ${(p.roles ?? []).map((r) => t(`comp_pass_role_${r}`)).join(', ')}`;
  return sentences([
    p.title,
    kind,
    ...tables.map((x) => `${x.code}: ${x.place.replaceAll(' · ', ', ')}`),
    closed
  ]);
}
