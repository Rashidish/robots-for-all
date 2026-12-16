// The coach's layout and switches as participant attributes (live sessions spec FR-5, FR-7,
// FR-18; LS-4b2). The studio writes them on the coach's own participant (its token may, LS-4a);
// every learner's page reads them, so a change reaches everyone within a second or two without
// anyone rejoining. Attributes are strings, so the camera settings travel as small JSON and are
// checked on the way in: a learner's page never trusts their shape.
import {
  LAYERS,
  publishLayers,
  type LiveSettings,
  type Quality
} from '../../../../packages/live/src/policy';

export type Rotation = 0 | 90 | 180 | 270;

/** One of the coach's cameras (FR-5): a device, its name, whether it is live, mirror and turn. */
export interface CameraSource {
  deviceId: string;
  name: string;
  on: boolean;
  mirror: boolean;
  rotate: Rotation;
}

/** How a camera is shown: mirrored and turned, as the coach set it. */
export interface ViewLook {
  mirror: boolean;
  rotate: Rotation;
}

const MAX_NAME = 24;

/** A tidy, unique camera name: what the coach typed, or "Camera 2" and so on. */
export function cameraName(typed: string, fallback: string, taken: readonly string[]): string {
  const base = typed.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME) || fallback;
  let name = base;
  for (let i = 2; taken.includes(name); i += 1) name = `${base.slice(0, MAX_NAME - 3)} ${i}`;
  return name;
}

/** The cameras to send now: the ones switched on, no more than the admin allows (§4a). */
export function liveCameras(sources: readonly CameraSource[], max: number): CameraSource[] {
  return sources.filter((s) => s.on).slice(0, Math.max(1, max));
}

/** The next quarter turn. */
export const turn = (r: Rotation): Rotation => ((r + 90) % 360) as Rotation;

/** The attributes the studio sets on the coach (FR-7, FR-18). */
export function layoutAttributes(o: {
  main: string;
  extra: string | null;
  looks: Record<string, ViewLook>;
  viewChoice: boolean;
  adaptive: boolean;
}): Record<string, string> {
  const looks: Record<string, string> = {};
  for (const [name, l] of Object.entries(o.looks)) {
    if (l.mirror || l.rotate) looks[name] = `${l.mirror ? 'm' : ''}${l.rotate}`;
  }
  return {
    main: o.main,
    extra: o.extra ?? '',
    looks: JSON.stringify(looks),
    switches: `${o.viewChoice ? 'v' : ''}${o.adaptive ? 'a' : ''}`
  };
}

/** How the learner's page shows one camera, from the coach's attributes. */
export function lookOf(attrs: Record<string, string> | undefined, camera: string): ViewLook {
  try {
    const all: unknown = JSON.parse(attrs?.['looks'] ?? '{}');
    const v = all && typeof all === 'object' ? (all as Record<string, unknown>)[camera] : null;
    const m = typeof v === 'string' ? /^(m?)(0|90|180|270)$/.exec(v) : null;
    if (m) return { mirror: m[1] === 'm', rotate: Number(m[2]) as Rotation };
  } catch {
    // A bad value: shown as sent.
  }
  return { mirror: false, rotate: 0 };
}

/** The CSS transform for a look (none when plain). */
export function lookTransform(l: ViewLook): string {
  const parts = [l.rotate ? `rotate(${l.rotate}deg)` : '', l.mirror ? 'scaleX(-1)' : ''];
  return parts.filter(Boolean).join(' ') || 'none';
}

/**
 * The session's switches as the coach set them during the session (FR-18), over what the
 * session service said at join; null when the coach hasn't set them.
 */
export function switchesOf(
  attrs: Record<string, string> | undefined
): { viewChoice: boolean; adaptive: boolean } | null {
  const v = attrs?.['switches'];
  if (v === undefined || !/^v?a?$/.test(v)) return null;
  return { viewChoice: v.includes('v'), adaptive: v.includes('a') };
}

/** The coach's extra view (FR-7), if it is one of the cameras. */
export function coachExtra(attrs: Record<string, string> | undefined, cameras: readonly string[]) {
  const e = attrs?.['extra'];
  return e && cameras.includes(e) ? e : undefined;
}

/**
 * How each camera is encoded (FR-9): the top layer, and the lower simulcast layers when
 * adaptive streaming is on; one fixed layer when it is off.
 */
export function encodingFor(s: LiveSettings) {
  const layers = publishLayers(s);
  const top = layers[layers.length - 1] ?? LAYERS[360];
  return {
    top,
    simulcast: layers.length > 1,
    lower: layers.slice(0, -1).map((l) => l.quality as Quality)
  };
}

/** The role the session service put in a participant's token (metadata), if it is one we know. */
export function roleOf(metadata: string | undefined): string | null {
  try {
    const role: unknown = (JSON.parse(metadata ?? 'null') as { role?: unknown } | null)?.role;
    return typeof role === 'string' && /^(coach|cohost|learner|observer|phone)$/.test(role)
      ? role
      : null;
  } catch {
    return null;
  }
}
