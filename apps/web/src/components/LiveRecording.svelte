<script lang="ts">
  // The recording notice and button (live sessions spec §4b, FR-24, FR-27; LS-REC3). Every screen
  // in a session shows a red sign and a fixed line while it is recorded, and the join screen says
  // so before anyone joins; screen readers hear it (a status region). The host, a co-host and the
  // class's teachers also see Start or Stop recording, unless the session is always recorded.
  // Behind the live_recording legal switch: while it is off the database says nothing is
  // recorded, so nothing shows.
  import { onDestroy, onMount } from 'svelte';
  import {
    NOTICE_EVERY_MS,
    noticeKey,
    recordError,
    recordingNotice,
    setRecording,
    type RecordingNotice
  } from '../live/recording';

  interface Props {
    labels: Record<string, string>;
    token: string | null;
    sessionId: string;
    /** The join screen (before joining) or inside the session. */
    where: 'join' | 'live';
  }
  let { labels, token, sessionId, where }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let notice = $state<RecordingNotice | null>(null);
  let busy = $state(false);
  let note = $state('');
  let timer: ReturnType<typeof setInterval> | null = null;
  const key = $derived(noticeKey(notice, where));

  async function refresh() {
    if (!token) return;
    const r = await recordingNotice(fetch, token, sessionId);
    if (r.ok) notice = r.value;
  }

  async function toggle() {
    if (!token || !notice || busy) return;
    busy = true;
    note = '';
    const r = await setRecording(fetch, token, sessionId, !notice.recording);
    busy = false;
    if (!r.ok) note = t(recordError(r.error));
    await refresh();
  }

  onMount(() => {
    void refresh();
    timer = setInterval(() => void refresh(), NOTICE_EVERY_MS);
  });
  onDestroy(() => {
    if (timer) clearInterval(timer);
  });
</script>

<div class="recording" role="status" aria-live="polite">
  {#if key}
    <p class="notice" class:on={notice?.recording}>
      {#if notice?.recording}<span class="sign" aria-hidden="true"></span>{/if}
      {t(key)}
    </p>
  {/if}
</div>
{#if where === 'live' && notice?.may_control}
  <p>
    <button
      type="button"
      class="button"
      class:secondary={!notice.recording}
      disabled={busy}
      onclick={() => void toggle()}
    >
      {t(notice.recording ? 'live_recording_stop' : 'live_recording_start')}
    </button>
  </p>
{/if}
{#if note}<p class="note">{note}</p>{/if}

<style>
  .notice {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    margin: 0.5rem 0;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--color-border);
    border-radius: 12px;
    background: var(--color-surface);
    color: var(--color-text);
  }
  .notice.on {
    border-color: var(--color-error);
    font-weight: 600;
  }
  .button {
    border: 2px solid var(--color-accent);
  }
  .button.secondary {
    background: var(--color-surface);
    color: var(--color-link);
  }
  .sign {
    flex: none;
    width: 0.9rem;
    height: 0.9rem;
    border-radius: 50%;
    background: var(--color-error);
  }
</style>
