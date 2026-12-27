<script lang="ts">
  // Session recordings for an organisation's teachers and coaches (live sessions spec §4b, FR-28,
  // FR-32; LS-REC4b1): their organisation's recordings, the small audio-and-screen version
  // first, then the coach's full tracks, and the timeline of shared code and "A learner asked…".
  // The database decides who sees what and logs every replay; nobody here is ever named.
  // Captions (LS-REC4b2c1, FR-33): a teacher or the coach adds a WebVTT file; the cue showing is
  // written under the player (our own captions box, so no blob or data URL is needed under the
  // site's CSP) and every cue is in the transcript, each time a button to that moment.
  import { onMount } from 'svelte';
  import { whoEnters } from '../competitions/entrant';
  import {
    clock,
    cueAt,
    firstFile,
    myRecordings,
    playRecording,
    saveCaptions,
    timelineLine,
    type RecordingRow,
    type Replay,
    type ReplayFile
  } from '../live/replay';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  type Phase = 'loading' | 'signin' | 'child' | 'list' | 'problem';
  let phase = $state<Phase>('loading');
  let token: string | null = null;
  let rows = $state<RecordingRow[]>([]);
  let open = $state<RecordingRow | null>(null);
  let replay = $state<Replay | null>(null);
  let file = $state<ReplayFile | null>(null);
  let note = $state('');
  let busy = $state(false);
  let player = $state<HTMLMediaElement | null>(null);
  let nowMs = $state(0);
  let captionsOn = $state(true);
  let captionsNote = $state('');
  let captionsProblems = $state<string[]>([]);
  let captionsFile = $state<HTMLInputElement | null>(null);

  const cues = $derived(replay?.captions[0]?.cues ?? []);
  const showing = $derived(captionsOn ? cueAt(cues, nowMs) : null);
  const problemLine = (p: { code: string; at: string }) =>
    p.at ? `${t(`live_replay_vtt_${p.code}`)} ${p.at}` : t(`live_replay_vtt_${p.code}`);

  const day = (iso: string) => new Date(iso).toLocaleString();
  const isAudio = (f: ReplayFile) => f.source === 'microphone' || f.source === 'screen_share_audio';
  const fileName = (f: ReplayFile) =>
    f.version === 'audio_screen'
      ? t('live_replay_audio_screen')
      : t(`live_replay_source_${f.source}`);

  onMount(async () => {
    const who = await whoEnters();
    if (!who) {
      phase = 'signin';
      return;
    }
    if (who.owner !== 'adult') {
      phase = 'child';
      return;
    }
    token = who.token;
    const got = await myRecordings(fetch, token);
    if (got.ok) {
      rows = got.value;
      phase = 'list';
    } else {
      note = t(got.error === 'offline' ? 'live_offline' : 'live_problem');
      phase = 'problem';
    }
  });

  async function play(row: RecordingRow) {
    if (!token || busy) return;
    busy = true;
    note = '';
    const got = await playRecording(fetch, token, row.id);
    busy = false;
    if (!got.ok) {
      note = t(got.error === 'offline' ? 'live_offline' : 'live_problem');
      return;
    }
    open = row;
    replay = got.value;
    file = firstFile(got.value.files);
    nowMs = 0;
    captionsNote = '';
    captionsProblems = [];
  }

  async function addCaptions(remove = false) {
    if (!token || !open || busy) return;
    const chosen = captionsFile?.files?.[0];
    if (!remove && !chosen) {
      captionsNote = t('live_replay_captions_choose');
      return;
    }
    busy = true;
    captionsNote = '';
    captionsProblems = [];
    const text = remove || !chosen ? '' : await chosen.text();
    const got = await saveCaptions(fetch, token, open.id, text);
    busy = false;
    if (got.ok) {
      captionsNote = t(remove ? 'live_replay_captions_removed' : 'live_replay_captions_saved');
      const again = await playRecording(fetch, token, open.id);
      if (again.ok && replay) replay = { ...replay, captions: again.value.captions };
    } else if ('problems' in got) {
      captionsNote = t('live_replay_captions_problems');
      captionsProblems = got.problems.slice(0, 10).map(problemLine);
    } else {
      captionsNote = t(got.error === 'offline' ? 'live_offline' : 'live_replay_captions_refused');
    }
  }

  function seek(ms: number) {
    if (!player) return;
    player.currentTime = ms / 1000;
    void player.play().catch(() => {});
  }

  function back() {
    open = null;
    replay = null;
    file = null;
  }
</script>

