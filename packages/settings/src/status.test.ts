import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildStatus, checkStatus, overall, SERVICES, type Status } from './status';

const file: unknown = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../../content/site/status.json'), 'utf8')
);
const good = (): Status => ({
  updated: '2027-01-06T08:30Z',
  services: Object.fromEntries(SERVICES.map((s) => [s, 'ok'])) as Status['services'],
  note: null
});

describe('status file (RS-12)', () => {
  it('the committed file passes', () => {
    expect(checkStatus(file)).toEqual([]);
    expect(overall(buildStatus(file))).toBe('ok');
  });

  it('needs every part with a known state, and nothing else', () => {
    const s = good() as unknown as { services: Record<string, unknown> };
    delete s.services['helper'];
    s.services['site'] = 'broken';
    s.services['moon'] = 'ok';
    const paths = checkStatus(s).map((p) => p.path);
    expect(paths).toEqual(['$.services.moon', '$.services.site', '$.services.helper']);
  });

  it('checks the time', () => {
    expect(checkStatus({ ...good(), updated: '2027-13-45T99:99Z' })[0]?.path).toBe('$.updated');
    expect(checkStatus({ ...good(), updated: 'yesterday' })[0]?.path).toBe('$.updated');
  });

  it('a note needs English, site languages, plain short text', () => {
    expect(
      checkStatus({ ...good(), note: { en: 'Sign-in is slow; lessons still work.' } })
    ).toEqual([]);
    expect(checkStatus({ ...good(), note: {} }).map((p) => p.path)).toEqual(['$.note.en']);
    expect(checkStatus({ ...good(), note: { en: 'a', xx: 'b' } }).map((p) => p.path)).toEqual([
      '$.note.xx'
    ]);
    expect(checkStatus({ ...good(), note: { en: '<b>hi</b>' } })[0]?.path).toBe('$.note.en');
    expect(checkStatus({ ...good(), note: { en: 'x'.repeat(401) } })[0]?.path).toBe('$.note.en');
    expect(checkStatus({ ...good(), note: 'down' })[0]?.path).toBe('$.note');
  });

  it('refuses unknown fields and builds nothing bad', () => {
    expect(checkStatus({ ...good(), extra: 1 })[0]?.path).toBe('$.extra');
    expect(() => buildStatus({})).toThrow(/status\.json/);
  });

  it('the headline is the worst state', () => {
    const s = good();
    s.services.store = 'maintenance';
    expect(overall(s)).toBe('maintenance');
    s.services.helper = 'degraded';
    expect(overall(s)).toBe('degraded');
    s.services.accounts = 'down';
    expect(overall(s)).toBe('down');
  });
});
