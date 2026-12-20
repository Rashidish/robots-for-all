<script lang="ts">
  // The camera trainer's camera (docs/specs/ai-lab.md AI-13). The back camera by default. Each
  // picture is checked for faces first (the face check from submissions, SUB-1c1, on the phone):
  // a picture with a face is left out with a plain message. Pictures without a face are cut to the
  // middle square, shrunk to 48 by 48 pixels in memory and turned into numbers (ai/camera.ts);
  // no frame or thumbnail is kept, saved or sent. The *Camera on* light shows while it is on, and
  // the camera stops when the learner taps Stop, leaves the page or switches app or tab. If the
  // face check can't load, no pictures are taken at all.
  import { onDestroy } from 'svelte';
  import { hasFace, middleSquare, pictureFeatures, SIZE } from '../../ai/camera';
  import type { FaceFinder } from '../../submit/faces';

  interface Props {
    /** A picture's numbers (or null when the picture was left out or a new one starts). */
    onpicture: (features: number[] | null) => void;
    /** Bumped by the trainer after an example is added. */
    clear?: number;
    labels: Record<string, string>;
  }
  let { onpicture, clear = 0, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  type Mode = 'off' | 'checking' | 'ready' | 'taken' | 'live';
  let mode = $state<Mode>('off');
  let problem = $state('');
  let note = $state('');
  let video = $state<HTMLVideoElement | null>(null);
  let stream: MediaStream | null = null;
  let find: FaceFinder | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let busy = false;
  // Drawing surfaces in memory only, never added to the page.
  const photo = document.createElement('canvas');
  const small = document.createElement('canvas');
  small.width = SIZE;
  small.height = SIZE;

  async function start() {
    problem = '';
    note = '';
    mode = 'checking';
    try {
      find ??= await (await import('../../submit/faces')).loadFaceFinder();
    } catch {
      problem = t('ai_camera_face_failed');
      mode = 'off';
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 } },
        audio: false
      });
    } catch {
      problem = t('ai_camera_denied');
      mode = 'off';
      return;
    }
    if (video) {
      video.srcObject = stream;
      await video.play().catch(() => undefined);
    }
    mode = 'ready';
  }

  /** The numbers of what the camera sees now, or null when there is a face or no picture yet. */
  async function look(): Promise<number[] | null | 'face'> {
    if (!video || !find || video.videoWidth === 0) return null;
    const w = video.videoWidth;
    const h = video.videoHeight;
    const scale = Math.min(1, 640 / Math.max(w, h));
    photo.width = Math.round(w * scale);
    photo.height = Math.round(h * scale);
    photo.getContext('2d')?.drawImage(video, 0, 0, photo.width, photo.height);
    let faces: { w: number; h: number }[];
    try {
      faces = await find(photo);
    } catch {
      // A check that fails counts as a face: nothing is used without the check.
      return 'face';
    }
    if (hasFace(faces, photo.width, photo.height)) return 'face';
    const sq = middleSquare(photo.width, photo.height);
    const ctx = small.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(photo, sq.x, sq.y, sq.side, sq.side, 0, 0, SIZE, SIZE);
    const pixels = ctx.getImageData(0, 0, SIZE, SIZE).data;
    const features = pictureFeatures(pixels);
    // Wipe both surfaces: the picture is gone once its numbers are made.
    ctx.clearRect(0, 0, SIZE, SIZE);
    photo.getContext('2d')?.clearRect(0, 0, photo.width, photo.height);
    return features;
  }

  async function take() {
    if (busy) return;
    busy = true;
    onpicture(null);
    const got = await look();
    busy = false;
    if (got === 'face') {
      note = t('ai_camera_face');
      return;
    }
    note = '';
    if (!got) return;
    onpicture(got);
    mode = 'taken';
  }

  function live() {
    note = '';
    mode = 'live';
    timer ??= setInterval(() => {
      if (busy || mode !== 'live') return;
      busy = true;
      void look().then((got) => {
        busy = false;
        if (mode !== 'live') return;
        if (got === 'face') {
          note = t('ai_camera_face');
          onpicture(null);
        } else if (got) {
          note = '';
          onpicture(got);
        }
      });
    }, 500);
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    if (video) video.srcObject = null;
    note = '';
    if (mode !== 'off') onpicture(null);
    mode = 'off';
  }

  let seen = 0;
  $effect(() => {
    if (clear !== seen) {
      seen = clear;
      if (mode === 'taken') mode = 'ready';
    }
  });

  // The camera stops when the screen is left (AI-13).
  $effect(() => {
    const hidden = () => {
      if (document.visibilityState === 'hidden') stop();
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', stop);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', stop);
    };
  });

  onDestroy(stop);
</script>

<div class="camera" data-testid="ai-camera-pad">
  <video
    bind:this={video}
    class="view"
    class:hidden={mode === 'off' || mode === 'checking'}
    muted
    playsinline
    autoplay
    aria-label={t('ai_camera_preview')}
  ></video>
  {#if mode === 'off'}
    <button type="button" class="secondary" onclick={start}>{t('ai_camera_start')}</button>
  {:else if mode === 'checking'}
    <p class="muted" role="status">{t('ai_camera_checking')}</p>
  {:else}
    <p class="light" role="status" data-testid="ai-camera-on">
      <span class="dot" aria-hidden="true"></span>
      {t('ai_camera_on')}
    </p>
    <p class="say" role="status">
      {#if note}
        {note}
      {:else if mode === 'taken'}
        {t('ai_camera_taken')}
      {:else if mode === 'live'}
        {t('ai_camera_watching')}
      {/if}
    </p>
    <div class="buttons">
      <button type="button" class="secondary" onclick={take} disabled={mode === 'live'}>
        {t('ai_camera_take')}
      </button>
      <button type="button" class="secondary" onclick={live} disabled={mode === 'live'}>
        {t('ai_camera_live')}
      </button>
      <button type="button" class="secondary" onclick={stop}>{t('ai_camera_stop')}</button>
    </div>
  {/if}
  {#if problem}
    <p class="problem" role="alert">{problem}</p>
  {/if}
</div>

<style>
  .camera {
    display: grid;
    gap: var(--space-2);
    justify-items: start;
  }
  .view {
    width: min(100%, 320px);
    aspect-ratio: 1;
    object-fit: cover;
    border-radius: var(--radius);
    border: 1px solid var(--color-border);
    background: var(--color-surface-2);
  }
  .hidden {
    display: none;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .secondary {
    min-height: var(--tap);
    padding: var(--space-2) var(--space-4);
    border: 2px solid var(--color-accent);
    border-radius: var(--radius);
    background: transparent;
    color: var(--color-text);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .secondary:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .light {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    font-weight: 700;
  }
  .dot {
    width: 1rem;
    height: 1rem;
    border-radius: 50%;
    background: var(--color-error);
  }
  .say {
    min-height: 1.5em;
    font-size: 1.25rem;
    font-weight: 600;
  }
</style>
