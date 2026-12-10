// Live help sessions (spec docs/specs/live-sessions.md §4a, FR-8 to FR-10, FR-18): the two
// streaming switches and the admin's limits, what a coach's cameras send and what each learner
// receives. The session service, the coach studio and the learner view all use these rules, and
// the spike (scripts/live-spike) measures tests A–D with them, so the numbers in ADR-0022 come
// from the same code that will run.

/** A video quality, by its height in pixels. */
export type Quality = 180 | 360 | 720;
export const QUALITIES: readonly Quality[] = [180, 360, 720];

/** One encoding of a camera (a simulcast layer): its size, frame rate and bitrate ceiling. */
export interface Layer {
  quality: Quality;
  width: number;
  height: number;
  maxFramerate: number;
  /** Bits per second. */
  maxBitrate: number;
}

/**
 * The three quality levels (FR-9): small for phones on data, sharp for a desk close-up on a
 * laptop. The 360p ceiling is set so one view on a phone stays near the spec's 60 MB for 30
 * minutes (§5); the spike (ADR-0022) measured them.
 */
export const LAYERS: Record<Quality, Layer> = {
  180: { quality: 180, width: 320, height: 180, maxFramerate: 15, maxBitrate: 120_000 },
  360: { quality: 360, width: 640, height: 360, maxFramerate: 15, maxBitrate: 250_000 },
  720: { quality: 720, width: 1280, height: 720, maxFramerate: 24, maxBitrate: 1_200_000 }
};

/** The switches and limits (§4a): the platform's, or one session's after the coach's choices. */
export interface LiveSettings {
  /** Option 1: learners may swap the main view, add an extra one, or choose Audio + code only. */
  viewChoice: boolean;
  /** Option 2: each camera in 3 quality levels, the server choosing per learner. */
  adaptive: boolean;
  /** With adaptive streaming off: the one quality every camera is sent at. */
  fixedQuality: Quality;
  /** Most views a learner may watch at once. */
  maxViews: 1 | 2;
  /** Most coach cameras live at once. */
  maxCoachCameras: number;
  /** The highest quality anyone is sent. */
  maxQuality: Quality;
  /** Data saver on for every learner. */
  dataSaverForced: boolean;
}

/** The platform defaults until tests A–D set them (§4a: both switches on). */
export const PLATFORM_DEFAULTS: LiveSettings = {
  viewChoice: true,
  adaptive: true,
  fixedQuality: 360,
  maxViews: 2,
  maxCoachCameras: 3,
  maxQuality: 720,
  dataSaverForced: false
};

const lower = (a: Quality, b: Quality): Quality => (a < b ? a : b);

/**
 * A session's settings: the coach may turn an option off or lower a limit to save data, never
 * go above what the admin allows (§4a).
 */
export function sessionSettings(
  platform: LiveSettings,
  coach: Partial<LiveSettings> = {}
): LiveSettings {
  const maxQuality = lower(platform.maxQuality, coach.maxQuality ?? platform.maxQuality);
  return {
    viewChoice: platform.viewChoice && (coach.viewChoice ?? true),
    adaptive: platform.adaptive && (coach.adaptive ?? true),
    fixedQuality: lower(coach.fixedQuality ?? platform.fixedQuality, maxQuality),
    maxViews: coach.maxViews === 1 ? 1 : platform.maxViews,
    maxCoachCameras: Math.max(
      1,
      Math.min(platform.maxCoachCameras, coach.maxCoachCameras ?? platform.maxCoachCameras)
    ),
    maxQuality,
    dataSaverForced: platform.dataSaverForced || (coach.dataSaverForced ?? false)
  };
}

/** What each coach camera sends: 3 layers up to the highest quality, or one fixed layer. */
export function publishLayers(s: LiveSettings): Layer[] {
  if (!s.adaptive) return [LAYERS[s.fixedQuality]];
  return QUALITIES.filter((q) => q <= s.maxQuality).map((q) => LAYERS[q]);
}

/** What a learner asked for (FR-8, FR-10). */
export interface LearnerChoice {
  /** Audio + code only: no video at all. Always allowed, whatever the switches (§4a). */
  audioOnly?: boolean;
  /** The camera they made their main view, if they swapped it. */
  main?: string;
  /** One extra camera they added. */
  extra?: string;
  /** Data saver (default on for mobile networks, FR-10). */
  dataSaver?: boolean;
  /**
   * How wide the main view is on their screen, in device pixels. The server sends the smallest
   * level at least that wide (FR-9: "the level their screen size can handle"); unknown sends the
   * highest allowed.
   */
  viewWidth?: number;
}

/** One camera a learner receives, with the highest quality the server may send it. */
export interface Subscription {
  camera: string;
  quality: Quality;
  /** Data saver's extra view: a still frame refreshed every few seconds, not moving video. */
  stills: boolean;
}

/**
 * The cameras a learner receives and at what quality. Without view choice they get the coach's
 * main view only; with it, their own main view and at most one extra. Data saver keeps the main
 * view at 360p or lower and turns the extra view into stills. With adaptive streaming off there
 * is only the one fixed layer to send.
 */
export function learnerPlan(
  s: LiveSettings,
  live: { cameras: readonly string[]; coachMain: string },
  choice: LearnerChoice = {}
): Subscription[] {
  if (choice.audioOnly) return [];
  const cameras = live.cameras.slice(0, s.maxCoachCameras);
  const known = (c: string | undefined) => (c && cameras.includes(c) ? c : undefined);
  const main =
    (s.viewChoice ? known(choice.main) : undefined) ?? known(live.coachMain) ?? cameras[0];
  if (!main) return [];
  const extra = s.viewChoice && s.maxViews > 1 ? known(choice.extra) : undefined;
  const saver = s.dataSaverForced || (choice.dataSaver ?? false);
  const top = s.adaptive ? s.maxQuality : s.fixedQuality;
  const fits = choice.viewWidth
    ? (QUALITIES.find((q) => LAYERS[q].width >= (choice.viewWidth ?? 0)) ?? 720)
    : top;
  const sized = s.adaptive ? lower(top, fits) : top;
  const mainQuality = saver ? lower(sized, 360) : sized;
  const out: Subscription[] = [{ camera: main, quality: mainQuality, stills: false }];
  if (extra && extra !== main)
    out.push({ camera: extra, quality: s.adaptive ? 180 : s.fixedQuality, stills: saver });
  return out;
}

/** The highest bitrate a plan can use, in bits per second (the join page's estimate, FR-2). */
export function planBitrate(plan: readonly Subscription[], audioBitrate = 24_000): number {
  return (
    audioBitrate +
    plan.reduce((sum, p) => sum + (p.stills ? 20_000 : LAYERS[p.quality].maxBitrate), 0)
  );
}

/** Megabytes a bitrate uses over some minutes (decimal MB, as phone data bundles count). */
export function megabytes(bitsPerSecond: number, minutes: number): number {
  return (bitsPerSecond * minutes * 60) / 8 / 1_000_000;
}
