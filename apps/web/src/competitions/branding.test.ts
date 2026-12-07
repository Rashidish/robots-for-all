import { describe, expect, it } from 'vitest';
import {
  BRANDING_STORE,
  type Branding,
  contrastOnWhite,
  loadBranding,
  logoProblem,
  logoUrl,
  readableOnWhite,
  shows
} from './branding';

const pack: Branding = {
  on: ['event_page', 'badges'],
  runs_on: true,
  organiser: 'Sunrise Primary',
  organiser_logo: null,
  outside_name: null,
  outside_logo: null,
  colour: '#00594f',
  can_edit: false
};

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => m.set(k, v)
  };
};

describe('event branding (EV-26)', () => {
  it('checks colour contrast on white as WCAG (and the database) do', () => {
    expect(contrastOnWhite('#000000')).toBeCloseTo(21, 5);
    expect(contrastOnWhite('#ffffff')).toBeCloseTo(1, 5);
    expect(readableOnWhite('#767676')).toBe(true);
    expect(readableOnWhite('#777777')).toBe(false);
    expect(readableOnWhite('#00594F')).toBe(true);
    expect(readableOnWhite('gold')).toBe(false);
  });

  it('shows the pack only where the template puts it', () => {
    expect(shows(pack, 'event_page')).toBe(true);
    expect(shows(pack, 'big_screen')).toBe(false);
    expect(shows(null, 'badges')).toBe(false);
  });

  it('takes PNG or SVG logos up to 30 KB, as data URLs', async () => {
    expect(logoProblem({ type: 'image/jpeg', size: 10 })).toBe('type');
    expect(logoProblem({ type: 'image/png', size: 30_001 })).toBe('size');
    expect(logoProblem({ type: 'image/svg+xml', size: 30_000 })).toBeNull();
    const svg = new Blob(['<svg/>'], { type: 'image/svg+xml' });
    expect(await logoUrl(svg)).toBe(`data:image/svg+xml;base64,${btoa('<svg/>')}`);
  });

  it('keeps the last pack on the phone for a dropped connection', async () => {
    const store = memory();
    expect(await loadBranding(async () => pack, store, 'e1')).toEqual(pack);
    expect(store.getItem(BRANDING_STORE)).toContain('Sunrise Primary');
    const offline = async (): Promise<Branding | null> => {
      throw new Error('offline');
    };
    expect(await loadBranding(offline, store, 'e1')).toEqual(pack);
    expect(await loadBranding(offline, store, 'e2')).toBeNull();
  });
});
