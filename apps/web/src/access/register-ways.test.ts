import { describe, expect, it } from 'vitest';
import { REGISTER_KEYS, registerLabels } from './register-ways';
import { m } from '../i18n';

describe('registration-only areas (AP-a2c1)', () => {
  it('gives every register word, in the same words as the gate', () => {
    const labels = registerLabels(m as unknown as Record<string, unknown>);
    expect(Object.keys(labels).sort()).toEqual([...REGISTER_KEYS].sort());
    expect(labels['register_only_title']).toBe('Register free to use this');
    expect(labels['try_gate_register']).toBe(m.try_gate_register());
    expect(labels['try_gate_signin']).toBe(m.try_gate_signin());
  });

  it('leaves out a missing word rather than breaking', () => {
    expect(registerLabels({ try_gate_signin: () => 'Sign in' })).toEqual({
      try_gate_signin: 'Sign in'
    });
  });
});
