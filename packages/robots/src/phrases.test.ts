// The robot's phrases (VO-S): one list, the say block's numbers, the words and the on-screen call.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../../content/i18n/en.json';
import { SAY_PHRASES } from '../../blocks/src/extra';
import { rfaRobotPy } from './module';
import { phraseAt, phraseKey, ROBOT_PHRASES } from './phrases';
import { parseRobotCall, parseSayCall, SIMULATOR_RFA_ROBOT_PY } from './simulator';
import { buildProfile } from './profile';

describe('robot phrases', () => {
  it('the say block numbers the same phrases, each with words', () => {
    expect([...SAY_PHRASES]).toEqual([...ROBOT_PHRASES]);
    for (const id of ROBOT_PHRASES) {
      expect((en as Record<string, string>)[phraseKey(id)]).toBeTruthy();
      expect(id).toMatch(/^[a-z]+(_[a-z]+)*$/);
    }
    expect(phraseAt(2)).toBe('too_close');
    expect(phraseAt(99)).toBeNull();
    expect(phraseAt(1.5)).toBeNull();
  });

  it('the on-screen robot sends a say call; it is no robot call', () => {
    expect(SIMULATOR_RFA_ROBOT_PY).toContain(
      'def say(phrase):\n    _rfa_sim.call("say", int(phrase))'
    );
    expect(parseSayCall({ call: 'say', value: 2 })).toBe(2);
    expect(parseSayCall({ call: 'say', value: 42 })).toBeNull();
    expect(parseSayCall({ call: 'pen', value: 1 })).toBeNull();
    expect(parseRobotCall({ call: 'say', value: 2 })).toBeNull();
  });

  it('the real robot keeps say, so programs run there too, but stays silent', () => {
    const file = join(import.meta.dirname, '../../../content/robots/l9110s-basic.json');
    const py = rfaRobotPy(buildProfile(JSON.parse(readFileSync(file, 'utf8'))));
    expect(py).toMatch(/def say\(phrase\):\n(?:\s+#.*\n)?\s+pass/);
  });
});