<section class="replays" aria-live="polite">
  {#if phase === 'loading'}
    <p>{t('live_replay_loading')}</p>
  {:else if phase === 'signin'}
    <p>{t('live_replay_signin')}</p>
    <p><a href="/me/">{t('live_replay_signin_link')}</a></p>
  {:else if phase === 'child'}
    <p>{t('live_replay_adults')}</p>
  {:else if phase === 'problem'}
    <p class="note">{note}</p>
  {:else if open && replay}
    <p><button type="button" class="link" onclick={back}>{t('live_replay_back')}</button></p>
    <h2>{open.title}</h2>
    <p class="hint">{day(open.started_at)}</p>
    {#if file}
      {#if isAudio(file)}
        <audio
          bind:this={player}
          src={file.url}
          controls
          preload="metadata"
          ontimeupdate={() => (nowMs = (player?.currentTime ?? 0) * 1000)}
        ></audio>
      {:else}
        <!-- Captions are drawn in the box below from the recording's cues (FR-33), and the
             transcript lists them all. -->
        <!-- svelte-ignore a11y_media_has_caption -->
        <video
          bind:this={player}
          src={file.url}
          controls
          preload="metadata"
          playsinline
          ontimeupdate={() => (nowMs = (player?.currentTime ?? 0) * 1000)}
        ></video>
      {/if}
      {#if cues.length}
        <p class="caption" data-testid="replay-caption">{showing?.text ?? ''}</p>
        <p>
          <button
            type="button"
            aria-pressed={captionsOn}
            onclick={() => (captionsOn = !captionsOn)}
          >
            {t('live_replay_captions_show')}
          </button>
        </p>
      {/if}
      <p class="hint">{t('live_replay_playing')} {fileName(file)}</p>
      {#if replay.files.length > 1}
        <h3>{t('live_replay_versions')}</h3>
        <ul class="versions">
          {#each replay.files as f (f.url)}
            <li>
              <button type="button" aria-pressed={f.url === file.url} onclick={() => (file = f)}>
                {fileName(f)}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    {:else}
      <p>{t('live_replay_no_files')}</p>
    {/if}
    <h3>{t('live_replay_transcript')}</h3>
    {#if cues.length}
      <ol class="timeline transcript">
        {#each cues as c, i (i)}
          <li>
            <button type="button" class="link" onclick={() => seek(c.startMs)} disabled={!file}>
              {clock(c.startMs)}
            </button>
            <span class="words">{c.text}</span>
          </li>
        {/each}
      </ol>
    {:else}
      <p class="hint">{t('live_replay_captions_none')}</p>
    {/if}
    <div class="add-captions">
      <label>
        {t('live_replay_captions_file')}
        <input type="file" accept=".vtt,text/vtt" bind:this={captionsFile} />
      </label>
      <button type="button" disabled={busy} onclick={() => void addCaptions()}>
        {t(cues.length ? 'live_replay_captions_replace' : 'live_replay_captions_add')}
      </button>
      {#if cues.length}
        <button type="button" disabled={busy} onclick={() => void addCaptions(true)}>
          {t('live_replay_captions_remove')}
        </button>
      {/if}
      {#if captionsNote}
        <p class="note" role="status">{captionsNote}</p>
        {#if captionsProblems.length}
          <ul>
            {#each captionsProblems as p, i (i)}<li>{p}</li>{/each}
          </ul>
        {/if}
      {/if}
    </div>
    {#if replay.timeline.length}
      <h3>{t('live_replay_timeline')}</h3>
      <ol class="timeline">
        {#each replay.timeline as e, i (i)}
          {@const line = timelineLine(e)}
          <li>
            <button type="button" class="link" onclick={() => seek(e.at_ms)} disabled={!file}>
              {clock(e.at_ms)}
            </button>
            <span>
              {t(line.key)}{#if line.text}&nbsp;{line.text}{/if}
            </span>
          </li>
        {/each}
      </ol>
    {/if}
  {:else if rows.length === 0}
    <p>{t('live_replay_none')}</p>
  {:else}
    <ul class="list">
      {#each rows as row (row.id)}
        <li>
          <span class="title">{row.title}</span>
          <span class="hint">{day(row.started_at)}</span>
          {#if row.delete_after}
            <span class="hint">{t('live_replay_kept')} {day(row.delete_after)}</span>
          {/if}
          {#if row.status === 'ready'}
            <button type="button" disabled={busy} onclick={() => void play(row)}>
              {t('live_replay_play')}
            </button>
          {:else}
            <span class="tag">{t(`live_replay_status_${row.status}`)}</span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if note && phase !== 'problem'}<p class="note" role="status">{note}</p>{/if}
</section>

<style>
  .replays {
    margin: var(--space-3) 0;
  }

  .list,
  .versions,
  .timeline {
    margin: 0 0 var(--space-3);
    padding: 0;
    list-style: none;
  }

  .list li,
  .timeline li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-2);
    align-items: center;
    padding: var(--space-1) 0;
    border-bottom: 1px solid var(--color-border);
  }

  .title {
    flex: 1 1 100%;
    font-weight: 600;
  }

  .versions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }

  .versions button[aria-pressed='true'] {
    font-weight: 700;
  }

  video,
  audio {
    width: 100%;
    max-width: 100%;
  }

  button {
    min-height: 2.75rem;
  }

  .link {
    background: none;
    border: 0;
    padding: 0;
    color: var(--color-link, inherit);
    text-decoration: underline;
    cursor: pointer;
  }

  .tag {
    font-weight: 600;
  }

  .caption {
    min-height: 3em;
    margin: 0;
    padding: var(--space-1) var(--space-2);
    font-size: 1.125rem;
    white-space: pre-line;
    border: 1px solid var(--color-border);
    border-radius: 12px;
  }

  .words {
    flex: 1 1 12rem;
    white-space: pre-line;
  }

  .add-captions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: end;
    margin: 0 0 var(--space-3);
  }

  .add-captions label {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    max-width: 100%;
  }

  .add-captions p,
  .add-captions ul {
    flex: 1 1 100%;
    margin: 0;
  }
</style>
