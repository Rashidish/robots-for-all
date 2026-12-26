<script lang="ts">
  // A live help session for a learner (live sessions spec §3 Lerato, FR-2, FR-3, FR-8 to FR-10,
  // FR-12; LS-3b). The list of their sessions, the join page with a sound check and the data each
  // mode uses, the waiting room, then the session: the coach's main view (or their own choice of
  // main and one extra view), Data saver, Audio + code only, raise hand and questions. Learners
  // never publish anything: their token can't (FR-4). The media library loads only here, after
  // the learner taps Join. Observers (parents, teachers) see the views without hand or questions.
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import type { Room, RemoteTrack, RemoteTrackPublication } from 'livekit-client';
  import { moduleNotice, myModules } from '../account/modules';
  import { whoEnters } from '../competitions/entrant';
  import { featureOn } from '../site';
  import {
    ask,
    coachMain,
    dataSaverDefault,
    estimates,
    handOn,
    join,
    joinable,
    leave,
    MAX_QUESTION,
    myHand,
    mySessions,
    plan,
    questions,
    QUESTIONS_POLL_MS,
    raiseHand,
    readChoice,
    saveChoice,
    settingsFor,
    WAIT_POLL_MS,
    type MySession,
    type Question
  } from '../live/learner';
  import { publishLayers, type LiveSettings } from '../../../../packages/live/src/policy';
  import { coachExtra, lookOf, lookTransform, roleOf, switchesOf } from '../live/layout';
  import {
    boardLights,
    CODE_TOPIC,
    copyToMyPrograms,
    decodeCode,
    mayShowCode,
    type BoardMessage,
    type CodeMessage
  } from '../live/code';
  import type { BlocksView } from '../live/blocks-view';
  import LiveReport from './LiveReport.svelte';
  import LiveRecording from './LiveRecording.svelte';
  import {
    NOTICE_POLL_MS,
    recordingNotice,
    setRecording,
    type RecordingNotice
  } from '../live/recording';
  import RegisterWays from './RegisterWays.svelte';
  import { toPython } from '../../../../packages/blocks/src/index';

  interface Props {
    labels: Record<string, string>;
    /** The session from the address (?s=), or null for the list. */
    sessionId: string | null;
  }
  let { labels, sessionId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  type Phase = 'loading' | 'signin' | 'list' | 'join' | 'waiting' | 'live' | 'ended';
  let phase = $state<Phase>('loading');
  let message = $state('');
  let token: string | null = null;
  let sessions = $state<MySession[]>([]);
  let current = $state<MySession | null>(null);
  let role = $state('learner');
  let adult = $state(false);

  // In the session.
  let room: Room | null = null;
  let settings = $state<LiveSettings>(settingsFor({ viewChoice: true, adaptive: true }));
  let cameras = $state<string[]>([]);
  let mainCam = $state('');
  let myMain = $state<string | undefined>(undefined);
  /** The learner's own extra view; null when they took it away, undefined to follow the coach. */
  let myExtra = $state<string | null | undefined>(undefined);
  let dataSaver = $state(false);
  let audioOnly = $state(false);
  let code = $state<Extract<CodeMessage, { t: 'code' }> | null>(null);
  let copied = $state(false);
  const codePython = $derived(code ? (code.python ?? toPython(code.program)) : '');
  /** The coach's on-screen micro:bit (LS-6b): what its display and pins show. */
  let board = $state<BoardMessage | null>(null);
  const lights = $derived(board ? boardLights(board.display) : []);
  /** Python (the default, no download) or blocks (Blockly loads on the first tap; LS-6b). */
  let codeView = $state<'python' | 'blocks'>('python');
  let blocksHost = $state<HTMLElement | null>(null);
  let blocks: BlocksView | null = null;
  let blocksLoading = $state(false);
  async function showBlocks() {
    codeView = 'blocks';
    if (blocks || blocksLoading) return;
    blocksLoading = true;
    try {
      const { blocksView } = await import('../live/blocks-view');
      await tick();
      if (blocksHost && code && codeView === 'blocks')
        blocks = blocksView(blocksHost, code.program, labels);
    } catch {
      message = t('live_code_blocks_failed');
      codeView = 'python';
    } finally {
      blocksLoading = false;
    }
  }
  function showPython() {
    codeView = 'python';
    blocks?.dispose();
    blocks = null;
  }
  // The recording sign (LS-REC3, FR-27): before joining, while waiting and in the session; the
  // record button for a co-host or the class's staff where the back office allows it (FR-24).
  let recNotice = $state<RecordingNotice | null>(null);
  let recBusy = $state(false);
  async function loadNotice(session: string) {
    if (!token) return;
    const n = await recordingNotice(fetch, token, session);
    if (n.ok) recNotice = n.value;
  }
  async function toggleRecording(on: boolean) {
    if (!token || !current) return;
    recBusy = true;
    const r = await setRecording(fetch, token, current.id, on);
    if (!r.ok) news = t('live_recording_failed');
    await loadNotice(current.id);
    recBusy = false;
  }
  $effect(() => {
    const session = current?.id;
    const open = phase === 'join' || phase === 'waiting' || phase === 'live';
    if (!session || !open) return;
    untrack(() => void loadNotice(session));
    const every = setInterval(() => void loadNotice(session), NOTICE_POLL_MS);
    return () => clearInterval(every);
  });
  $effect(() => {
    const program = code?.program;
    if (!program) {
      untrack(showPython);
      return;
    }
    untrack(() => blocks?.show(program));
  });
  function copyCode() {
    if (!code) return;
    let store: Storage | undefined;
    try {
      store = window.localStorage;
    } catch {
      store = undefined;
    }
    copied = copyToMyPrograms(store, code, t('live_code_untitled')) !== null;
    if (!copied) message = t('live_code_not_saved');
  }
  let hidden = $state(false);
  let tracks = $state<Record<string, RemoteTrack>>({});
  let needsTap = $state(false);
  let hand = $state(false);
  /** Raising a hand is a sub-switch (modules MOD-g4x): the site's switch, then the session's. */
  let handAllowed = $state(featureOn('live_hand'));
  let list = $state<Question[]>([]);
  let draft = $state('');
  let news = $state('');
  let timer: ReturnType<typeof setInterval> | null = null;
  let stillTimer: ReturnType<typeof setInterval> | null = null;
  let voices = $state<RemoteTrack[]>([]);
  // The coach's attributes (LS-4b2): extra view, mirror and turn, the session's switches.
  let coachAttrs = $state<Record<string, string> | undefined>(undefined);
  let coachExtraCam = $state<string | undefined>(undefined);
  let joinedSettings: LiveSettings | null = null;
  // A learner's mic, only once the coach allows it (FR-4).
  let canTalk = $state(false);
  let talking = $state(false);

  const isLearner = $derived(role === 'learner');
  const extraWanted = $derived(myExtra === undefined ? coachExtraCam : (myExtra ?? undefined));
  const subs = $derived(
    plan(
      settings,
      cameras,
      mainCam,
      {
        dataSaver,
        audioOnly,
        ...(myMain ? { main: myMain } : {}),
        ...(extraWanted ? { extra: extraWanted } : {})
      },
      hidden
    )
  );
  const shownMain = $derived(subs[0]?.camera ?? null);
  const shownExtra = $derived(subs[1]?.camera ?? null);
  const guess = $derived(
    current
      ? estimates(
          settingsFor({ viewChoice: true, adaptive: true }),
          ['main'],
          'main',
          current.duration_minutes
        )
      : null
  );

  function storage(kind: 'local' | 'session'): Storage | null {
    try {
      return kind === 'local' ? window.localStorage : window.sessionStorage;
    } catch {
      return null;
    }
  }

  function when(iso: string) {
    return new Date(iso).toLocaleString(document.documentElement.lang || undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function words(error: string) {
    if (error === 'offline') return t('live_offline');
    if (/removed/.test(error)) return t('live_removed');
    if (/locked/.test(error)) return t('live_locked');
    if (/full/.test(error)) return t('live_full');
    if (/isn't open/.test(error)) return t('live_not_open');
    if (/wait a moment/.test(error)) return t('live_wait_moment');
    if (/most questions/.test(error)) return t('live_too_many');
    if (/raising a hand is switched off/.test(error)) return t('live_hand_off');
    return t('live_problem');
  }

  async function offNotice(): Promise<string> {
    const store = storage('local');
    if (!token || !store) return t('live_none');
    const mods = await myModules(fetch, token, store);
    const notice = mods ? moduleNotice(mods, 'live_sessions') : null;
    if (!notice) return t('live_none');
    const key =
      notice.kind === 'platform'
        ? 'live_module_off_platform'
        : notice.kind === 'organisation'
          ? 'live_module_off_org'
          : 'live_module_not_included';
    return t(key).replace('{n}', notice.organisation);
  }

  onMount(async () => {
    const who = await whoEnters();
    token = who?.token ?? null;
    adult = who?.owner === 'adult';
    if (!token) {
      phase = 'signin';
      return;
    }
    const got = await mySessions(fetch, token);
    if (!got.ok) {
      message = words(got.error);
      phase = 'list';
      return;
    }
    sessions = got.value;
    current = sessionId ? (sessions.find((s) => s.id === sessionId) ?? null) : null;
    if (current) phase = 'join';
    else {
      if (sessions.length === 0) message = await offNotice();
      phase = 'list';
    }
    const kept = readChoice(storage('local'), dataSaverDefault(connectionInfo()));
    dataSaver = kept.dataSaver;
    audioOnly = kept.audioOnly;
    document.addEventListener('visibilitychange', onVisibility);
  });

  function connectionInfo(): { type?: string; saveData?: boolean } | undefined {
    return (navigator as Navigator & { connection?: { type?: string; saveData?: boolean } })
      .connection;
  }

  function onVisibility() {
    hidden = document.visibilityState === 'hidden';
    apply();
  }

  /** A short tone, so the learner knows their speaker works before joining (FR-2). */
  function soundCheck() {
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0.1;
      osc.connect(gain).connect(ctx.destination);
      osc.frequency.value = 440;
      osc.start();
      osc.stop(ctx.currentTime + 0.6);
      osc.onended = () => void ctx.close();
    } catch {
      news = t('live_sound_no');
    }
  }

  async function enter() {
    if (!token || !current) return;
    message = '';
    const got = await join(fetch, token, current.id);
    if (!got.ok) {
      message = words(got.error);
      phase = 'join';
      return;
    }
    role = got.value.role;
    if (got.value.status === 'waiting') {
      phase = 'waiting';
      stop();
      timer = setTimeout(() => void enter(), WAIT_POLL_MS) as unknown as ReturnType<
        typeof setInterval
      >;
      return;
    }
    settings = settingsFor(got.value);
    joinedSettings = settings;
    await connect(got.value.url, got.value.token);
  }

  async function connect(url: string, joinToken: string) {
    const lk = await import('livekit-client');
    const r = new lk.Room({ adaptiveStream: false, dynacast: false });
    room = r;
    // The coach's code (FR-11, LS-6a): only from the coach or a co-host, only once it passes the
    // same checks as a program file. Nothing here runs it.
    r.registerTextStreamHandler(CODE_TOPIC, async (reader, from) => {
      const sender = r.remoteParticipants.get(from.identity);
      if (!mayShowCode(roleOf(sender?.metadata))) return;
      const m = decodeCode(await reader.readAll());
      if (!m) return;
      if (m.t === 'board') {
        if (code) board = m;
        return;
      }
      code = m.t === 'code' ? m : null;
      if (!code) board = null;
      copied = false;
    });
    const layers = () => publishLayers(settings).map((l) => l.quality);
    const quality = (q: number) => {
      const levels = layers();
      if (levels.length === 1) return lk.VideoQuality.HIGH;
      return [lk.VideoQuality.LOW, lk.VideoQuality.MEDIUM, lk.VideoQuality.HIGH][
        levels.indexOf(q as never)
      ];
    };
    applyTo = () => {
      const cams: string[] = [];
      let attrs: Record<string, string> | undefined;
      for (const p of r.remoteParticipants.values()) {
        // The layout comes from the coach, never from a phone camera (LS-5b).
        if (roleOf(p.metadata) === 'coach') attrs = p.attributes;
        for (const pub of p.trackPublications.values()) {
          if (pub.kind === lk.Track.Kind.Video) cams.push(pub.trackName);
        }
      }
      cameras = cams;
      mainCam = coachMain(attrs, cams);
      coachAttrs = attrs;
      coachExtraCam = coachExtra(attrs, cams);
      const sw = switchesOf(attrs);
      if (sw && joinedSettings) settings = { ...joinedSettings, ...sw };
      const allowed = r.localParticipant.permissions?.canPublish === true;
      canTalk = isLearner && allowed;
      if (!allowed) talking = false;
      const now = subs;
      for (const p of r.remoteParticipants.values()) {
        for (const pub of p.trackPublications.values()) {
          const rp = pub as RemoteTrackPublication;
          if (pub.kind === lk.Track.Kind.Audio) {
            rp.setSubscribed(true);
            continue;
          }
          const want = now.find((s) => s.camera === pub.trackName);
          rp.setSubscribed(Boolean(want));
          if (want) rp.setVideoQuality(quality(want.quality) ?? lk.VideoQuality.LOW);
        }
      }
    };
    r.on(lk.RoomEvent.TrackPublished, apply)
      .on(lk.RoomEvent.TrackUnpublished, apply)
      .on(lk.RoomEvent.ParticipantAttributesChanged, apply)
      .on(lk.RoomEvent.ParticipantDisconnected, apply)
      .on(lk.RoomEvent.ParticipantPermissionsChanged, apply)
      .on(lk.RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === lk.Track.Kind.Audio) voices = [...voices, track];
        else tracks = byName(r);
      })
      .on(lk.RoomEvent.TrackUnsubscribed, (track) => {
        voices = voices.filter((v) => v !== track);
        tracks = byName(r);
      })
      .on(lk.RoomEvent.AudioPlaybackStatusChanged, () => {
        needsTap = !r.canPlaybackAudio;
      })
      .on(lk.RoomEvent.Disconnected, (reason) => {
        stop();
        room = null;
        tracks = {};
        voices = [];
        phase = 'ended';
        message =
          reason === lk.DisconnectReason.PARTICIPANT_REMOVED
            ? t('live_removed')
            : reason === lk.DisconnectReason.ROOM_DELETED
              ? t('live_ended')
              : t('live_disconnected');
      });
    try {
      await r.connect(url, joinToken, { autoSubscribe: false });
    } catch {
      message = t('live_offline');
      phase = 'join';
      return;
    }
    phase = 'live';
    needsTap = !r.canPlaybackAudio;
    apply();
    // Data saver's extra view: a still frame every 5 seconds (FR-10), as the spike measured.
    let tick = 0;
    stillTimer = setInterval(() => {
      tick += 1;
      for (const s of subs) {
        if (!s.stills) continue;
        for (const p of r.remoteParticipants.values())
          for (const pub of p.trackPublications.values())
            if (pub.trackName === s.camera)
              (pub as RemoteTrackPublication).setEnabled(tick % 5 === 0);
      }
    }, 1000);
    if (isLearner && token && current) {
      if (handAllowed) {
        const on = await handOn(fetch, token, current.id);
        if (on.ok) handAllowed = on.value;
      }
      const h = await myHand(fetch, token, current.id);
      if (h.ok) hand = h.value;
      await refreshQuestions();
      timer = setInterval(() => void refreshQuestions(), QUESTIONS_POLL_MS);
    }
  }

  function byName(r: Room): Record<string, RemoteTrack> {
    const out: Record<string, RemoteTrack> = {};
    for (const p of r.remoteParticipants.values())
      for (const pub of p.trackPublications.values())
        if (pub.track && pub.kind === 'video') out[pub.trackName] = pub.track as RemoteTrack;
    return out;
  }

  let applyTo: (() => void) | null = null;
  function apply() {
    applyTo?.();
  }

  function stop() {
    if (timer) clearInterval(timer);
    if (stillTimer) clearInterval(stillTimer);
    timer = null;
    stillTimer = null;
  }

  async function refreshQuestions() {
    if (!token || !current) return;
    const got = await questions(fetch, token, current.id);
    if (got.ok) list = got.value;
  }

  function choose(c: { dataSaver?: boolean; audioOnly?: boolean }) {
    if (c.dataSaver !== undefined) dataSaver = c.dataSaver;
    if (c.audioOnly !== undefined) audioOnly = c.audioOnly;
    saveChoice(storage('local'), { dataSaver, audioOnly });
    apply();
  }

  function swap(camera: string) {
    if (!settings.viewChoice) return;
    if (shownExtra === camera) myExtra = shownMain ?? null;
    myMain = camera;
    apply();
  }

  function toggleExtra(camera: string) {
    if (!settings.viewChoice) return;
    myExtra = shownExtra === camera ? null : camera;
    apply();
  }

  async function toggleHand() {
    if (!token || !current) return;
    const got = await raiseHand(fetch, token, current.id, !hand);
    if (got.ok) {
      hand = !hand;
      news = hand ? t('live_hand_raised') : t('live_hand_lowered');
    } else news = words(got.error);
  }

  async function send(e: SubmitEvent) {
    e.preventDefault();
    if (!token || !current || !draft.trim()) return;
    const got = await ask(fetch, token, current.id, draft);
    if (got.ok) {
      draft = '';
      news = t('live_asked');
      await refreshQuestions();
    } else news = words(got.error);
  }

  /** Talk or stop, once the coach has allowed the mic (FR-4). */
  async function toggleTalk() {
    if (!room || !canTalk) return;
    try {
      await room.localParticipant.setMicrophoneEnabled(!talking);
      talking = !talking;
      news = talking ? t('live_talking') : t('live_talk_stopped');
    } catch {
      news = t('live_mic_blocked');
    }
  }

  async function goOut() {
    if (token && current) await leave(fetch, token, current.id);
    stop();
    await room?.disconnect();
    room = null;
    phase = 'ended';
    message = t('live_left');
  }

  function video(node: HTMLMediaElement, track: RemoteTrack | undefined) {
    let attached = track;
    attached?.attach(node);
    return {
      update(next: RemoteTrack | undefined) {
        if (next === attached) return;
        attached?.detach(node);
        attached = next;
        attached?.attach(node);
      },
      destroy() {
        attached?.detach(node);
      }
    };
  }

  onDestroy(() => {
    stop();
    void room?.disconnect();
    if (typeof document !== 'undefined')
      document.removeEventListener('visibilitychange', onVisibility);
  });
</script>

<section class="live" aria-live="polite">
  {#if phase === 'loading'}
    <p>{t('live_loading')}</p>
  {:else if phase === 'signin'}
    <!-- Live help sessions need registering (access and profile AP-3, AP-a2c2). -->
    <RegisterWays reason={t('live_sign_in')} {labels} learnerHref="/me/" adultHref="/account/" />
  {:else if phase === 'list'}
    {#if message}<p class="note">{message}</p>{/if}
    {#if sessions.length > 0}
      <ul class="sessions">
        {#each sessions as s (s.id)}
          <li>
            <a href={`?s=${s.id}`}>{s.title}</a>
            <span>
              {when(s.starts_at)} · {t('live_minutes').replace('{n}', String(s.duration_minutes))}
            </span>
            {#if s.my_role === 'coach' || s.my_role === 'cohost'}
              <a href={`/live/studio/?s=${s.id}`}>{t('live_studio_open')}</a>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if adult}
      <p><a href="/live/studio/">{t('live_studio_link')}</a></p>
    {/if}
  {:else if phase === 'join' && current}
    <h2>{current.title}</h2>
    <p>
      {when(current.starts_at)} · {t('live_minutes').replace(
        '{n}',
        String(current.duration_minutes)
      )}
    </p>
    {#if current.lesson_ids.length > 0}
      <p>
        {t('live_lesson')}
        {#each current.lesson_ids as id, i (id)}{#if i > 0},
          {/if}<a href={`/lessons/${id}/`}>{id}</a>{/each}
      </p>
    {/if}
    {#if guess}
      <h3>{t('live_data_title')}</h3>
      <ul class="data">
        <li>{t('live_data_standard').replace('{n}', String(guess.standard))}</li>
        <li>{t('live_data_saver').replace('{n}', String(guess.dataSaver))}</li>
        <li>{t('live_data_audio').replace('{n}', String(guess.audioOnly))}</li>
      </ul>
    {/if}
    <LiveRecording {labels} notice={recNotice} beforeJoining />
    <p>
      <button type="button" class="secondary" onclick={soundCheck}>{t('live_sound_check')}</button>
    </p>
    {#if message}<p class="note">{message}</p>{/if}
    {#if joinable(current, Date.now())}
      <button type="button" onclick={() => void enter()}>{t('live_join')}</button>
    {:else}
      <p>{t('live_not_open')}</p>
    {/if}
  {:else if phase === 'waiting'}
    <LiveRecording {labels} notice={recNotice} beforeJoining />
    <p class="note">{t('live_waiting')}</p>
  {:else if phase === 'live'}
    <LiveRecording
      {labels}
      notice={recNotice}
      busy={recBusy}
      onToggle={isLearner ? undefined : (on: boolean) => void toggleRecording(on)}
    />
    {#if needsTap}
      <button type="button" onclick={() => void room?.startAudio()}>{t('live_tap_sound')}</button>
    {/if}
    <div class="views" class:two={shownExtra !== null}>
      {#if shownMain}
        <video
          class="main"
          muted
          playsinline
          autoplay
          use:video={tracks[shownMain]}
          style:transform={lookTransform(lookOf(coachAttrs, shownMain))}
          aria-label={shownMain}
        ></video>
      {:else}
        <p class="audio-only">{audioOnly ? t('live_audio_only_on') : t('live_no_camera')}</p>
      {/if}
      {#if shownExtra}
        <video
          class="extra"
          muted
          playsinline
          autoplay
          use:video={tracks[shownExtra]}
          style:transform={lookTransform(lookOf(coachAttrs, shownExtra))}
          aria-label={shownExtra}
        ></video>
      {/if}
    </div>
    {#each voices as v (v.sid)}
      <audio autoplay use:video={v}></audio>
    {/each}

    {#if code}
      <section class="code" aria-labelledby="live-code-title">
        <h3 id="live-code-title">
          {t('live_code_title').replace('{name}', code.name || t('live_code_untitled'))}
        </h3>
        <p class="views" role="group" aria-label={t('live_code_view')}>
          <button
            type="button"
            class="plain"
            aria-pressed={codeView === 'python'}
            onclick={showPython}
          >
            {t('live_code_python')}
          </button>
          <button
            type="button"
            class="plain"
            aria-pressed={codeView === 'blocks'}
            onclick={() => void showBlocks()}
          >
            {t('live_code_blocks')}
          </button>
        </p>
        {#if codeView === 'blocks'}
          <div
            class="blocks"
            role="img"
            aria-label={t('live_code_blocks_label')}
            bind:this={blocksHost}
          ></div>
          {#if blocksLoading}<p role="status">{t('live_code_blocks_loading')}</p>{/if}
        {:else}
          <pre><code>{codePython}</code></pre>
        {/if}
        {#if board}
          <h4>{t('live_code_board')}</h4>
          <div
            class="board"
            role="img"
            aria-label={t('live_code_board_label').replace(
              '{n}',
              String(lights.filter(Boolean).length)
            )}
          >
            {#each lights as on, i (i)}
              <span class={on ? 'led on' : 'led'}></span>
            {/each}
          </div>
          <p class="hint">
            {t('live_code_pins')
              .replace('{p0}', String(board.pins[0]))
              .replace('{p1}', String(board.pins[1]))
              .replace('{p2}', String(board.pins[2]))}
          </p>
        {/if}
        {#if copied}
          <p role="status">
            {t('live_code_copied')} <a href="/code/">{t('live_code_open')}</a>
          </p>
        {:else}
          <button type="button" onclick={copyCode}>{t('live_code_copy')}</button>
        {/if}
      </section>
    {/if}

    {#if settings.viewChoice && !audioOnly && cameras.length > 1}
      <h3>{t('live_views')}</h3>
      <ul class="cams">
        {#each cameras as c (c)}
          <li>
            <span>{c}</span>
            <button
              type="button"
              class="secondary"
              disabled={shownMain === c}
              onclick={() => swap(c)}
            >
              {t('live_make_main')}
            </button>
            {#if settings.maxViews > 1 && shownMain !== c}
              <button
                type="button"
                class="secondary"
                aria-pressed={shownExtra === c}
                onclick={() => toggleExtra(c)}
              >
                {shownExtra === c ? t('live_remove_extra') : t('live_add_extra')}
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

    <fieldset class="modes">
      <legend>{t('live_modes')}</legend>
      <label>
        <input
          type="checkbox"
          checked={dataSaver}
          onchange={(e) => choose({ dataSaver: e.currentTarget.checked })}
        />
        {t('live_data_saver_label')}
      </label>
      <label>
        <input
          type="checkbox"
          checked={audioOnly}
          onchange={(e) => choose({ audioOnly: e.currentTarget.checked })}
        />
        {t('live_audio_only')}
      </label>
    </fieldset>

    {#if canTalk}
      <p class="note">{t('live_mic_allowed')}</p>
      <p>
        <button type="button" aria-pressed={talking} onclick={() => void toggleTalk()}>
          {talking ? t('live_talk_stop') : t('live_talk')}
        </button>
      </p>
    {/if}
    {#if isLearner}
      {#if handAllowed || hand}
        <p>
          <button type="button" aria-pressed={hand} onclick={() => void toggleHand()}>
            {hand ? t('live_lower_hand') : t('live_raise_hand')}
          </button>
        </p>
      {:else}
        <p class="note">{t('live_hand_off')}</p>
      {/if}
      <form class="ask" onsubmit={(e) => void send(e)}>
        <label for="live-question">{t('live_question_label')}</label>
        <textarea id="live-question" rows="2" maxlength={MAX_QUESTION} bind:value={draft}
        ></textarea>
        <p class="hint">{t('live_question_hint')}</p>
        <button type="submit" disabled={!draft.trim()}>{t('live_ask')}</button>
      </form>
      {#if list.length > 0}
        <h3>{t('live_questions')}</h3>
        <ul class="questions">
          {#each list as q (q.id)}
            <li class:mine={q.mine}>
              {q.body}
              {#if q.mine}<span class="tag">{t('live_your_question')}</span>{/if}
              {#if q.answered}<span class="tag">{t('live_answered')}</span>{/if}
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
    {#if current}<LiveReport {labels} {token} sessionId={current.id} />{/if}
    <p>
      <button type="button" class="secondary" onclick={() => void goOut()}>
        {t('live_leave')}
      </button>
    </p>
  {:else if phase === 'ended'}
    <p class="note">{message}</p>
    <p><a href="/live/">{t('live_back')}</a></p>
  {/if}
  {#if news}<p class="news" role="status">{news}</p>{/if}
</section>

<style>
  .live {
    margin: var(--space-3) 0;
  }

  .sessions,
  .data,
  .cams,
  .questions {
    margin: 0 0 var(--space-3);
    padding: 0;
    list-style: none;
  }

  .sessions li,
  .cams li,
  .questions li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--color-border);
  }

  .views {
    display: grid;
    gap: var(--space-2);
  }

  .views.two {
    grid-template-columns: 2fr 1fr;
  }

  video {
    width: 100%;
    max-width: 100%;
    background: var(--color-text);
    border-radius: var(--radius-card);
  }

  .audio-only {
    padding: var(--space-4);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
    text-align: center;
  }

  .modes {
    margin: var(--space-3) 0;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
  }

  .modes label {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 48px;
  }

  button {
    min-height: 48px;
  }

  textarea {
    width: 100%;
    box-sizing: border-box;
  }

  .tag {
    padding: 0 var(--space-2);
    border-radius: var(--radius-card);
    background: var(--color-gold-tint);
    color: var(--color-on-gold);
    font-size: var(--text-sm);
  }

  .mine {
    font-weight: 600;
  }

  .hint {
    font-size: var(--text-sm);
  }

  .views {
    display: flex;
    gap: var(--space-2);
  }

  .views [aria-pressed='true'] {
    font-weight: 600;
    text-decoration: underline;
  }

  .blocks {
    height: 40vh;
    min-height: 220px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
  }

  .board {
    display: grid;
    grid-template-columns: repeat(5, 1.5rem);
    gap: 0.35rem;
    padding: var(--space-2);
    width: max-content;
    background: var(--color-on-soft);
    border-radius: var(--radius-card);
  }

  .led {
    width: 1.5rem;
    height: 1.5rem;
    border-radius: 0.2rem;
    background: var(--color-control);
  }

  .led.on {
    background: var(--color-error);
  }

  .code pre {
    max-height: 40vh;
    overflow: auto;
    padding: var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
    font-size: 0.85rem;
    white-space: pre;
  }
</style>
