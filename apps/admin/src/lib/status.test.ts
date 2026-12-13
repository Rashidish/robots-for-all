import { describe, expect, it } from 'vitest';
import { nowMinute, sameStatus, statusFromForm } from './status';
import { SERVICES } from '../../../../packages/settings/src/status';

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const s of SERVICES) f.set(`service_${s}`, 'ok');
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const when = new Date('2027-01-06T08:30:41Z');

describe('Configuration → Status (RS-12)', () => {
  it('writes the time to the minute in UTC', () => {
    expect(nowMinute(when)).toBe('2027-01-06T08:30Z');
  });

  it('builds a checked file from the form', () => {
    const { text, problems } = statusFromForm(
      form({ service_helper: 'down', note_en: '  The AI helper is resting; lessons work.  ' }),
      when
    );
    expect(problems).toEqual([]);
    const spec = JSON.parse(text) as {
      updated: string;
      services: Record<string, string>;
      note: unknown;
    };
    expect(spec.updated).toBe('2027-01-06T08:30Z');
    expect(spec.services['helper']).toBe('down');
    expect(spec.note).toEqual({ en: 'The AI helper is resting; lessons work.' });
    expect(text.endsWith('}\n')).toBe(true);
  });

  it('no words means no note; a bad state is a problem', () => {
    const { text } = statusFromForm(form({}), when);
    expect((JSON.parse(text) as { note: unknown }).note).toBeNull();
    const bad = statusFromForm(form({ service_store: 'on fire' }), when);
    expect(bad.problems.map((p) => p.path)).toEqual(['$.services.store']);
  });

  it('only the time changing is no change', () => {
    const a = JSON.parse(statusFromForm(form({}), when).text) as unknown;
    const b = JSON.parse(statusFromForm(form({}), new Date('2027-02-01T00:00Z')).text) as unknown;
    expect(sameStatus(a, b)).toBe(true);
    const c = JSON.parse(statusFromForm(form({ service_site: 'down' }), when).text) as unknown;
    expect(sameStatus(a, c)).toBe(false);
  });
});
