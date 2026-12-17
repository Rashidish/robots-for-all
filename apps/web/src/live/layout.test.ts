import { describe, expect, it } from 'vitest';
import { PLATFORM_DEFAULTS } from '../../../../packages/live/src/policy';
import {
  cameraName,
  coachExtra,
  encodingFor,
  layoutAttributes,
  liveCameras,
  lookOf,
  lookTransform,
  roleOf,
  switchesOf,
  turn,
  type CameraSource
} from './layout';

const cam = (name: string, on = true): CameraSource => ({
  deviceId: name,
  name,
  on,
  mirror: false,
  rotate: 0
});

describe('the coach cameras (FR-5)', () => {
  it('names cameras tidily and never twice', () => {
    expect(cameraName('  Desk   arm ', 'Camera 1', [])).toBe('Desk arm');
    expect(cameraName('', 'Camera 2', [])).toBe('Camera 2');
    expect(cameraName('Desk', 'Camera 1', ['Desk'])).toBe('Desk 2');
    expect(cameraName('Desk', 'Camera 1', ['Desk', 'Desk 2'])).toBe('Desk 3');
    expect(cameraName('x'.repeat(40), 'C', []).length).toBe(24);
  });

  it('sends only cameras switched on, up to the admin limit', () => {
    const got = liveCameras([cam('a'), cam('b', false), cam('c'), cam('d'), cam('e')], 3);
    expect(got.map((c) => c.name)).toEqual(['a', 'c', 'd']);
  });

  it('turns a quarter at a time', () => {
    expect([turn(0), turn(90), turn(180), turn(270)]).toEqual([90, 180, 270, 0]);
  });
});

describe('the layout attributes (FR-7, FR-18)', () => {
  const attrs = layoutAttributes({
    main: 'Desk',
    extra: 'Face',
    looks: {
      Desk: { mirror: false, rotate: 90 },
      Face: { mirror: true, rotate: 0 },
      Phone: { mirror: false, rotate: 0 }
    },
    viewChoice: false,
    adaptive: true
  });

  it('writes small strings', () => {
    expect(attrs).toEqual({
      main: 'Desk',
      extra: 'Face',
      looks: '{"Desk":"90","Face":"m0"}',
      switches: 'a'
    });
  });

  it('reads them back on the learner page, and ignores bad values', () => {
    expect(lookOf(attrs, 'Desk')).toEqual({ mirror: false, rotate: 90 });
    expect(lookOf(attrs, 'Face')).toEqual({ mirror: true, rotate: 0 });
    expect(lookOf(attrs, 'Phone')).toEqual({ mirror: false, rotate: 0 });
    expect(lookOf({ looks: '{"Desk":"m45"}' }, 'Desk')).toEqual({ mirror: false, rotate: 0 });
    expect(lookOf({ looks: 'not json' }, 'Desk')).toEqual({ mirror: false, rotate: 0 });
    expect(lookOf(undefined, 'Desk')).toEqual({ mirror: false, rotate: 0 });
    expect(switchesOf(attrs)).toEqual({ viewChoice: false, adaptive: true });
    expect(switchesOf({ switches: 'va' })).toEqual({ viewChoice: true, adaptive: true });
    expect(switchesOf({ switches: 'x' })).toBeNull();
    expect(switchesOf({})).toBeNull();
    expect(coachExtra(attrs, ['Desk', 'Face'])).toBe('Face');
    expect(coachExtra(attrs, ['Desk'])).toBeUndefined();
  });

  it('turns a look into a CSS transform', () => {
    expect(lookTransform({ mirror: false, rotate: 0 })).toBe('none');
    expect(lookTransform({ mirror: true, rotate: 90 })).toBe('rotate(90deg) scaleX(-1)');
  });
});

describe('the encoding (FR-9)', () => {
  it('sends three layers with adaptive streaming, one fixed layer without', () => {
    expect(encodingFor(PLATFORM_DEFAULTS)).toMatchObject({
      top: { quality: 720 },
      simulcast: true,
      lower: [180, 360]
    });
    expect(encodingFor({ ...PLATFORM_DEFAULTS, adaptive: false, fixedQuality: 360 })).toMatchObject(
      {
        top: { quality: 360 },
        simulcast: false,
        lower: []
      }
    );
  });
});

describe('roleOf (LS-5b)', () => {
  it("reads the role from a participant's token, and nothing else", () => {
    expect(roleOf(JSON.stringify({ role: 'coach' }))).toBe('coach');
    expect(roleOf(JSON.stringify({ role: 'phone' }))).toBe('phone');
    expect(roleOf(JSON.stringify({ role: 'admin' }))).toBeNull();
    expect(roleOf('not json')).toBeNull();
    expect(roleOf(undefined)).toBeNull();
  });
});
