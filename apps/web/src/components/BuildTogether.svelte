<script lang="ts">
  // Build together (BT-A2; spec docs/specs/build-together.md §3.1, §4.1, §4.2): build one program
  // with people from your class, team or staff, each on their own phone. Loaded only when someone
  // opens it (spec §5: the Build together code loads only when a room opens).
  // Picture messages only, no typing (BT-9). The program is never kept by the room; each phone
  // keeps its own copy (BT-4).
  import { onDestroy, onMount } from 'svelte';
  import type * as Blockly from 'blockly/core';
  import { moduleNotice, myModules } from '../account/modules';
  import { iconSvg } from '../brand-icons';
  import { featureOn } from '../site';
  import { whoEnters } from '../competitions/entrant';
  import {
    circleMembers,
    circles as loadCircles,
    invite,
    openRooms,
    qrLink,
    roomQr,
    ticket,
    type Circle,
    type CircleMember,
    type OpenRoom
  } from '../rooms/api';
  import {
    type EndReason,
    type FromRoom,
    RoomConnection,
    type RoomMember,
    type SocketLike,
    type Status,
    wsUrl
  } from '../rooms/connection';
  import RegisterWays from './RegisterWays.svelte';
  import { attachSync, type Sync } from '../rooms/sync';
  import {
    ASK_AGAIN_MS,
    askState,
    onMobileData,
    voiceMbPerMinute,
    voiceWhy,
    type VoiceLine
  } from '../rooms/voice';

  interface Props {
    labels: Record<string, string>;
    workspace: () => Blockly.WorkspaceSvg | undefined;
    /** Starts a new program on this phone for the room (a joiner keeps their own program). */
    newCopy: () => void;
    /** Runs the program in the simulator on this phone. */
    run: () => void;
    /** The program changed from the room: the editor refreshes its Python and saves its copy. */
    changed: () => void;
    /** A room QR code from the address (?room=), to join straight away. */
    qr: string | null;
    onclose: () => void;
  }
  let { labels, workspace, newCopy, run, changed, qr, onclose }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  // Picture messages (BT-9) with their brand icons (Lucide, brand/icons/icons.json).
  const PICTURES = [
    ['thumbs', iconSvg('thumbs up')],
    ['your_turn', iconSvg('your turn')],
    ['look', iconSvg('look here')],
    ['help', iconSvg('help')],
    ['try', iconSvg('try it')],
    ['well_done', iconSvg('well done')]
  ] as const;

  // Sub-switches (MOD-g4u, MOD-g4v): the platform's site switch, then what the room says for this
  // organisation and class. The rooms service drops what is off whatever the phone sends.
  const picturesSite = featureOn('room_pictures') || __RFA_SHOW_DRAFTS__;
  const swapSite = featureOn('room_swap') || __RFA_SHOW_DRAFTS__;
  let roomPictures = $state(true);
  let roomSwap = $state(true);
  const picturesOn = $derived(picturesSite && roomPictures);
  const swapOn = $derived(swapSite && roomSwap);

  let token = $state<string | null>(null);
  let message = $state('');
  // Signed out: Build together needs registering (access and profile AP-3, AP-a2c2).
  let signedOut = $state(false);
  let busy = $state(false);
  let circles = $state<Circle[]>([]);
  let rooms = $state<OpenRoom[]>([]);
  let loaded = $state(false);

  // In a room.
  let room = $state<{ id: string; kind: Circle['kind']; circle: string } | null>(null);
  let status = $state<Status>('connecting');
  let me = $state('');
  let driver = $state<string | null>(null);
  let members = $state<RoomMember[]>([]);
  /** BT-25: a parent is listening, muted (every phone in the room shows it). */
  let parentListening = $state(false);
  /** BT-D3: a child's Ask to talk is waiting for their parent; the phone asks again. */
  let askAgain: ReturnType<typeof setTimeout> | null = null;
  const iAmLearner = $derived(members.find((x) => x.id === me)?.kind === 'learner');
  let asking = $state<string | null>(null);
  let asked = $state(false);
  let news = $state('');
  let others = $state<CircleMember[]>([]);
  let chosen = $state<string[]>([]);
  let qrImage = $state('');
  let connection: RoomConnection | null = null;
  let sync: Sync | null = null;

  // Voice (BT-B3): push to talk; the voice code loads only when someone joins voice.
  let voiceOn = $state(false);
  let voiceState = $state<'off' | 'asking' | 'connecting' | 'in'>('off');
  let voiceNote = $state('');
  // Children are talking (BT-C, BT-D): everyone sees the 🔴 sign; a listening parent shows too.
  let voiceChildren = $state(false);
  let minutesLeft = $state<number | null>(null);
  let identities = $state<Record<string, string>>({});
  let speaking = $state<string[]>([]);
  let talking = $state(false);
  let needsTap = $state(false);
  let mobileOk = $state(false);
  let confirmData = $state(false);
  let line: VoiceLine | null = null;
  const talkers = $derived(
    members.filter((m) => identities[m.id] && speaking.includes(identities[m.id] ?? ''))
  );

  const nameOf = (id: string | null) => members.find((m) => m.id === id)?.name ?? '?';
  const meMember = $derived(members.find((m) => m.id === me));
  const driving = $derived(driver !== null && driver === me);
  const circleName = (kind: string, id: string) =>
    circles.find((c) => c.kind === kind && c.id === id)?.name ?? t(`rooms_${kind}`);

  function say(text: string) {
    news = text;
  }

  onMount(async () => {
    const who = await whoEnters();
    token = who?.token ?? null;
    if (!token) {
      signedOut = true;
      loaded = true;
      return;
    }
    if (qr) {
      newCopy();
      await enter({ qr });
      return;
    }
    await refresh();
  });

  async function refresh() {
    if (!token) return;
    const [c, r] = await Promise.all([loadCircles(fetch, token), openRooms(fetch, token)]);
    loaded = true;
    if (!c.ok) {
      message = c.error === 'offline' ? await offNotice(t('rooms_offline')) : t('rooms_none');
      return;
    }
    circles = c.value;
    rooms = r.ok ? r.value : [];
    // Keep what the last room said ("You left the room…") until the next Start or Join.
    if (circles.length === 0) message = await offNotice(t('rooms_none'));
  }

  /** Why there is nowhere to build together, in plain words (modules MOD-16), offline too. */
  async function offNotice(otherwise: string): Promise<string> {
    if (!token) return otherwise;
    let store: Storage;
    try {
      store = window.localStorage;
    } catch {
      return otherwise;
    }
    const list = await myModules(fetch, token, store);
    const notice = list ? moduleNotice(list, 'build_together') : null;
    if (!notice) return otherwise;
    const words =
      notice.kind === 'platform'
        ? t('rooms_module_off_platform')
        : t(notice.kind === 'organisation' ? 'rooms_module_off_org' : 'rooms_module_not_included');
    return words.replace('{n}', notice.organisation);
  }

  async function enter(where: Parameters<typeof ticket>[2]) {
    if (!token || busy) return;
    busy = true;
    message = '';
    const made = await ticket(fetch, token, where);
    busy = false;
    if (!made.ok) {
      message = made.error === 'offline' ? t('rooms_offline') : t('rooms_ended_refused');
      loaded = true;
      return;
    }
    const { room: id, kind, circle } = made.value;
    room = { id, kind, circle };
    status = 'connecting';
    const session = token;
    connection = new RoomConnection(
      id,
      {
        ticket: async () => {
          const again = await ticket(fetch, session, { kind, circle, room: id });
          return again.ok ? { ok: true, ticket: again.value.ticket } : again;
        },
        open: (url) => new WebSocket(url) as unknown as SocketLike,
        url: (r, tk) => wsUrl(window.location.origin, r, tk),
        setTimer: (fn, ms) => setTimeout(fn, ms),
        clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>)
      },
      onRoom,
      onStatus
    );
    const ws = workspace();
    if (ws) {
      sync = attachSync(ws, connection, (by) => {
        changed();
        if (by) say(`${nameOf(by)} ${t('rooms_changed')}`);
      });
    }
    await connection.connect(made.value.ticket);
  }

  function onStatus(next: Status, reason?: EndReason) {
    status = next;
    if (next !== 'closed') return;
    void leaveVoice();
    voiceOn = false;
    voiceNote = '';
    sync?.detach();
    sync = null;
    connection = null;
    room = null;
    members = [];
    driver = null;
    asking = null;
    asked = false;
    qrImage = '';
    const key = `rooms_ended_${reason ?? 'left'}`;
    message = labels[key] ?? t('rooms_ended_closed');
    void refresh();
  }

  function onRoom(m: FromRoom) {
    switch (m.t) {
      case 'state': {
        me = m.you;
        members = m.members;
        roomPictures = m.pictures !== false;
        roomSwap = m.swap !== false;
        setDriver(m.driver);
        if (asking && !members.some((x) => x.id === asking)) asking = null;
        return;
      }
      case 'driver':
        setDriver(m.id);
        say(m.id === me ? t('rooms_you_drive') : `${nameOf(m.id)} ${t('rooms_now_driving')}`);
        return;
      case 'ask':
        asking = m.by;
        say(`${nameOf(m.by)} ${t('rooms_ask_from')}`);
        return;
      case 'not_now':
        asked = false;
        say(t('rooms_not_now_said'));
        return;
      case 'msg':
        say(`${nameOf(m.by)} ${t('rooms_said')} ${t(`rooms_pic_${m.id}`)}`);
        return;
      case 'point':
        sync?.onMessage(m);
        say(`${nameOf(m.by)} ${t('rooms_pointing')}`);
        return;
      case 'run':
        if (m.by !== me) {
          run();
          say(`${nameOf(m.by)} ${t('rooms_ran')}`);
        }
        return;
      case 'report':
        say(t('rooms_report_got'));
        return;
      case 'voice_on':
        voiceOn = true;
        minutesLeft = m.minutesLeft;
        identities = m.identities;
        voiceChildren = m.children === true;
        return;
      case 'voice_token':
        minutesLeft = m.minutesLeft;
        void joinVoice(m.url, m.token);
        return;
      case 'voice_wait': {
        voiceState = 'off';
        const state = askState(m.state);
        voiceNote = t(`rooms_voice_wait_${state}`);
        if (askAgain) clearTimeout(askAgain);
        askAgain =
          state === 'waiting'
            ? setTimeout(() => {
                askAgain = null;
                if (status === 'open' && voiceState === 'off' && send({ t: 'voice' }))
                  voiceState = 'asking';
              }, ASK_AGAIN_MS)
            : null;
        return;
      }
      case 'listening':
        parentListening = m.on === true;
        return;
      case 'voice_off': {
        voiceOn = false;
        voiceChildren = false;
        identities = {};
        speaking = [];
        void leaveVoice();
        voiceNote = t(`rooms_voice_off_${voiceWhy(m.why)}`);
        return;
      }
      default:
        sync?.onMessage(m);
    }
  }

  function setDriver(id: string | null) {
    driver = id;
    if (id === me) {
      asked = false;
    } else {
      asking = null;
    }
    sync?.setDriving(id !== null && id === me);
  }

  async function startIn(circle: Circle) {
    // The opener keeps working on the program they have open: it becomes the room's.
    await enter({ kind: circle.kind, circle: circle.id });
    if (room) await loadOthers();
  }

  async function join(r: OpenRoom) {
    newCopy();
    await enter({ kind: r.circle_kind, circle: r.circle_id, room: r.room });
  }

  async function loadOthers() {
    if (!token || !room) return;
    const got = await circleMembers(fetch, token, {
      kind: room.kind,
      id: room.circle,
      name: ''
    });
    others = got.ok ? got.value : [];
  }

  async function sendInvites() {
    if (!token || !room || chosen.length === 0) return;
    const people = others.filter((o) => chosen.includes(o.id));
    const done = await invite(fetch, token, room.id, people);
    say(done.ok ? t('rooms_invited') : t('rooms_offline'));
    if (done.ok) chosen = [];
  }

  async function showQr() {
    if (!token || !room) return;
    const made = await roomQr(fetch, token, {
      kind: room.kind,
      circle: room.circle,
      room: room.id
    });
    if (!made.ok) {
      say(t('rooms_offline'));
      return;
    }
    const { default: qrcode } = await import('qrcode-generator');
    const code = qrcode(0, 'M');
    code.addData(qrLink(window.location.origin, window.location.pathname, made.value.qr));
    code.make();
    qrImage = code.createDataURL(4, 4);
  }

  const send = (m: Parameters<RoomConnection['send']>[0]) => connection?.send(m) ?? false;

  function ask() {
    if (send({ t: 'ask' })) {
      asked = true;
      say(t('rooms_asked'));
    }
  }

  function pass(to: string) {
    send({ t: 'pass', to });
    asking = null;
  }

  function notNow() {
    send({ t: 'not_now' });
    asking = null;
  }

  function point() {
    const block = sync?.selectedBlock();
    if (block) send({ t: 'point', block });
    else say(t('rooms_point_pick'));
  }

  function runTogether() {
    if (send({ t: 'run', seed: Math.floor(Math.random() * 2 ** 32) })) run();
  }

  function report() {
    if (send({ t: 'report' })) say(t('rooms_reported'));
  }

  /** Talk by voice: on mobile data, first the estimate and "use mobile data" (BT-13). */
  function askVoice() {
    if (onMobileData() && !mobileOk) {
      confirmData = true;
      return;
    }
    confirmData = false;
    voiceNote = '';
    if (send({ t: 'voice' })) voiceState = 'asking';
  }

  function useMobileData() {
    mobileOk = true;
    askVoice();
  }

  async function joinVoice(url: string, joinToken: string) {
    if (line?.connected) return;
    voiceState = 'connecting';
    const { VoiceLine } = await import('../rooms/voice');
    const next = new VoiceLine({
      speaking: (ids) => (speaking = ids),
      ended: () => {
        line = null;
        talking = false;
        voiceState = 'off';
      },
      needsTap: (blocked) => (needsTap = blocked)
    });
    if (!(await next.connect(url, joinToken))) {
      voiceState = 'off';
      voiceNote = t('rooms_voice_off_unavailable');
      return;
    }
    line = next;
    voiceState = 'in';
    voiceNote = '';
  }

  async function leaveVoice() {
    const was = line;
    line = null;
    talking = false;
    needsTap = false;
    voiceState = 'off';
    await was?.leave();
  }

  async function hold(on: boolean) {
    if (!line) return;
    await line.hold(on);
    talking = line.talking;
  }

  function holdKey(e: KeyboardEvent, on: boolean) {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (on && e.repeat) return;
    void hold(on);
  }

  function leave() {
    connection?.leave();
  }

  onDestroy(() => {
    if (askAgain) clearTimeout(askAgain);
    void leaveVoice();
    connection?.leave();
  });
