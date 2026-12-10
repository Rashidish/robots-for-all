import { describe, expect, it } from 'vitest';
import {
  learnerPlan,
  megabytes,
  planBitrate,
  PLATFORM_DEFAULTS,
  publishLayers,
  sessionSettings,
  type LiveSettings
} from './policy';

const live = { cameras: ['face', 'desk', 'phone'], coachMain: 'desk' };
const tests: Record<'A' | 'B' | 'C' | 'D', LiveSettings> = {
  A: sessionSettings(PLATFORM_DEFAULTS, { viewChoice: false, adaptive: false }),
  B: sessionSettings(PLATFORM_DEFAULTS, { adaptive: false }),
  C: sessionSettings(PLATFORM_DEFAULTS, { viewChoice: false }),
  D: sessionSettings(PLATFORM_DEFAULTS)
};

describe('the streaming switches (live sessions §4a)', () => {
  it('lets a coach turn options off and lower limits, never go above the admin', () => {
    const admin = { ...PLATFORM_DEFAULTS, adaptive: false, maxQuality: 360 as const };
    const s = sessionSettings(admin, { adaptive: true, maxQuality: 720, fixedQuality: 720 });
    expect(s.adaptive).toBe(false);
    expect(s.maxQuality).toBe(360);
    expect(s.fixedQuality).toBe(360);
    expect(sessionSettings(PLATFORM_DEFAULTS, { maxViews: 1 }).maxViews).toBe(1);
    expect(sessionSettings({ ...PLATFORM_DEFAULTS, maxViews: 1 }, { maxViews: 2 }).maxViews).toBe(
      1
    );
    expect(sessionSettings(PLATFORM_DEFAULTS, { maxCoachCameras: 0 }).maxCoachCameras).toBe(1);
    expect(
      sessionSettings({ ...PLATFORM_DEFAULTS, dataSaverForced: true }, { dataSaverForced: false })
        .dataSaverForced
    ).toBe(true);
  });

  it('sends three layers with adaptive streaming, one fixed layer without', () => {
    expect(publishLayers(tests.D).map((l) => l.quality)).toEqual([180, 360, 720]);
    expect(publishLayers(tests.A).map((l) => l.quality)).toEqual([360]);
    const capped = sessionSettings(PLATFORM_DEFAULTS, { maxQuality: 360 });
    expect(publishLayers(capped).map((l) => l.quality)).toEqual([180, 360]);
  });

  it('gives learners the coach main view only without view choice', () => {
    const want = { main: 'face', extra: 'phone' };
    expect(learnerPlan(tests.A, live, want)).toEqual([
      { camera: 'desk', quality: 360, stills: false }
    ]);
    expect(learnerPlan(tests.C, live, want)).toEqual([
      { camera: 'desk', quality: 720, stills: false }
    ]);
  });

  it('lets learners swap and add one view with view choice', () => {
    expect(learnerPlan(tests.D, live, { main: 'face', extra: 'phone' })).toEqual([
      { camera: 'face', quality: 720, stills: false },
      { camera: 'phone', quality: 180, stills: false }
    ]);
    expect(learnerPlan(tests.B, live, { main: 'face', extra: 'desk' })).toEqual([
      { camera: 'face', quality: 360, stills: false },
      { camera: 'desk', quality: 360, stills: false }
    ]);
    // A camera that isn't live falls back to the coach's main view; the extra is dropped.
    expect(learnerPlan(tests.D, live, { main: 'gone', extra: 'gone' })).toEqual([
      { camera: 'desk', quality: 720, stills: false }
    ]);
    const one = sessionSettings(PLATFORM_DEFAULTS, { maxViews: 1 });
    expect(learnerPlan(one, live, { extra: 'face' })).toHaveLength(1);
  });

  it('always allows Audio + code only, and data saver keeps views small', () => {
    for (const s of Object.values(tests))
      expect(learnerPlan(s, live, { audioOnly: true })).toEqual([]);
    expect(learnerPlan(tests.D, live, { extra: 'face', dataSaver: true })).toEqual([
      { camera: 'desk', quality: 360, stills: false },
      { camera: 'face', quality: 180, stills: true }
    ]);
    const forced = sessionSettings({ ...PLATFORM_DEFAULTS, dataSaverForced: true });
    expect(learnerPlan(forced, live)[0]?.quality).toBe(360);
  });

  it('only sends the cameras the coach may have live', () => {
    const two = sessionSettings(PLATFORM_DEFAULTS, { maxCoachCameras: 2 });
    expect(learnerPlan(two, live, { main: 'phone' })[0]?.camera).toBe('desk');
    expect(learnerPlan(tests.D, { cameras: [], coachMain: 'desk' })).toEqual([]);
  });

  it("sends the smallest level that fills the learner's view", () => {
    expect(learnerPlan(tests.D, live, { viewWidth: 360 })[0]?.quality).toBe(360);
    expect(learnerPlan(tests.D, live, { viewWidth: 300 })[0]?.quality).toBe(180);
    expect(learnerPlan(tests.D, live, { viewWidth: 1920 })[0]?.quality).toBe(720);
    // Without adaptive streaming there is only the fixed level to send.
    expect(learnerPlan(tests.A, live, { viewWidth: 300 })[0]?.quality).toBe(360);
  });

  it('estimates data for the join page', () => {
    const saver = learnerPlan(tests.D, live, { dataSaver: true });
    // 250 kbps of video and 24 kbps of audio for 30 minutes: about 62 MB at most.
    expect(Math.round(megabytes(planBitrate(saver), 30))).toBe(62);
    expect(Math.round(megabytes(planBitrate([]), 30))).toBe(5);
  });
});
