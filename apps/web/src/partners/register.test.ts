import { describe, expect, it } from 'vitest';
import en from '../../../../content/i18n/en.json';
import { registerOpen, setRegister, showSetting, tickText } from './register';

const labels = en as Record<string, string>;

describe('the partners register tick (FR-b3a, FR-16a)', () => {
  it('names the organisation, or says "your organisation" while none is typed', () => {
    expect(tickText(labels, ' Ubuntu Robotics Trust ')).toMatch(
      /^Add Ubuntu Robotics Trust to Robots For All's partners register: /
    );
    expect(tickText(labels, '')).toMatch(/^Add your organisation to /);
    expect(tickText(labels, 'X')).toContain('We never sell it.');
    expect(tickText(labels, 'X')).toContain('privacy@robotsforall.org.za');
  });

  it('shows the setting while the register is open or the organisation is in it', () => {
    expect(showSetting(null)).toBe(false);
    expect(showSetting({ open: false, on: false })).toBe(false);
    expect(showSetting({ open: false, on: true })).toBe(true);
    expect(showSetting({ open: true, on: false })).toBe(true);
  });

  it('asks the database, sending the wording version with a tick', async () => {
    const calls: [string, unknown][] = [];
    const client = {
      rpc: async <T>(fn: string, args?: Record<string, unknown>) => {
        calls.push([fn, args]);
        return true as T;
      }
    };
    expect(await registerOpen(client)).toBe(true);
    await setRegister(client, 'org-1', true);
    expect(calls).toEqual([
      ['legal_switch_on', { p_key: 'partner_register_signups' }],
      ['set_partner_register', { p_org: 'org-1', p_on: true, p_wording: '0.1' }]
    ]);
  });

  it('keeps the tick hidden when the switch cannot be read', async () => {
    const client = {
      rpc: async () => {
        throw new Error('offline');
      }
    };
    expect(await registerOpen(client)).toBe(false);
  });
});
