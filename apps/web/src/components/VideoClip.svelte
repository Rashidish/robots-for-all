<script lang="ts">
  // A short video in the hand-in kit (submissions §3.3, SUB-6b2a). Shown only when the database
  // says video is allowed here (the video switch, the school's switch, the parent's video consent
  // and, for a school task, the task asking for one). Sound is off unless the learner turns it on
  // (with the reminder); a teacher or the back office can lock it off. Recording stops at 15
  // seconds, or less where the school sets it (MOD-g4bh); the face check looks at two frames a second and a face means record again. The clip
  // waits for Wi-Fi unless the learner chooses mobile data for it.
  import { onDestroy } from 'svelte';
  import {
    clipProblem,
    clipSeconds,
    estimateBytes,
    megabytes,
    pickType,
    qualityFor,
    type Quality
  } from '../submit/video';

  export interface Clip {
    bytes: Uint8Array;
    duration: number;
    hasAudio: boolean;
    mobileData: boolean;
    at: string;
  }
  interface Props {
    labels: Record<string, string>;
    token: string;
    /** The school task's allocation, or null for a lesson. */
    allocation: string | null;
    clip: Clip | null;
  }
  let { labels, token, allocation, clip = $bindable() }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let rules = $state<{ allowed: boolean; sound_locked: boolean; max_seconds?: number } | null>(
    null
  );
  const most = $derived(clipSeconds(rules?.max_seconds));
  let sound = $state(false);
  let recording = $state(false);
  let seconds = $state(0);
  let checking = $state(false);
  let problem = $state('');
  let url = $state('');
  let preview = $state<HTMLVideoElement | null>(null);
  let stopNow: (() => void) | null = null;
  let type: string | null = null;
  let quality: Quality = qualityFor(undefined, undefined);

  $effect(() => {
    void load(allocation);
  });
  async function load(a: string | null) {
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices) return;
    type = pickType((x) => MediaRecorder.isTypeSupported(x));
    if (!type) return;
    const nav = navigator as Navigator & { deviceMemory?: number };
    quality = qualityFor(nav.deviceMemory, nav.hardwareConcurrency);
    try {
      const res = await fetch('/db/rest/v1/rpc/my_video_rules', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(a ? { p_allocation: a } : {})
      });
      if (!res.ok) return;
      const [r] = (await res.json()) as {
        allowed: boolean;
        sound_locked: boolean;
        max_seconds?: number;
      }[];
      rules = r ?? null;
      if (rules?.sound_locked) sound = false;
    } catch {
      // Offline: no recording until the rules can be checked.
    }
  }

  const estimate = $derived(megabytes(estimateBytes(most, quality, sound)));

  async function start() {
    if (!type || recording || checking) return;
    problem = '';
    drop();
    recording = true;
    seconds = 0;
    const stop = new Promise<void>((resolve) => (stopNow = resolve));
    try {
      const { record, facesInClip } = await import('../submit/video');
      const r = await record(
        { audio: sound && !rules?.sound_locked, quality, type, seconds: most },
        {
          stop,
          onTick: (s) => (seconds = Math.min(most, Math.floor(s))),
          onStream: (s) => {
            if (preview) preview.srcObject = s;
          }
        }
      );
      recording = false;
      checking = true;
      let find;
      try {
        find = await (await import('../submit/faces')).loadFaceFinder();
      } catch {
        problem = t('submit_video_offline');
        return;
      }
      const faces = await facesInClip(r.blob, r.duration, find);
      const why = clipProblem({ bytes: r.blob.size, duration: r.duration, type }, faces, most);
      if (why) {
        problem = t(`submit_video_${why}`).replace('{s}', String(most));
        return;
      }
      clip = {
        bytes: new Uint8Array(await r.blob.arrayBuffer()),
        duration: r.duration,
        hasAudio: r.hasAudio,
        mobileData: false,
        at: new Date().toISOString()
      };
      url = URL.createObjectURL(r.blob);
    } catch {
      problem = t('submit_video_failed');
    } finally {
      recording = false;
      checking = false;
      stopNow = null;
    }
  }
  function drop() {
    if (url) URL.revokeObjectURL(url);
    url = '';
    clip = null;
  }
  onDestroy(() => {
    stopNow?.();
    if (url) URL.revokeObjectURL(url);
  });
</script>

{#if rules?.allowed}
  <section>
    <h2>{t('submit_video')}</h2>
    <p class="reminder" role="note">{t('submit_video_reminder').replace('{s}', String(most))}</p>
    {#if rules.sound_locked}
      <p class="note">{t('submit_video_sound_locked')}</p>
    {:else}
      <label class="check">
        <input type="checkbox" bind:checked={sound} disabled={recording || checking} />
        {t('submit_video_sound')}
      </label>
      {#if sound}<p class="warn" role="alert">{t('submit_video_sound_on')}</p>{/if}
    {/if}
    <p class="note">
      {t('submit_video_estimate').replace('{mb}', estimate).replace('{s}', String(most))}
    </p>
    <!-- The camera's picture while recording; muted, so nothing plays back aloud. -->
    <video bind:this={preview} class="preview" class:hidden={!recording} muted playsinline autoplay
    ></video>
    {#if recording}
      <p role="status">
        {t('submit_video_recording').replace('{s}', String(most - seconds))}
      </p>
      <button type="button" onclick={() => stopNow?.()}>{t('submit_video_stop')}</button>
    {:else if checking}
      <p role="status">{t('submit_video_checking')}</p>
    {:else}
      <button type="button" onclick={start}>
        {clip ? t('submit_video_again') : t('submit_video_record')}
      </button>
    {/if}
    {#if problem}<p class="warn" role="alert">{problem}</p>{/if}
    {#if clip && url}
      <!-- svelte-ignore a11y_media_has_caption -->
      <video src={url} controls playsinline class="preview" aria-label={t('submit_video_alt')}
      ></video>
      <p class="note">
        {t('submit_video_no_faces')} · {clip.duration} s · {megabytes(clip.bytes.length)}
      </p>
      <label class="check">
        <input type="checkbox" bind:checked={clip.mobileData} />
        {t('submit_video_mobile_data').replace('{mb}', megabytes(clip.bytes.length))}
      </label>
      <button type="button" onclick={drop}>{t('submit_video_remove')}</button>
    {/if}
  </section>
{/if}

<style>
  section {
    display: grid;
    gap: var(--space-2);
  }
  h2 {
    font-size: 1.125rem;
    margin: var(--space-3) 0 var(--space-1);
  }
  .reminder {
    font-weight: 600;
    margin: 0;
  }
  .note {
    font-size: 0.875rem;
    margin: 0;
  }
  .warn {
    padding: 0.25rem 0.5rem;
    border-radius: 0.5rem;
    background: var(--color-gold-tint);
    color: var(--color-on-gold);
    margin: 0;
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-block-size: 2.75rem;
  }
  .check input {
    inline-size: 1.25rem;
    block-size: 1.25rem;
  }
  button {
    min-block-size: 2.75rem;
    justify-self: start;
  }
  .preview {
    inline-size: 100%;
    max-inline-size: 20rem;
    border-radius: 0.25rem;
    background: var(--color-text);
  }
  .hidden {
    display: none;
  }
</style>
