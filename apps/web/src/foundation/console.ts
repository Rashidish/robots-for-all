// The Foundation console (foundations FO-a2, spec FO-1 to FO-5): small rules the page shares with
// its tests. The database checks every one of them again (migration 0161); these only explain
// problems before anything is sent.
import { readableOnWhite } from '../competitions/branding';

export const FOUNDATION_ROLES = [
  'admin',
  'content_editor',
  'content_checker',
  'facilitator'
] as const;
export type FoundationRole = (typeof FOUNDATION_ROLES)[number];

/** What my_foundations() returns for each foundation the person works in. */
export interface MyFoundation {
  id: string;
  name: string;
  role: FoundationRole;
  verified: boolean;
  mfa_needed: boolean;
  centres: number;
  classes: number;
  staff: number;
}

/** What the console shows: sign in, the authenticator step, waiting for verification, or work. */
export type Stage = 'mfa' | 'unverified' | 'admin' | 'facilitator' | 'staff';

export function stageOf(f: MyFoundation): Stage {
  if (f.mfa_needed) return 'mfa';
  if (!f.verified) return 'unverified';
  if (f.role === 'admin') return 'admin';
  if (f.role === 'facilitator') return 'facilitator';
  return 'staff';
}

/** Roles a foundation admin can invite by link (another admin too). */
export const INVITABLE: readonly FoundationRole[] = FOUNDATION_ROLES;

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Problems with the colours before saving: 'format' or 'contrast' per colour, none when blank. */
export function colourProblems(colours: string[]): ('format' | 'contrast' | null)[] {
  return colours.map((c) => {
    const v = c.trim();
    if (v === '') return null;
    if (!HEX.test(v)) return 'format';
    return readableOnWhite(v) ? null : 'contrast';
  });
}

/** The audit log's action as a label key: foundation.centre_saved → foundation_audit_centre_saved. */
export const auditKey = (action: string) =>
  `foundation_audit_${action.replace(/^foundation\./, '').replace(/[^a-z_]/g, '_')}`;
