import { afterEach, describe, expect, it, vi } from 'vitest';
import { bodyNamesCsv, fetchEventNames, namedList } from './event-names';

afterEach(() => vi.unstubAllGlobals());

describe('namedList (EN-b2)', () => {
  const names = new Map([['Rocket', 'Thandi']]);
  it('puts names in for the nicknames that have one', () => {
    expect(namedList('Bolt, Rocket', names)).toBe('Bolt, Thandi');
    expect(namedList('Rocket', names)).toBe('Thandi');
  });
  it('leaves everything else alone', () => {
    expect(namedList('Bolt', names)).toBe('Bolt');
    expect(namedList('', names)).toBe('');
    expect(namedList(3, names)).toBe(3);
    expect(namedList('Rocket', new Map())).toBe('Rocket');
  });
});

describe('fetchEventNames', () => {
  it('asks for one event and place, and gives nothing when refused or offline', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ names: [{ nickname: 'Rocket', name: 'Thandi' }] }))
      );
    vi.stubGlobal('fetch', fetchMock);
    expect([...(await fetchEventNames('c1', 'sheets', 't1'))]).toEqual([['Rocket', 'Thandi']]);
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body as string)).toEqual({
      competition: 'c1',
      place: 'sheets'
    });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }));
    expect((await fetchEventNames('c1', 'sheets', 't1')).size).toBe(0);
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect((await fetchEventNames('c1', 'sheets', 't1')).size).toBe(0);
  });
});

describe('bodyNamesCsv (EN-c2)', () => {
  it('lists names by name with the nickname, safe for spreadsheets', () => {
    expect(
      bodyNamesCsv(
        [
          { nickname: 'Rocket', name: 'Thandi M.' },
          { nickname: '=Bolt', name: 'Ayanda, Jr' }
        ],
        ['Name', 'Nickname']
      )
    ).toBe('Name,Nickname\r\n"Ayanda, Jr",\'=Bolt\r\nThandi M.,Rocket');
  });
});
