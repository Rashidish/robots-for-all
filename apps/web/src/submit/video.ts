// Short video hand-ins on the phone (submissions §3.3, SUB-6b1): up to 15 seconds of the robot
// working, 480p at about 800 kbps (360p on low-end phones), sound off unless the learner turns
// it on, stopped automatically at 15 seconds. Before a clip can be handed in, the on-device face
// check (the same model as photos) looks at about two frames a second; a face means re-record.
// Nothing leaves the phone until the hand-in is sent, and a clip waits for Wi-Fi unless the
// learner chose mobile data for it.

export const VIDEO_SECONDS = 15;
/** The shortest the platform may set a clip's length to (modules MOD-g4bh). */
export const VIDEO_MIN_SECONDS = 5;

/** The clip length in use: the server's value (modules MOD-g4bh), kept between 5 and 15. */
export function clipSeconds(max: number | null | undefined): number {
  if (typeof max !== 'number' || !Number.isFinite(max)) return VIDEO_SECONDS;
  return Math.min(VIDEO_SECONDS, Math.max(VIDEO_MIN_SECONDS, Math.floor(max)));
}
export const VIDEO_BYTES = 2_097_152;
/** Frames the face check looks at, per second of video. */
export const FACE_FRAMES_PER_SECOND = 2;

export interface Quality {
  height: 480 | 360;
  bitsPerSecond: number;
}
export const QUALITY: Record<'normal' | 'low', Quality> = {
  normal: { height: 480, bitsPerSecond: 800_000 },
  low: { height: 360, bitsPerSecond: 500_000 }
};

/** 360p on phones with little memory or few cores (when the browser says so). */
export function qualityFor(memoryGb: number | undefined, cores: number | undefined): Quality {
  if ((memoryGb !== undefined && memoryGb <= 2) || (cores !== undefined && cores <= 4))
    return QUALITY.low;
  return QUALITY.normal;
}

/** About how many bytes a clip of this length takes (for the data estimate). */
export function estimateBytes(seconds: number, q: Quality, audio: boolean): number {
  const bits = (q.bitsPerSecond + (audio ? 32_000 : 0)) * Math.min(seconds, VIDEO_SECONDS);
  return Math.round(bits / 8);
}

/** "1.2 MB" style, for the data estimate. */
export function megabytes(bytes: number): string {
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}

/** The recording format the browser can make: WebM first, MP4 (iPhones) next. */
export function pickType(isSupported: (type: string) => boolean): string | null {
  for (const t of ['video/webm;codecs=vp8', 'video/webm', 'video/mp4']) {
    if (isSupported(t)) return t;
  }
  return null;
}

/** The plain kind the files service checks ("video/webm" or "video/mp4"). */
export function plainType(type: string): 'video/webm' | 'video/mp4' | null {
  if (type.startsWith('video/webm')) return 'video/webm';
  if (type.startsWith('video/mp4')) return 'video/mp4';
  return null;
}

/** The moments the face check looks at, in seconds. */
export function sampleTimes(duration: number): number[] {
  const d = Math.min(Math.max(duration, 0), VIDEO_SECONDS);
  const n = Math.max(1, Math.floor(d * FACE_FRAMES_PER_SECOND));
  return Array.from({ length: n }, (_, i) => Math.min(d, (i + 0.5) / FACE_FRAMES_PER_SECOND));
}

/** Why a clip can't be handed in, or null when it can. */
export function clipProblem(
  clip: { bytes: number; duration: number; type: string },
  faces: number,
  maxSeconds: number = VIDEO_SECONDS
): 'too_long' | 'too_big' | 'format' | 'faces' | null {
  if (!plainType(clip.type)) return 'format';
  if (clip.duration > clipSeconds(maxSeconds) + 0.5) return 'too_long';
  if (clip.bytes > VIDEO_BYTES) return 'too_big';
  if (faces > 0) return 'faces';
  return null;
}

export interface Recording {
  blob: Blob;
  duration: number;
  hasAudio: boolean;
}

/**
 * Records from the camera (and the microphone only when sound is on) until stopped or the clip
 * length passes (15 seconds, or less where the school sets it, MOD-g4bh). The camera stream is stopped when the recording ends.
 */
export async function record(
  opts: { audio: boolean; quality: Quality; type: string; seconds?: number },
  control: {
    stop: Promise<void>;
    onTick?: (seconds: number) => void;
    /** The camera's picture while recording, for the preview. */
    onStream?: (stream: MediaStream | null) => void;
  },
  media: Pick<MediaDevices, 'getUserMedia'> = navigator.mediaDevices
): Promise<Recording> {
  const stream = await media.getUserMedia({
    video: { facingMode: 'environment', height: { ideal: opts.quality.height } },
    audio: opts.audio
  });
  control.onStream?.(stream);
  const most = clipSeconds(opts.seconds);
  try {
    const rec = new MediaRecorder(stream, {
      mimeType: opts.type,
      videoBitsPerSecond: opts.quality.bitsPerSecond,
      ...(opts.audio ? { audioBitsPerSecond: 32_000 } : {})
    });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) parts.push(e.data);
    };
    const started = performance.now();
    const done = new Promise<void>((resolve) => (rec.onstop = () => resolve()));
    rec.start(1000);
    const tick = setInterval(() => control.onTick?.((performance.now() - started) / 1000), 250);
    const limit = new Promise<void>((resolve) => setTimeout(resolve, most * 1000));
    await Promise.race([control.stop, limit]);
    clearInterval(tick);
    if (rec.state !== 'inactive') rec.stop();
    await done;
    const duration = Math.min((performance.now() - started) / 1000, most);
    return {
      blob: new Blob(parts, { type: opts.type }),
      duration: Math.round(duration * 10) / 10,
      hasAudio: opts.audio
    };
  } finally {
    control.onStream?.(null);
    for (const t of stream.getTracks()) t.stop();
  }
}

/** Counts the faces the finder sees on the sampled frames of a clip (stops at the first). */
export async function facesInClip(
  blob: Blob,
  duration: number,
  find: (frame: HTMLCanvasElement) => Promise<unknown[]>
): Promise<number> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('clip'));
    });
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    for (const at of sampleTimes(duration)) {
      await new Promise<void>((resolve) => {
        video.onseeked = () => resolve();
        video.currentTime = at;
      });
      ctx.drawImage(video, 0, 0);
      const found = await find(canvas);
      if (found.length) return found.length;
    }
    return 0;
  } finally {
    URL.revokeObjectURL(url);
  }
}
