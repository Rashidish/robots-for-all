import { describe, expect, it } from 'vitest';
import {
  channelChanges,
  channelTotals,
  type ChannelRow,
  costPerParent,
  generalChanges,
  rand
} from './channels';

const row: ChannelRow = {
  channel: 'whatsapp',
  enabled: false,
  month_messages: 0,
  month_budget_cents: 0,
  cost_cents: 0,
  warn_percent: 80,
  sent: 0,
  spend_cents: 0,
  warned: false
};
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

describe('Communications → Channels (PE-13)', () => {
  it('turns a channel form into changes in cents', () => {
    expect(
      channelChanges(
        form({
          enabled: 'on',
          month_messages: '2000',
          warn_percent: '80',
          month_budget_rand: '1500',
          cost_rand: '0.85'
        }),
        row
      )
    ).toEqual({
      changes: { enabled: true, month_messages: 2000, month_budget_cents: 150000, cost_cents: 85 },
      problems: []
    });
  });

  it('refuses bad numbers, and switching on with no cap', () => {
    const r = channelChanges(
      form({
        enabled: 'on',
        month_messages: '0',
        warn_percent: '120',
        month_budget_rand: 'x',
        cost_rand: '1'
      }),
      row
    );
    expect(r.changes).toEqual({});
    expect(r.problems).toEqual([
      'Warning level: a percentage from 1 to 100.',
      'Monthly budget: an amount in rand up to 1000000, e.g. 0.85.',
      'Set a message cap above 0 before switching the channel on.'
    ]);
  });

  it('the general form: per-parent limit 1 or 2 and quiet hours', () => {
    const now = { per_parent_week: 1, quiet_from: 19, quiet_to: 7 };
    expect(
      generalChanges(form({ per_parent_week: '2', quiet_from: '19', quiet_to: '6' }), now)
    ).toEqual({
      changes: { per_parent_week: 2, quiet_to: 6 },
      problems: []
    });
    expect(
      generalChanges(form({ per_parent_week: '3', quiet_from: '24', quiet_to: '6' }), now).problems
    ).toHaveLength(2);
  });

  it('dashboard totals, opt-outs and cost per parent reached (PE-14)', () => {
    const d = {
      days: [
        {
          day: '2027-01-16',
          channel: 'whatsapp' as const,
          sent: 10,
          delivered: 9,
          failed: 1,
          spend_cents: 850
        },
        {
          day: '2027-01-09',
          channel: 'whatsapp' as const,
          sent: 5,
          delivered: 5,
          failed: 0,
          spend_cents: 425
        }
      ],
      opt_outs: [{ day: '2027-01-16', channel: 'whatsapp' as const, n: 2 }],
      reached: 12,
      spend_cents: 1275
    };
    expect(channelTotals(d).whatsapp).toEqual({
      sent: 15,
      delivered: 14,
      failed: 1,
      spend_cents: 1275,
      opt_outs: 2
    });
    expect(channelTotals(d).sms.sent).toBe(0);
    expect(costPerParent(d)).toBe(106);
    expect(costPerParent({ ...d, reached: 0 })).toBeNull();
    expect(rand(106)).toBe('R1.06');
  });
});
