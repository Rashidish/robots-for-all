import { describe, expect, it } from 'vitest';
import { CONTROLLER, CONTROLLER_CHECKLIST, summariseController } from './controllers';
import type { GitHub } from './github';
import { possibleDecisions } from './kinds';
import { checkMerge } from './merge';
import { withCircuitStatus } from './circuits';
import text from '../../../../content/controllers/esp32.json?raw';

describe('controller profiles in the back office (electronics lab EL-j2e)', () => {
  it('summarises a profile: part, pins, pins to avoid, on-screen pins and flashing', () => {
    const c = summariseController('esp32', text);
    expect(c).toMatchObject({
      id: 'esp32',
      status: 'in_review',
      reviewedBy: null,
      buildTestedBy: 'n/a',
      part: 'esp-devkit',
      volts: 3.3,
      screen: 'P0 → GPIO25, P1 → GPIO26, P2 → GPIO27',
      flash: 'raw-repl-serial; set up from: computer, phone'
    });
    expect(c.avoid).toContain('GPIO6 (flash)');
    expect(c.pins).toBeGreaterThan(10);
  });

  it('approving publishes it with the reviewer; only the status lines change', () => {
    expect(CONTROLLER.path('esp32')).toBe('content/controllers/esp32.json');
    const after = CONTROLLER.after(summariseController('esp32', text), 'approved', 'R. Reviewer');
    const out = CONTROLLER.withStatus(text, after);
    expect(JSON.parse(out)).toMatchObject({ status: 'published', reviewed_by: 'R. Reviewer' });
    expect(CONTROLLER.onlyStatusChanged(text, out)).toBe(true);
    expect(possibleDecisions(summariseController('esp32', text))).not.toContain('build_tested');
    expect(CONTROLLER_CHECKLIST.map((c) => c.key)).toEqual([
      'pins_right',
      'avoid_right',
      'volts_safe',
      'flash_steps',
      'part_price'
    ]);
  });

  it('merges a status-only change to a profile from the back office', async () => {
    const gh = (after: string) =>
      ({
        getPull: async () => ({
          number: 1,
          state: 'open',
          title: 't',
          user: { login: 'app[bot]' },
          head: { sha: 'h', ref: 'admin/controller-esp32-20261217-120000' },
          base: { ref: 'main' },
          html_url: 'u'
        }),
        pullFiles: async () => [{ filename: 'content/controllers/esp32.json', status: 'modified' }],
        readFile: async (_p: string, ref?: string) => ({
          text: ref === 'h' ? after : text,
          sha: 'x'
        }),
        checks: async () => 'passed'
      }) as unknown as GitHub;
    const opts = { appLogin: 'app[bot]', decided: async () => true };
    const approved = withCircuitStatus(text, { status: 'published', reviewedBy: 'Reviewer 3' });
    expect((await checkMerge(gh(approved), 1, opts)).ok).toBe(true);
  });
});
