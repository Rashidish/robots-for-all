// Funders register FR-b3 (FR-16a): the two optional ticks' words, with the organisation's name in
// them ("your organisation" until a name is typed), and the switches that show them at sign-up.
import type { AccountClient } from './client';

/** The register tick and the mailing tick, with the organisation's name filled in. */
export function partnerWords(
  labels: Record<string, string>,
  name: string
): { register: string; mailing: string } {
  const who = name.trim() || (labels['partner_register_your_org'] ?? 'your organisation');
  const fill = (key: string) => (labels[key] ?? key).replaceAll('{name}', who);
  return { register: fill('partner_register_tick'), mailing: fill('partner_register_mailing') };
}

/** Whether the sign-up form shows the ticks: { open, mailing } from the two legal switches. */
export async function partnerSwitches(
  client: Pick<AccountClient, 'rpc'>
): Promise<{ open: boolean; mailing: boolean }> {
  const on = async (key: string) =>
    (await client.rpc<boolean | null>('legal_switch_on', { p_key: key }).catch(() => null)) ===
    true;
  const open = await on('partner_register_signups');
  return { open, mailing: open && (await on('partners_mailing_register')) };
}

/** After a sign-up: record the ticks (nothing when the register tick is left off). */
export async function saveSignupTicks(
  client: Pick<AccountClient, 'rpc'>,
  org: string,
  register: boolean,
  mailing: boolean
): Promise<void> {
  if (!register || !org) return;
  await client.rpc('set_partner_register', { p_org: org, p_on: true, p_mailing: mailing });
}
