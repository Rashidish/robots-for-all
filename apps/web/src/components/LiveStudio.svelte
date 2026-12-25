<script lang="ts">
  // The coach studio, its moderation side (live sessions spec §3 Thabo, §7, FR-1, FR-3,
  // FR-12 to FR-14, FR-18, FR-20; LS-4b1): schedule a session, then the waiting room (admit one
  // or all), the learners in (allow or stop a mic, remove), raised hands, questions (show to the
  // group, answered, hide), the adults watching, and the session's controls (lock, waiting room,
  // mute everyone, the two streaming switches, end). The panels open and close so a tablet in
  // landscape keeps the main view large. Names are nicknames (FR-23). The cameras and the media
  // connection: the host's cameras (device and USB, each named, on or off, mirrored, turned),
  // at most the admin's number live at once, each in the quality levels the switches allow; the
  // host's mic; the main and extra views and the switches as the host's attributes, which every
  // learner's page follows (LS-4b2).
  import { onDestroy, onMount } from 'svelte';
  import type { LocalVideoTrack, Room } from 'livekit-client';
  import { LAYERS, PLATFORM_DEFAULTS } from '../../../../packages/live/src/policy';
  import {
    cameraName,
    encodingFor,
    layoutAttributes,
    liveCameras,
    lookTransform,
    turn,
    type CameraSource
  } from '../live/layout';
  import { whoEnters } from '../competitions/entrant';
  import LiveReport from './LiveReport.svelte';
  import LiveRecording from './LiveRecording.svelte';
  import { recordingNotice, setRecording, type RecordingNotice } from '../live/recording';
  import {
    CODE_CHANNEL,
    CODE_TOPIC,
    boardMessage,
    codeMessage,
    encodeCode,
    STUDIO_HELLO_MS,
    type BoardMessage,
    type CodeMessage
  } from '../live/code';
  import { mySessions, type MySession } from '../live/learner';
  import { codeRecorder } from '../live/record-code';
  import {
    admit,
    camLink,
    camStatus,
    camsOf,
    cancel,
    classLearners,
    classNames,
    cohostChoices,
    control,
    dataUse,
    end,
    handDown,
    hands as loadHands,
    joinStudio,
    mic,
    mics as loadMics,
    myClasses,
    mySchools,
    namesByIdentity,
    namesClass,
    newCam,
    inviteCohost,
    people as loadPeople,
    remove,
    schedule,
    scheduleArgs,
    setQuestion,
    setSwitches,
    sortPeople,
    STUDIO_POLL_MS,
    studioError,
    recordCode,
    studioQuestions,
    studioState,
    uncam,
    uncohost,
    type CohostChoice,
    type PhoneCam,
    type Hand,
    type Person,
    type Place,
    type ScheduleForm,
    type StudioQuestion,
    type StudioState
  } from '../live/studio';

  interface Props {
    labels: Record<string, string>;
    /** The session from the address (?s=), or null for the list and the schedule form. */
    sessionId: string | null;
  }
  let { labels, sessionId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  type Phase = 'loading' | 'signin' | 'list' | 'studio';
  let phase = $state<Phase>('loading');
  let token: string | null = null;
  let message = $state('');
  let news = $state('');

  // The list and the schedule form.
  let hosted = $state<MySession[]>([]);
  let classes = $state<Place[]>([]);
  let schools = $state<Place[]>([]);
  let form = $state<ScheduleForm>({
    title: '',
    lessons: '',
    grade: '',
    date: '',
    time: '',
    duration: '45',
    max: '30',
    audience: 'class',
    place: ''
  });
  let wrongField = $state<keyof ScheduleForm | null>(null);
  let busy = $state(false);

  // The studio.
  let state = $state<StudioState | null>(null);
  let everyone = $state<Person[]>([]);
  let raised = $state<Hand[]>([]);
  let asked = $state<StudioQuestion[]>([]);
  let micOn = $state<string[]>([]);
  let confirmRemove = $state<string | null>(null);
  let confirmEnd = $state(false);
  let timer: ReturnType<typeof setInterval> | null = null;

  const lists = $derived(sortPeople(everyone));

  // Co-hosts and names (LS-4c, FR-13, FR-23).
  let choices = $state<CohostChoice[]>([]);
  let pick = $state('');
  let namesFor = $state<string | null>(null);
  let namesOn = $state(false);
  let named = $state<Record<string, string>>({});
  /** The names the certificate service showed, in memory only, gone when the page closes. */
  let shownNames: { learner: string; name: string }[] = [];
  let nowMs = $state(Date.now());
  /** What the studio shows for a person: their name when the switch is on, else the nickname. */
  const label = (identity: string | null, nickname: string | null) =>
    (namesOn && identity ? named[identity] : undefined) ?? nickname ?? t('live_studio_someone');
  const pending = $derived(asked.filter((q) => !q.answered));

  function when(iso: string) {
    return new Date(iso).toLocaleString(document.documentElement.lang || undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  onMount(async () => {
    const who = await whoEnters();
    token = who?.owner === 'adult' ? who.token : null;
    if (!token) {
      phase = 'signin';
      return;
    }
    if (sessionId) {
      await refresh();
      if (state) {
        phase = 'studio';
        void loadExtras();
        timer = setInterval(() => void refresh(), STUDIO_POLL_MS);
        return;
      }
    }
    await loadList();
  });

  async function loadList() {
    if (!token) return;
    const [got, c, o] = await Promise.all([
      mySessions(fetch, token),
      myClasses(fetch, token),
      mySchools(fetch, token)
    ]);
    if (got.ok) hosted = got.value.filter((s) => s.my_role === 'coach' || s.my_role === 'cohost');
    else message = t(studioError(got.error));
    if (c.ok) classes = c.value;
    if (o.ok) schools = o.value;
    if (!form.place && classes[0]) form.place = classes[0].id;
    phase = 'list';
  }

  // The recording sign and button (LS-REC3, FR-24, FR-27).
  let recNotice = $state<RecordingNotice | null>(null);
  let recBusy = $state(false);

  async function loadNotice() {
    if (!token || !sessionId) return;
    const n = await recordingNotice(fetch, token, sessionId);
    if (!n.ok) return;
    const started = n.value?.recording && !recNotice?.recording;
    recNotice = n.value;
    if (started) recorder.fresh();
  }

  async function toggleRecording(on: boolean) {
    if (!token || !sessionId) return;
    recBusy = true;
    const r = await setRecording(fetch, token, sessionId, on);
    if (!r.ok) news = t('live_recording_failed');
    await loadNotice();
    recBusy = false;
  }

  async function refresh() {
    if (!token || !sessionId) return;
    recorder.poke();
    void loadNotice();
    const [s, p, h, q, m, c] = await Promise.all([
      studioState(fetch, token, sessionId),
      loadPeople(fetch, token, sessionId),
      loadHands(fetch, token, sessionId),
      studioQuestions(fetch, token, sessionId),
      loadMics(fetch, token, sessionId),
      camsOf(fetch, token, sessionId)
    ]);
    if (!s.ok) {
      message = t(studioError(s.error));
      return;
    }
    state = s.value[0] ?? null;
    if (p.ok) everyone = p.value;
    if (h.ok) raised = h.value;
    if (q.ok) asked = q.value;
    if (m.ok) micOn = m.value;
    if (c.ok) phones = c.value;
    if (qr && !phones.some((x) => x.id === qr?.id && !x.claimed)) qr = null;
    nowMs = Date.now();
    if (namesOn) await matchNames();
    if (state?.ended) {
      stop();
      void stopMedia();
    }
  }

  async function loadExtras() {
    if (!token || !sessionId) return;
    const [c, n] = await Promise.all([
      state?.is_host ? cohostChoices(fetch, token, sessionId) : Promise.resolve(null),
      namesClass(fetch, token, sessionId)
    ]);
    if (c?.ok) choices = c.value;
    if (n.ok) namesFor = n.value;
  }

  async function matchNames() {
    if (!token || !sessionId) return;
    const l = await classLearners(fetch, token, sessionId);
    if (l.ok) named = namesByIdentity(l.value, shownNames);
  }

  /** The names switch (FR-23): the certificate service checks and logs every time it is turned on. */
  async function toggleNames() {
    if (!token || !namesFor || busy) return;
    if (namesOn) {
      namesOn = false;
      named = {};
      shownNames = [];
      return;
    }
    busy = true;
    const r = await classNames(fetch, token, namesFor);
    busy = false;
    if (!r.ok) {
      news = t(studioError(r.error));
      return;
    }
    shownNames = r.value.names;
    namesOn = true;
    await matchNames();
  }

  async function cohost(user: string, on: boolean) {
    await act(
      () => (on ? inviteCohost : uncohost)(fetch, tk(), s(), user),
      on ? 'live_studio_cohost_invited' : 'live_studio_cohost_removed'
    );
    pick = '';
    await loadExtras();
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  /** Runs one action, says what happened, and refreshes the panels. */
  async function act(run: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    if (busy) return;
    busy = true;
    const r = await run();
    busy = false;
    news = r.ok ? t(done) : t(studioError(r.error ?? ''));
    await refresh();
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!token || busy) return;
    const r = scheduleArgs(form, Date.now());
    if (!r.ok) {
      wrongField = r.field;
      document.getElementById(`live-studio-${r.field}`)?.focus();
      return;
    }
    wrongField = null;
    busy = true;
    const got = await schedule(fetch, token, r.args);
    busy = false;
    if (!got.ok) {
      message = t(studioError(got.error));
      return;
    }
    message = t('live_studio_scheduled');
    form.title = '';
    form.lessons = '';
    await loadList();
  }

  async function cancelSession(id: string) {
    if (!token || busy) return;
    busy = true;
    const got = await cancel(fetch, token, id);
    busy = false;
    message = got.ok ? t('live_studio_cancelled') : t(studioError(got.error));
    await loadList();
  }

  const s = () => sessionId ?? '';
  const tk = () => token ?? '';

  // The media connection (LS-4b2).
  let room: Room | null = null;
  let media = $state<'off' | 'starting' | 'on'>('off');
  let sources = $state<CameraSource[]>([]);
  let previews = $state<Record<string, LocalVideoTrack>>({});
  let mainView = $state('');
  let extraView = $state('');
  let micLive = $state(false);
  let mediaSince = $state(0);
  // Not reactive on purpose: the page shows `previews`, copied from it after each change.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const sent = new Map<string, LocalVideoTrack>();
  const settingsNow = () => ({
    ...PLATFORM_DEFAULTS,
    viewChoice: state?.view_choice ?? true,
    adaptive: state?.adaptive ?? true
  });
  // Phone cameras (FR-6, LS-5b): codes waiting for a scan, and phones in the room.
  let phones = $state<PhoneCam[]>([]);
  let inRoom = $state<string[]>([]);
  let qr = $state<{ id: number; name: string; link: string; image: string } | null>(null);
  const phoneNames = $derived(
    phones.filter((c) => camStatus(c, inRoom, media === 'on') === 'live').map((c) => c.name)
  );
  const liveNames = $derived([
    ...liveCameras(sources, PLATFORM_DEFAULTS.maxCoachCameras).map((c) => c.name),
    ...phoneNames
  ]);
  const meter = $derived(
    media === 'on' && state
      ? dataUse(
          { viewChoice: state.view_choice, adaptive: state.adaptive },
          liveNames,
          liveNames.includes(mainView) ? mainView : (liveNames[0] ?? ''),
          mediaSince,
          nowMs
        )
      : null
  );

  async function startMedia() {
    if (!token || !sessionId || media !== 'off') return;
    media = 'starting';
    const got = await joinStudio(fetch, token, sessionId);
    if (!got.ok || got.value.status !== 'admitted') {
      media = 'off';
      news = t(studioError(got.ok ? '' : got.error));
      return;
    }
    const lk = await import('livekit-client');
    const r = new lk.Room({ dynacast: true, adaptiveStream: false });
    const seen = () => (inRoom = [...r.remoteParticipants.values()].map((p) => p.identity));
    r.on(lk.RoomEvent.ParticipantConnected, (p) => {
      seen();
      // Someone who joins while code is shown gets it straight away.
      if (shown)
        void sendCode(shown, [p.identity]).then(() => board && sendCode(board, [p.identity]));
    }).on(lk.RoomEvent.ParticipantDisconnected, seen);
    r.on(lk.RoomEvent.Disconnected, () => {
      inRoom = [];
      for (const tr of sent.values()) tr.stop();
      sent.clear();
      previews = {};
      room = null;
      media = 'off';
      micLive = false;
    });
    try {
      await r.connect(got.value.url, got.value.token);
      // Asking once lets the browser name the cameras (USB ones too).
      const probe = await navigator.mediaDevices.getUserMedia({ video: true });
      for (const tr of probe.getTracks()) tr.stop();
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
        (d) => d.kind === 'videoinput'
      );
      const found: CameraSource[] = [];
      for (const [i, d] of devices.entries()) {
        found.push({
          deviceId: d.deviceId,
          name: cameraName(
            '',
            t('live_studio_camera_n').replace('{n}', String(i + 1)),
            found.map((f) => f.name)
          ),
          on: i === 0,
          mirror: false,
          rotate: 0
        });
      }
      room = r;
      seen();
      sources = found;
      media = 'on';
      mediaSince = Date.now();
      await syncCameras();
      if (!mainView && liveNames[0]) mainView = liveNames[0];
      news = found.length ? t('live_studio_live') : t('live_studio_no_cameras');
    } catch {
      await r.disconnect();
      media = 'off';
      news = t('live_studio_camera_blocked');
    }
  }

  /** Publishes the cameras switched on and stops the others (FR-5, FR-9). */
  async function syncCameras() {
    const r = room;
    if (!r) return;
    const lk = await import('livekit-client');
    const want = liveCameras(sources, PLATFORM_DEFAULTS.maxCoachCameras);
    for (const [id, tr] of sent) {
      if (!want.some((w) => w.deviceId === id)) {
        await r.localParticipant.unpublishTrack(tr, true);
        sent.delete(id);
      }
    }
    const enc = encodingFor(settingsNow());
    for (const c of want) {
      if (sent.has(c.deviceId)) continue;
      try {
        const tr = await lk.createLocalVideoTrack({
          deviceId: { exact: c.deviceId },
          resolution: {
            width: enc.top.width,
            height: enc.top.height,
            frameRate: enc.top.maxFramerate
          }
        });
        await r.localParticipant.publishTrack(tr, {
          name: c.name,
          source: lk.Track.Source.Camera,
          simulcast: enc.simulcast,
          videoCodec: 'vp8',
          videoEncoding: { maxBitrate: enc.top.maxBitrate, maxFramerate: enc.top.maxFramerate },
          videoSimulcastLayers: enc.lower.map(
            (q) =>
              new lk.VideoPreset(
                LAYERS[q].width,
                LAYERS[q].height,
                LAYERS[q].maxBitrate,
                LAYERS[q].maxFramerate
              )
          )
        });
        sent.set(c.deviceId, tr);
      } catch {
        news = t('live_studio_camera_blocked');
        c.on = false;
      }
    }
    previews = Object.fromEntries(sent);
    if (!liveNames.includes(mainView)) mainView = liveNames[0] ?? '';
    if (!liveNames.includes(extraView) || extraView === mainView) extraView = '';
  }

  /** A new single-use code for a phone, shown as a QR code for 5 minutes (FR-6). */
  async function addPhone(name?: string) {
    if (!token || !sessionId || busy) return;
    const taken = [...sources.map((c) => c.name), ...phones.map((c) => c.name)];
    const fallback = t('live_studio_phone_n').replace('{n}', String(phones.length + 1));
    busy = true;
    const got = await newCam(fetch, token, sessionId, name ?? cameraName('', fallback, taken));
    busy = false;
    const made = got.ok ? got.value[0] : undefined;
    if (!made) {
      news = t(studioError(got.ok ? '' : got.error));
      return;
    }
    const link = camLink(location.origin, made.code);
    const { default: qrcode } = await import('qrcode-generator');
    const code = qrcode(0, 'M');
    code.addData(link);
    code.make();
    qr = { id: made.id, name: name ?? '', link, image: code.createDataURL(5, 4) };
    await refresh();
    qr = qr && { ...qr, name: phones.find((c) => c.id === made.id)?.name ?? qr.name };
  }

  async function removePhone(c: PhoneCam, again = false) {
    await act(() => uncam(fetch, tk(), s(), c.id), 'live_studio_phone_removed');
    if (qr?.id === c.id) qr = null;
    if (again) await addPhone(c.name);
  }

  async function toggleCamera(c: CameraSource) {
    c.on = !c.on;
    await syncCameras();
  }

  function rename(c: CameraSource, typed: string) {
    // A live camera keeps its name: learners follow it by name.
    if (c.on) return;
    c.name = cameraName(
      typed,
      c.name,
      sources.filter((x) => x !== c).map((x) => x.name)
    );
  }

  async function toggleMic() {
    if (!room) return;
    try {
      await room.localParticipant.setMicrophoneEnabled(!micLive);
      micLive = !micLive;
    } catch {
      news = t('live_studio_mic_blocked');
    }
  }

  // The layout and switches reach every learner as the host's attributes (FR-7, FR-18).
  $effect(() => {
    const attrs = layoutAttributes({
      main: mainView,
      extra: extraView || null,
      looks: Object.fromEntries(
        sources.map((c) => [c.name, { mirror: c.mirror, rotate: c.rotate }])
      ),
      viewChoice: state?.view_choice ?? true,
      adaptive: state?.adaptive ?? true
    });
    if (media === 'on' && room) void room.localParticipant.setAttributes(attrs).catch(() => {});
  });

  // Show code (FR-11, LS-6a): the code editor in another tab of this browser sends the program
  // here; the studio checks it and sends it to everyone in the session, and again to anyone who
  // joins later.
  let showing = $state(false);
  let shown = $state<Extract<CodeMessage, { t: 'code' }> | null>(null);
  let board: BoardMessage | null = null;
  let codeChannel: BroadcastChannel | null = null;
  let hello: ReturnType<typeof setInterval> | null = null;
  // The shared code is kept with an open recording too (LS-REC2b): the egress can't record it.
  const recorder = codeRecorder((m) =>
    token && sessionId ? recordCode(fetch, token, sessionId, m) : Promise.resolve(null)
  );

  async function sendCode(m: CodeMessage, to?: string[]) {
    try {
      await room?.localParticipant.sendText(encodeCode(m), {
        topic: CODE_TOPIC,
        ...(to ? { destinationIdentities: to } : {})
      });
    } catch {
      news = t('live_studio_code_failed');
    }
  }

  function startCode() {
    if (showing || typeof BroadcastChannel === 'undefined') return;
    showing = true;
    const channel = new BroadcastChannel(CODE_CHANNEL);
    codeChannel = channel;
    channel.onmessage = (e: MessageEvent) => {
      const d = e.data as {
        t?: unknown;
        name?: unknown;
        program?: unknown;
        python?: unknown;
        display?: unknown;
        pins?: unknown;
      };
      if (d?.t === 'board') {
        // The on-screen micro:bit (LS-6b): only alongside a program, and only as it changes.
        const b = boardMessage(d.display, d.pins);
        if (!b || !shown || JSON.stringify(board) === JSON.stringify(b)) return;
        board = b;
        void sendCode(b);
        return;
      }
      if (d?.t !== 'program') return;
      const m = codeMessage(d.name, d.program, d.python);
      if (!m || m.t !== 'code') return;
      if (shown && JSON.stringify(shown) === JSON.stringify(m)) return;
      shown = m;
      void sendCode(m);
      recorder.offer(m);
    };
    channel.postMessage({ t: 'studio' });
    hello = setInterval(() => channel.postMessage({ t: 'studio' }), STUDIO_HELLO_MS);
  }

  function stopCode() {
    if (hello) clearInterval(hello);
    hello = null;
    codeChannel?.close();
    codeChannel = null;
    if (showing && shown) {
      void sendCode({ t: 'hide' });
      recorder.offer({ t: 'hide' });
    }
    showing = false;
    shown = null;
    board = null;
  }

  async function stopMedia() {
    stopCode();
    for (const tr of sent.values()) tr.stop();
    sent.clear();
    await room?.disconnect();
  }

  function preview(node: HTMLVideoElement, track: LocalVideoTrack | undefined) {
    let attached = track;
    attached?.attach(node);
    return {
      update(next: LocalVideoTrack | undefined) {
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

  onDestroy(() => stopCode());
  onDestroy(() => {
    stop();
    void stopMedia();
  });
</script>

<section class="studio-page" aria-live="polite">
  {#if phase === 'loading'}
    <p>{t('live_loading')}</p>
  {:else if phase === 'signin'}
    <p>{t('live_studio_sign_in')}</p>
    <p><a href="/account/">{t('live_studio_sign_in_link')}</a></p>
  {:else if phase === 'list'}
    {#if message}<p class="note">{message}</p>{/if}
    <h2>{t('live_studio_yours')}</h2>
    {#if hosted.length > 0}
      <ul class="sessions">
        {#each hosted as h (h.id)}
          <li>
            <a href={`?s=${h.id}`}>{h.title}</a>
            <span>
              {when(h.starts_at)} · {t('live_minutes').replace('{n}', String(h.duration_minutes))}
            </span>
            {#if h.my_role === 'coach'}
              <button
                type="button"
                class="button secondary"
                disabled={busy}
                onclick={() => void cancelSession(h.id)}
              >
                {t('live_studio_cancel')}
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p>{t('live_studio_none')}</p>
    {/if}

    <h2>{t('live_studio_schedule')}</h2>
    <form class="schedule" onsubmit={submit} novalidate>
      <label for="live-studio-title">{t('live_studio_title_label')}</label>
      <input
        id="live-studio-title"
        bind:value={form.title}
        maxlength="120"
        aria-invalid={wrongField === 'title'}
        aria-describedby={wrongField === 'title' ? 'live-studio-wrong' : undefined}
      />
      <label for="live-studio-lessons">{t('live_studio_lessons_label')}</label>
      <input
        id="live-studio-lessons"
        bind:value={form.lessons}
        aria-invalid={wrongField === 'lessons'}
        aria-describedby="live-studio-lessons-hint"
      />
      <p id="live-studio-lessons-hint" class="hint">{t('live_studio_lessons_hint')}</p>
      <div class="row">
        <span>
          <label for="live-studio-date">{t('live_studio_date')}</label>
          <input
            id="live-studio-date"
            type="date"
            bind:value={form.date}
            aria-invalid={wrongField === 'date'}
          />
        </span>
        <span>
          <label for="live-studio-time">{t('live_studio_time')}</label>
          <input
            id="live-studio-time"
            type="time"
            bind:value={form.time}
            aria-invalid={wrongField === 'time'}
          />
        </span>
      </div>
      <div class="row">
        <span>
          <label for="live-studio-duration">{t('live_studio_duration')}</label>
          <input
            id="live-studio-duration"
            type="number"
            min="15"
            max="180"
            step="5"
            bind:value={form.duration}
            aria-invalid={wrongField === 'duration'}
          />
        </span>
        <span>
          <label for="live-studio-max">{t('live_studio_max')}</label>
          <input
            id="live-studio-max"
            type="number"
            min="1"
            max="200"
            bind:value={form.max}
            aria-invalid={wrongField === 'max'}
          />
        </span>
        <span>
          <label for="live-studio-grade">{t('live_studio_grade')}</label>
          <select id="live-studio-grade" bind:value={form.grade}>
            <option value="">{t('live_studio_grade_any')}</option>
            <option value="R">R</option>
            {#each [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as g (g)}
              <option value={String(g)}>{g}</option>
            {/each}
          </select>
        </span>
      </div>
      <fieldset>
        <legend>{t('live_studio_audience')}</legend>
        <label class="choice">
          <input type="radio" bind:group={form.audience} value="class" />
          {t('live_studio_audience_class')}
        </label>
        <label class="choice">
          <input type="radio" bind:group={form.audience} value="organisation" />
          {t('live_studio_audience_school')}
        </label>
        <label class="choice">
          <input type="radio" bind:group={form.audience} value="public" />
          {t('live_studio_audience_public')}
        </label>
      </fieldset>
      {#if form.audience !== 'public'}
        <label for="live-studio-place">
          {form.audience === 'class' ? t('live_studio_which_class') : t('live_studio_which_school')}
        </label>
        <select
          id="live-studio-place"
          bind:value={form.place}
          aria-invalid={wrongField === 'place'}
        >
          <option value="" disabled>{t('live_studio_choose')}</option>
          {#each form.audience === 'class' ? classes : schools as p (p.id)}
            <option value={p.id}>{p.name}</option>
          {/each}
        </select>
      {:else}
        <p class="hint">{t('live_studio_public_hint')}</p>
      {/if}
      {#if wrongField}
        <p id="live-studio-wrong" class="note" role="alert">
          {t(`live_studio_wrong_${wrongField}`)}
        </p>
      {/if}
      <button class="button" type="submit" disabled={busy}>
        {t('live_studio_schedule_button')}
      </button>
    </form>
  {:else if phase === 'studio' && state}
    <header class="top">
      <h2>{state.title}</h2>
      <p>
        {when(state.starts_at)} · {t('live_minutes').replace('{n}', String(state.duration_minutes))}
        {#if state.ended}· <strong>{t('live_studio_ended')}</strong>{/if}
      </p>
      {#if meter}
        <p class="meter">
          {t('live_studio_meter')
            .replace('{mb}', String(meter.standard))
            .replace('{saver}', String(meter.dataSaver))
            .replace('{rate}', String(meter.per30))}
        </p>
      {/if}
      <LiveRecording
        {labels}
        notice={recNotice}
        busy={recBusy}
        onToggle={(on) => void toggleRecording(on)}
      />
      {#if news}<p class="news" role="status">{news}</p>{/if}
      {#if message}<p class="note">{message}</p>{/if}
    </header>

    {#if namesFor}
      <label class="choice names">
        <input
          type="checkbox"
          checked={namesOn}
          disabled={busy}
          onchange={() => void toggleNames()}
        />
        {t('live_studio_names')}
      </label>
    {/if}

    {#if !state.ended}
      <div class="controls" role="group" aria-label={t('live_studio_controls')}>
        <button
          type="button"
          class="button secondary"
          disabled={busy}
          aria-pressed={state.locked}
          onclick={() =>
            void act(
              () => control(fetch, tk(), s(), state?.locked ? 'unlock' : 'lock'),
              state?.locked ? 'live_studio_unlocked' : 'live_studio_locked'
            )}
        >
          {state.locked ? t('live_studio_unlock') : t('live_studio_lock')}
        </button>
        <button
          type="button"
          class="button secondary"
          disabled={busy}
          aria-pressed={state.waiting_room}
          onclick={() =>
            void act(
              () => control(fetch, tk(), s(), state?.waiting_room ? 'waiting_off' : 'waiting_on'),
              'live_studio_saved'
            )}
        >
          {state.waiting_room ? t('live_studio_waiting_off') : t('live_studio_waiting_on')}
        </button>
        <button
          type="button"
          class="button secondary"
          disabled={busy || micOn.length === 0}
          onclick={() => void act(() => mic(fetch, tk(), s(), null, false), 'live_studio_muted')}
        >
          {t('live_studio_mute_all')}
        </button>
        {#if confirmEnd}
          <button
            type="button"
            class="button danger"
            disabled={busy}
            onclick={() => {
              confirmEnd = false;
              void act(() => end(fetch, tk(), s()), 'live_studio_ended');
            }}
          >
            {t('live_studio_end_yes')}
          </button>
          <button type="button" class="button secondary" onclick={() => (confirmEnd = false)}>
            {t('live_studio_keep')}
          </button>
        {:else if state.is_host}
          <button
            type="button"
            class="button danger"
            disabled={busy}
            onclick={() => (confirmEnd = true)}
          >
            {t('live_studio_end')}
          </button>
        {/if}
      </div>

      <fieldset class="switches">
        <legend>{t('live_studio_switches')}</legend>
        <label class="choice">
          <input
            type="checkbox"
            checked={state.view_choice}
            disabled={busy}
            onchange={(e) =>
              void act(
                () =>
                  setSwitches(
                    fetch,
                    tk(),
                    s(),
                    (e.currentTarget as HTMLInputElement).checked,
                    state?.adaptive ?? true
                  ),
                'live_studio_saved'
              )}
          />
          {t('live_studio_view_choice')}
        </label>
        <label class="choice">
          <input
            type="checkbox"
            checked={state.adaptive}
            disabled={busy}
            onchange={(e) =>
              void act(
                () =>
                  setSwitches(
                    fetch,
                    tk(),
                    s(),
                    state?.view_choice ?? true,
                    (e.currentTarget as HTMLInputElement).checked
                  ),
                'live_studio_saved'
              )}
          />
          {t('live_studio_adaptive')}
        </label>
        <p class="hint">{t('live_studio_switches_hint')}</p>
      </fieldset>
    {/if}

    {#if !state.ended}
      <section class="media" aria-labelledby="live-studio-media">
        <h3 id="live-studio-media">{t('live_studio_media')}</h3>
        {#if media === 'off'}
          <p class="hint">{t('live_studio_media_hint')}</p>
          <button type="button" class="button" onclick={() => void startMedia()}>
            {t('live_studio_go_live')}
          </button>
        {:else if media === 'starting'}
          <p>{t('live_loading')}</p>
        {:else}
          <p class="actions">
            <button
              type="button"
              class="button secondary"
              aria-pressed={micLive}
              onclick={() => void toggleMic()}
            >
              {micLive ? t('live_studio_mic_off') : t('live_studio_mic_on')}
            </button>
            <button
              type="button"
              class="button secondary"
              aria-pressed={showing}
              onclick={() => (showing ? stopCode() : startCode())}
            >
              {showing ? t('live_studio_code_stop') : t('live_studio_code_show')}
            </button>
          </p>
          {#if showing}
            <p class="hint">
              {#if shown}
                {t('live_studio_code_showing').replace(
                  '{name}',
                  shown.name || t('live_code_untitled')
                )}
              {:else}
                {t('live_studio_code_waiting')}
              {/if}
              <a href="/code/" target="_blank" rel="noopener">{t('live_studio_code_open')}</a>
            </p>
          {/if}
          <ul class="cams">
            {#each sources as c (c.deviceId)}
              <li>
                {#if previews[c.deviceId]}
                  <video
                    muted
                    playsinline
                    autoplay
                    use:preview={previews[c.deviceId]}
                    style:transform={lookTransform(c)}
                    aria-label={c.name}
                  ></video>
                {/if}
                <label class="name">
                  <span>{t('live_studio_camera_name')}</span>
                  <input
                    value={c.name}
                    maxlength="24"
                    disabled={c.on}
                    onchange={(e) => rename(c, e.currentTarget.value)}
                  />
                </label>
                <span class="actions">
                  <button
                    type="button"
                    class="button secondary"
                    aria-pressed={c.on}
                    disabled={!c.on && liveNames.length >= PLATFORM_DEFAULTS.maxCoachCameras}
                    onclick={() => void toggleCamera(c)}
                  >
                    {c.on ? t('live_studio_camera_stop') : t('live_studio_camera_start')}
                  </button>
                  <button
                    type="button"
                    class="button secondary"
                    aria-pressed={c.mirror}
                    onclick={() => (c.mirror = !c.mirror)}
                  >
                    {t('live_studio_mirror')}
                  </button>
                  <button
                    type="button"
                    class="button secondary"
                    onclick={() => (c.rotate = turn(c.rotate))}
                  >
                    {t('live_studio_turn')}
                  </button>
                </span>
              </li>
            {/each}
          </ul>
          {#if liveNames.length > 0}
            <div class="row">
              <span>
                <label for="live-studio-main">{t('live_studio_main_view')}</label>
                <select id="live-studio-main" bind:value={mainView}>
                  {#each liveNames as n (n)}<option value={n}>{n}</option>{/each}
                </select>
              </span>
              <span>
                <label for="live-studio-extra">{t('live_studio_extra_view')}</label>
                <select id="live-studio-extra" bind:value={extraView}>
                  <option value="">{t('live_studio_no_extra')}</option>
                  {#each liveNames.filter((n) => n !== mainView) as n (n)}
                    <option value={n}>{n}</option>
                  {/each}
                </select>
              </span>
            </div>
          {/if}
        {/if}

        <h4>{t('live_studio_phones')}</h4>
        <p class="hint">{t('live_studio_phones_hint')}</p>
        {#if phones.length > 0}
          <ul class="people">
            {#each phones as c (c.id)}
              {@const status = camStatus(c, inRoom, media === 'on')}
              <li>
                <span>{c.name} · {t(`live_studio_phone_${status}`)}</span>
                {#if status === 'offline'}
                  <button
                    type="button"
                    class="button secondary"
                    disabled={busy}
                    onclick={() => void removePhone(c, true)}
                  >
                    {t('live_studio_phone_again')}
                  </button>
                {/if}
                <button
                  type="button"
                  class="button secondary"
                  disabled={busy}
                  onclick={() => void removePhone(c)}
                >
                  {t('live_studio_phone_remove')}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
        {#if qr}
          <figure class="qr">
            <img src={qr.image} alt={t('live_studio_phone_qr_alt').replace('{name}', qr.name)} />
            <figcaption>
              {t('live_studio_phone_scan').replace('{name}', qr.name)}
              <a href={qr.link} target="_blank" rel="noopener noreferrer">
                {t('live_studio_phone_link')}
              </a>
            </figcaption>
          </figure>
        {/if}
        <button
          type="button"
          class="button secondary"
          disabled={busy}
          onclick={() => void addPhone()}
        >
          {t('live_studio_phone_add')}
        </button>
      </section>
    {/if}

    <div class="panels">
      <details open>
        <summary>
          {t('live_studio_waiting')} ({lists.waiting.length})
        </summary>
        {#if lists.waiting.length > 0}
          <p>
            <button
              class="button"
              type="button"
              disabled={busy}
              onclick={() => void act(() => admit(fetch, tk(), s(), null), 'live_studio_admitted')}
            >
              {t('live_studio_admit_all')}
            </button>
          </p>
          <ul class="people">
            {#each lists.waiting as p (p.identity)}
              <li>
                <span>{label(p.identity, p.name)}</span>
                <button
                  type="button"
                  class="button secondary"
                  disabled={busy}
                  onclick={() =>
                    void act(() => admit(fetch, tk(), s(), [p.identity]), 'live_studio_admitted')}
                >
                  {t('live_studio_admit')}
                </button>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="hint">{t('live_studio_nobody_waiting')}</p>
        {/if}
      </details>

      <details open>
        <summary>{t('live_studio_hands')} ({raised.length})</summary>
        {#if raised.length > 0}
          <ul class="people">
            {#each raised as h (h.identity)}
              <li>
                <span>✋ {label(h.identity, h.name)}</span>
                <button
                  type="button"
                  class="button secondary"
                  disabled={busy}
                  onclick={() =>
                    void act(() => handDown(fetch, tk(), s(), h.identity), 'live_studio_saved')}
                >
                  {t('live_studio_hand_down')}
                </button>
              </li>
            {/each}
          </ul>
          <button
            type="button"
            class="button secondary"
            disabled={busy}
            onclick={() => void act(() => handDown(fetch, tk(), s(), null), 'live_studio_saved')}
          >
            {t('live_studio_hands_down')}
          </button>
        {:else}
          <p class="hint">{t('live_studio_no_hands')}</p>
        {/if}
      </details>

      <details open>
        <summary>{t('live_studio_questions')} ({pending.length})</summary>
        {#if asked.length > 0}
          <ul class="questions">
            {#each asked as q (q.id)}
              <li class:done={q.answered}>
                <p>
                  <strong>{label(q.asker, q.name)}:</strong>
                  {q.body}
                  {#if q.shown}<span class="tag">{t('live_studio_shown')}</span>{/if}
                  {#if q.answered}<span class="tag">{t('live_studio_answered')}</span>{/if}
                </p>
                <p class="actions">
                  <button
                    type="button"
                    class="button secondary"
                    disabled={busy}
                    onclick={() =>
                      void act(
                        () => setQuestion(fetch, tk(), s(), q.id, q.shown ? 'unshow' : 'show'),
                        'live_studio_saved'
                      )}
                  >
                    {q.shown ? t('live_studio_unshow') : t('live_studio_show')}
                  </button>
                  {#if !q.answered}
                    <button
                      type="button"
                      class="button secondary"
                      disabled={busy}
                      onclick={() =>
                        void act(
                          () => setQuestion(fetch, tk(), s(), q.id, 'answered'),
                          'live_studio_saved'
                        )}
                    >
                      {t('live_studio_mark_answered')}
                    </button>
                  {/if}
                  <button
                    type="button"
                    class="button secondary"
                    disabled={busy}
                    onclick={() =>
                      void act(
                        () => setQuestion(fetch, tk(), s(), q.id, 'hide'),
                        'live_studio_saved'
                      )}
                  >
                    {t('live_studio_hide')}
                  </button>
                </p>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="hint">{t('live_studio_no_questions')}</p>
        {/if}
      </details>

      <details open>
        <summary>{t('live_studio_learners')} ({lists.learners.length})</summary>
        {#if lists.learners.length > 0}
          <ul class="people">
            {#each lists.learners as p (p.identity)}
              {@const on = micOn.includes(p.identity)}
              <li>
                <span>{label(p.identity, p.name)}{on ? ' 🎙' : ''}</span>
                {#if !state.ended}
                  <button
                    type="button"
                    class="button secondary"
                    disabled={busy}
                    aria-pressed={on}
                    onclick={() =>
                      void act(
                        () => mic(fetch, tk(), s(), p.identity, !on),
                        on ? 'live_studio_mic_stopped' : 'live_studio_mic_allowed'
                      )}
                  >
                    {on ? t('live_studio_mic_stop') : t('live_studio_mic_allow')}
                  </button>
                  {#if confirmRemove === p.identity}
                    <button
                      type="button"
                      class="button danger"
                      disabled={busy}
                      onclick={() => {
                        confirmRemove = null;
                        void act(() => remove(fetch, tk(), s(), p.identity), 'live_studio_removed');
                      }}
                    >
                      {t('live_studio_remove_yes')}
                    </button>
                  {:else}
                    <button
                      type="button"
                      class="button secondary"
                      disabled={busy}
                      onclick={() => (confirmRemove = p.identity)}
                    >
                      {t('live_studio_remove')}
                    </button>
                  {/if}
                {/if}
              </li>
            {/each}
          </ul>
        {:else}
          <p class="hint">{t('live_studio_no_learners')}</p>
        {/if}
      </details>

      <details>
        <summary>{t('live_studio_adults')} ({lists.adults.length})</summary>
        {#if lists.adults.length > 0}
          <ul class="people">
            {#each lists.adults as p (p.identity)}
              <li>
                <span>{label(p.identity, p.name)}</span>
                <span class="tag">
                  {p.role === 'cohost' ? t('live_studio_cohost') : t('live_studio_observer')}
                </span>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="hint">{t('live_studio_no_adults')}</p>
        {/if}
      </details>

      {#if state.is_host && !state.ended}
        <details>
          <summary>{t('live_studio_cohosts')}</summary>
          <p class="hint">{t('live_studio_cohosts_hint')}</p>
          {#if choices.some((c) => c.invited)}
            <ul class="people">
              {#each choices.filter((c) => c.invited) as c (c.user_id)}
                <li>
                  <span>{c.name}</span>
                  <button
                    type="button"
                    class="button secondary"
                    disabled={busy}
                    onclick={() => void cohost(c.user_id, false)}
                  >
                    {t('live_studio_cohost_remove')}
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
          {#if choices.some((c) => !c.invited)}
            <label for="live-studio-cohost">{t('live_studio_cohost_pick')}</label>
            <select id="live-studio-cohost" bind:value={pick}>
              <option value="">{t('live_studio_cohost_none')}</option>
              {#each choices.filter((c) => !c.invited) as c (c.user_id)}
                <option value={c.user_id}>
                  {c.name} · {c.kind === 'staff'
                    ? t('live_studio_cohost_staff')
                    : t('live_studio_cohost_coach')}
                </option>
              {/each}
            </select>
            <button
              type="button"
              class="button"
              disabled={busy || !pick}
              onclick={() => void cohost(pick, true)}
            >
              {t('live_studio_cohost_invite')}
            </button>
          {:else if choices.length === 0}
            <p class="hint">{t('live_studio_cohost_nobody')}</p>
          {/if}
        </details>
      {/if}
    </div>
    {#if sessionId}<LiveReport {labels} {token} {sessionId} />{/if}
    <p><a href="/live/studio/">{t('live_studio_back')}</a></p>
  {/if}
</section>

<style>
  .studio-page {
    margin: var(--space-3) 0;
  }

  .meter {
    font-size: 0.9rem;
  }

  .qr img {
    display: block;
    width: 12rem;
    max-width: 100%;
    height: auto;
    image-rendering: pixelated;
  }

  .sessions,
  .people,
  .questions {
    margin: 0 0 var(--space-3);
    padding: 0;
    list-style: none;
  }

  .sessions li,
  .people li,
  .questions li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--color-border);
  }

  .questions li {
    display: block;
  }

  .questions li.done {
    opacity: 0.75;
  }

  .questions p {
    margin: 0 0 var(--space-1);
    overflow-wrap: anywhere;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .schedule {
    display: grid;
    gap: var(--space-2);
    max-width: 40rem;
  }

  .schedule input,
  .schedule select {
    min-height: 48px;
    box-sizing: border-box;
    max-width: 100%;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  .row span {
    display: grid;
    gap: var(--space-1);
  }

  fieldset {
    margin: 0;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
  }

  .choice {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 48px;
  }

  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: var(--space-3) 0;
  }

  .switches {
    margin-bottom: var(--space-3);
  }

  .media {
    margin-bottom: var(--space-3);
  }

  .cams {
    margin: var(--space-2) 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: var(--space-3);
  }

  .cams li {
    display: grid;
    gap: var(--space-2);
    padding-bottom: var(--space-2);
    border-bottom: 1px solid var(--color-border);
  }

  .cams video {
    width: 100%;
    max-width: 20rem;
    border-radius: var(--radius-card);
    background: var(--color-text);
  }

  .name {
    display: grid;
    gap: var(--space-1);
  }

  .name input {
    min-height: 48px;
    max-width: 100%;
    box-sizing: border-box;
  }

  @media (min-width: 900px) {
    .cams {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  .panels {
    display: grid;
    gap: var(--space-2);
  }

  details {
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
  }

  summary {
    min-height: 48px;
    display: flex;
    align-items: center;
    font-weight: 600;
    cursor: pointer;
  }

  /* A laptop, or a tablet in landscape (FR-20): the panels side by side. */
  @media (min-width: 900px) {
    .panels {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: start;
    }
  }

  .secondary {
    background: var(--color-surface);
    color: var(--color-text);
    border: 1px solid var(--color-border);
  }

  .danger {
    background: var(--color-error);
    color: var(--color-on-accent);
  }

  .button:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .note {
    font-weight: 600;
  }

  .tag {
    padding: 0 var(--space-2);
    border-radius: var(--radius-card);
    background: var(--color-gold-tint);
    color: var(--color-on-gold);
    font-size: var(--text-sm);
  }

  .hint {
    font-size: var(--text-sm);
  }
</style>
