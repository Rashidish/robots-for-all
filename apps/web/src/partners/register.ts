// Partners and funders register FR-b3a (funders register FR-16a, migration 0385): a foundation or
// outside organiser's admin may tick, unticked by default, to be added to the partners register.
// Signing up works without it. The database refuses a tick while the partner_register_signups
// legal switch is off, and copies organisation details only, never the person.

/** The version of the FR-16a wording shown with the tick. */
export const REGISTER_WORDING = '0.1';

/** The legal switch the tick waits for. */
export const REGISTER_SWITCH = 'partner_register_signups';

/** Who may tick: only these kinds of organisation sign up as partners. */
export const REGISTER_KINDS = ['foundation', 'organiser'] as const;

export interface RegisterState {
  open: boolean;
  on: boolean;
}

/** The tick's words, with the organisation's name (or "your organisation" while none is typed). */
export function tickText(labels: Record<string, string>, name: string): string {
  const named = name.trim() || (labels['account_partner_register_yours'] ?? 'your organisation');
  return (labels['account_partner_register_tick'] ?? '').replace('{name}', named);
}

/** Whether the settings show at all: while the register is open, or the organisation is in it. */
export const showSetting = (s: RegisterState | null): boolean => s !== null && (s.open || s.on);

interface Rpc {
  rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T>;
}

/** Whether the sign-up form shows the tick (the legal switch is on). */
export async function registerOpen(client: Rpc): Promise<boolean> {
  try {
    return (
      (await client.rpc<boolean | null>('legal_switch_on', { p_key: REGISTER_SWITCH })) === true
    );
  } catch {
    return false;
  }
}

/** Ticks or unticks; unticking deletes the register entry. */
export const setRegister = (client: Rpc, org: string, on: boolean) =>
  client.rpc('set_partner_register', { p_org: org, p_on: on, p_wording: REGISTER_WORDING });
