import { describe, expect, it, vi } from 'vitest';
import { partnerSwitches, partnerWords, saveSignupTicks } from './partner-register';

const labels = {
  partner_register_tick: 'Add {name} to the register.',
  partner_register_mailing: 'Also send {name} the STEM Brief.',
  partner_register_your_org: 'your organisation'
};

describe('partners register ticks (FR-b3)', () => {
  it('fills in the name, or "your organisation" until one is typed', () => {
    expect(partnerWords(labels, ' Ubuntu Trust ').register).toBe(
      'Add Ubuntu Trust to the register.'
    );
    expect(partnerWords(labels, '').mailing).toBe('Also send your organisation the STEM Brief.');
  });

  it('shows the mailing tick only while both switches are on', async () => {
    const client = (on: string[]) => ({
      rpc: vi.fn(async (_fn: string, args?: Record<string, unknown>) =>
        on.includes(String(args?.['p_key']))
      )
    });
    expect(await partnerSwitches(client([]) as never)).toEqual({ open: false, mailing: false });
    expect(await partnerSwitches(client(['partners_mailing_register']) as never)).toEqual({
      open: false,
      mailing: false
    });
    expect(
      await partnerSwitches(
        client(['partner_register_signups', 'partners_mailing_register']) as never
      )
    ).toEqual({ open: true, mailing: true });
  });

  it('records nothing when the register tick is left off', async () => {
    const rpc = vi.fn(async () => null);
    await saveSignupTicks({ rpc } as never, 'org-1', false, true);
    expect(rpc).not.toHaveBeenCalled();
    await saveSignupTicks({ rpc } as never, 'org-1', true, false);
    expect(rpc).toHaveBeenCalledWith('set_partner_register', {
      p_org: 'org-1',
      p_on: true,
      p_mailing: false
    });
  });
});