</script>

<section class="together" aria-labelledby="together-title">
  <div class="head">
    <h2 id="together-title">{t('rooms_title')}</h2>
    {#if !room}
      <button type="button" class="link" onclick={onclose}>{t('rooms_close')}</button>
    {/if}
  </div>

  {#if !room}
    <p>{t('rooms_intro')}</p>
    {#if message}<p class="note" role="status">{message}</p>{/if}
    {#if signedOut}
      <RegisterWays
        reason={t('rooms_sign_in')}
        {labels}
        learnerHref="/class/"
        adultHref="/account/"
      />
    {/if}
    {#if !loaded}
      <p role="status">{t('rooms_connecting')}</p>
    {:else if token}
      {#if rooms.length > 0}
        <h3>{t('rooms_join_list')}</h3>
        <ul class="list">
          {#each rooms as r (r.room)}
            <li>
              <span>{r.opened_by} · {circleName(r.circle_kind, r.circle_id)}</span>
              <button type="button" disabled={busy} onclick={() => join(r)}>
                {t('rooms_join')}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
      {#if circles.length > 0}
        <h3>{t('rooms_start')}</h3>
        <ul class="list">
          {#each circles as c (`${c.kind}:${c.id}`)}
            <li>
              <span>{c.name} <span class="muted">({t(`rooms_${c.kind}`)})</span></span>
              <button type="button" disabled={busy} onclick={() => startIn(c)}>
                {t('rooms_start_button')}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
  {:else}
    <p class="status" role="status">
      {#if status === 'connecting'}{t('rooms_connecting')}
      {:else if status === 'reconnecting'}{t('rooms_reconnecting')}
      {:else if driving}{t('rooms_you_drive')}
      {:else if driver}{nameOf(driver)} {t('rooms_now_driving')}{/if}
    </p>

    <h3>{t('rooms_members')}</h3>
    <ul class="people">
      {#each members as m (m.id)}
        <li class={`c${m.colour % 5}`}>
          <span>{m.name}{m.id === me ? ` (${t('rooms_you')})` : ''}</span>
          {#if m.id === driver}<span class="badge">{t('rooms_driving')}</span>{/if}
          {#if driving && swapOn && m.id !== me}
            <button type="button" class="small" onclick={() => pass(m.id)}>
              {t('rooms_pass_to')}
            </button>
          {/if}
        </li>
      {/each}
    </ul>

    {#if driving && swapOn && asking}
      <div class="ask" role="alert">
        <p>{nameOf(asking)} {t('rooms_ask_from')}</p>
        <button type="button" onclick={() => asking && pass(asking)}>{t('rooms_pass')}</button>
        <button type="button" class="secondary" onclick={notNow}>{t('rooms_not_now')}</button>
      </div>
    {/if}

    <div class="actions">
      {#if !driving}
        {#if swapOn}
          <button type="button" disabled={asked || status !== 'open'} onclick={ask}>
            {asked ? t('rooms_asked') : t('rooms_ask')}
          </button>
        {:else}
          <p class="muted" data-testid="rooms-swap-off">{t('rooms_swap_off')}</p>
        {/if}
        {#if meMember?.kind === 'adult'}
          <button type="button" class="secondary" onclick={() => send({ t: 'take' })}>
            {t('rooms_take')}
          </button>
        {/if}
      {/if}
      <button type="button" class="secondary" onclick={point}>{t('rooms_point')}</button>
      <button type="button" class="secondary" onclick={runTogether}>▶ {t('rooms_run')}</button>
    </div>

    <section class="voice" aria-labelledby="voice-title">
      <h3 id="voice-title">{t('rooms_voice_title')}</h3>
      {#if voiceOn && voiceChildren}
        <p class="listen" role="status" data-testid="voice-listen">
          <span aria-hidden="true">🔴</span>
          {t('rooms_voice_children_on')}
        </p>
      {/if}
      {#if parentListening}
        <p class="listen" role="status" data-testid="parent-listening">
          <span aria-hidden="true">👂</span>
          {t('rooms_voice_parent_listening')}
        </p>
      {/if}
      {#if voiceState === 'in'}
        <button
          type="button"
          class="talk"
          aria-pressed={talking}
          onpointerdown={(e) => {
            (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
            void hold(true);
          }}
          onpointerup={() => void hold(false)}
          onpointercancel={() => void hold(false)}
          onlostpointercapture={() => void hold(false)}
          onkeydown={(e) => holdKey(e, true)}
          onkeyup={(e) => holdKey(e, false)}
          oncontextmenu={(e) => e.preventDefault()}
        >
          🎙 {talking ? t('rooms_voice_talking') : t('rooms_voice_hold')}
        </button>
        {#if needsTap}
          <button type="button" class="secondary" onclick={() => void line?.startAudio()}>
            {t('rooms_voice_tap')}
          </button>
        {/if}
        <p class="muted" aria-live="polite">
          {#each talkers as m (m.id)}{m.name} {t('rooms_voice_speaking')}
          {/each}
        </p>
        <button type="button" class="secondary" onclick={() => void leaveVoice()}>
          {t('rooms_voice_leave')}
        </button>
      {:else if confirmData}
        <p class="note" role="alert">
          {t('rooms_voice_data').replace('{mb}', String(voiceMbPerMinute(members.length)))}
        </p>
        <button type="button" onclick={useMobileData}>{t('rooms_voice_use_data')}</button>
        <button type="button" class="secondary" onclick={() => (confirmData = false)}>
          {t('rooms_voice_not_now')}
        </button>
      {:else}
        <p class="muted">{voiceOn ? t('rooms_voice_on') : t('rooms_voice_about')}</p>
        <button
          type="button"
          disabled={status !== 'open' || voiceState !== 'off'}
          onclick={askVoice}
        >
          {voiceState !== 'off'
            ? t('rooms_voice_connecting')
            : iAmLearner
              ? t('rooms_voice_ask')
              : t('rooms_voice_join')}
        </button>
      {/if}
      {#if minutesLeft !== null && (voiceOn || voiceState === 'in')}
        <p class="muted">{t('rooms_voice_minutes').replace('{n}', String(minutesLeft))}</p>
      {/if}
      {#if voiceNote}<p class="note" role="status">{voiceNote}</p>{/if}
    </section>

    {#if picturesOn}
      <h3>{t('rooms_messages')}</h3>
      <div class="pictures">
        {#each PICTURES as [id, picture] (id)}
          <button
            type="button"
            class="picture"
            aria-label={t(`rooms_pic_${id}`)}
            title={t(`rooms_pic_${id}`)}
            onclick={() => send({ t: 'msg', id })}
          >
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own icon files -->
            {@html picture}
          </button>
        {/each}
      </div>
    {/if}

    <p class="news" aria-live="polite">{news}</p>

    {#if others.length > 0}
      <details>
        <summary>{t('rooms_invite')}</summary>
        <ul class="list">
          {#each others as o (o.id)}
            <li>
              <label>
                <input type="checkbox" value={o.id} bind:group={chosen} />
                {o.name}
              </label>
            </li>
          {/each}
        </ul>
        <button type="button" disabled={chosen.length === 0} onclick={sendInvites}>
          {t('rooms_invite_send')}
        </button>
      </details>
    {/if}

    <details ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !qrImage && showQr()}>
      <summary>{t('rooms_qr')}</summary>
      <p class="muted">{t('rooms_qr_about')}</p>
      {#if qrImage}
        <img src={qrImage} alt={t('rooms_qr_alt')} width="180" height="180" />
      {/if}
    </details>

    <div class="actions end">
      <button type="button" class="secondary" onclick={report}>{t('rooms_report')}</button>
      <button type="button" class="secondary" onclick={leave}>{t('rooms_leave')}</button>
    </div>
  {/if}
</section>

<style>
  .together {
    margin: var(--space-3) 0;
    padding: var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
    background: var(--color-surface);
  }

  .voice .listen {
    font-weight: 700;
  }
  .voice .talk {
    width: 100%;
    min-height: calc(var(--tap) * 1.5);
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }

  .voice .talk[aria-pressed='true'] {
    outline: 3px solid var(--color-accent);
    outline-offset: 2px;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }

  h3 {
    margin: var(--space-3) 0 var(--space-2);
    font-size: var(--text-base);
  }

  .list,
  .people {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .list li,
  .people li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    min-height: var(--tap);
    border-bottom: 1px solid var(--color-border);
  }

  /* Each member's colour, from the brand palette (docs/brand.md §2.1). */
  .people li {
    border-left: 6px solid var(--member);
    padding-left: var(--space-2);
  }

  .c0 {
    --member: var(--color-accent);
  }

  .c1 {
    --member: var(--color-gold);
  }

  .c2 {
    --member: var(--color-banner-schools);
  }

  .c3 {
    --member: var(--color-soft-2);
  }

  .c4 {
    --member: var(--color-muted);
  }

  .badge {
    padding: 0 var(--space-2);
    border-radius: 999px;
    background: var(--color-accent);
    color: var(--color-on-accent);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  button {
    min-height: var(--tap);
    padding: 0 var(--space-4);
    border: 0;
    border-radius: var(--radius);
    background: var(--color-accent);
    color: var(--color-on-accent);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  button:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .secondary,
  .small {
    border: 2px solid var(--color-accent);
    background: transparent;
    color: var(--color-text);
  }

  .link {
    min-height: var(--tap);
    padding: 0;
    background: none;
    color: var(--color-link);
    text-decoration: underline;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-3);
  }

  .pictures {
    display: grid;
    grid-template-columns: repeat(6, minmax(var(--tap), 1fr));
    gap: var(--space-1);
  }

  .picture {
    display: grid;
    place-items: center;
    padding: 0;
    border: 2px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-accent);
  }

  .picture :global(svg) {
    width: 1.5rem;
    height: 1.5rem;
  }

  .ask {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin-top: var(--space-3);
    padding: var(--space-2);
    border: 2px solid var(--color-accent);
    border-radius: var(--radius);
  }

  .ask p {
    flex-basis: 100%;
    margin: 0;
    font-weight: 600;
  }

  .news {
    min-height: 1.5em;
    margin: var(--space-2) 0;
  }

  details {
    margin-top: var(--space-2);
  }

  summary {
    min-height: var(--tap);
    display: flex;
    align-items: center;
    cursor: pointer;
    color: var(--color-link);
    font-weight: 600;
  }
</style>
