import { describe, expect, it } from 'vitest';
import {
  CIRCUIT,
  describeCheck,
  onlyCircuitStatusChanged,
  summariseCircuit,
  withCircuitStatus
} from './circuits';
import type { GitHub } from './github';
import { possibleDecisions } from './kinds';
import { checkMerge } from './merge';
import text from '../../../../content/circuits/led-resistor.json?raw';

describe('lab circuits in the back office (electronics lab EL-e1)', () => {
  it('summarises a circuit: parts, wires and its challenge in plain words', () => {
    const c = summariseCircuit('led-resistor', text);
    expect(c).toMatchObject({
      id: 'led-resistor',
      status: 'in_review',
      reviewedBy: null,
      buildTestedBy: 'n/a',
      parts: 'battery, resistor, led',
      wires: 2,
      steps: 4
    });
    expect(c.goal).toEqual([
      'A led is on (lit, sounding or turning)',
      'At most 20 mA through every led',
      'Nothing burns out or gets hot'
    ]);
    expect(describeCheck({ check: 'only_when_pressed', part: 'buzzer' })).toBe(
      'A buzzer is on only while the switch is on or the button is pressed'
    );
    expect(describeCheck({ check: 'on', part: 'led', count: 2 })).toBe('2 of the leds are on');
    expect(describeCheck({ check: 'only_when_light', part: 'led' })).toBe(
      'A led is on only when light shines on the light sensor'
    );
    // No build test is offered.
    expect(possibleDecisions(c)).toEqual(['approved', 'changes_requested']);
  });

  it('approving changes only the status lines', () => {
    const c = summariseCircuit('led-resistor', text);
    const after = withCircuitStatus(text, CIRCUIT.after(c, 'approved', 'Reviewer 3'));
    expect(after).toContain('"status": "published"');
    expect(after).toContain('"reviewed_by": "Reviewer 3"');
    expect(onlyCircuitStatusChanged(text, after)).toBe(true);
    expect(onlyCircuitStatusChanged(text, after.replace('"volts": 4.5', '"volts": 6'))).toBe(false);
    expect(() => withCircuitStatus('{\n  "id": "x"\n}', { status: 'published' })).toThrow(
      /no "status" line/
    );
  });

  it('auto-merges a circuit pull request only when just the status lines change', async () => {
    const gh = (after: string) =>
      ({
        getPull: async () => ({
          number: 1,
          state: 'open',
          title: 't',
          user: { login: 'app[bot]' },
          head: { sha: 'h', ref: 'admin/circuit-led-resistor-20261208-120000' },
          base: { ref: 'main' },
          html_url: 'u'
        }),
        pullFiles: async () => [
          { filename: 'content/circuits/led-resistor.json', status: 'modified' }
        ],
        readFile: async (_p: string, ref?: string) => ({
          text: ref === 'h' ? after : text,
          sha: 'x'
        }),
        checks: async () => 'passed'
      }) as unknown as GitHub;
    const opts = { appLogin: 'app[bot]', decided: async () => true };
    const approved = withCircuitStatus(text, { status: 'published', reviewedBy: 'Reviewer 3' });
    expect((await checkMerge(gh(approved), 1, opts)).ok).toBe(true);
    const r = await checkMerge(gh(approved.replace('"ohms": 220', '"ohms": 10')), 1, opts);
    expect(r.waiting.join()).toMatch(/more than the status lines/);
  });
});
