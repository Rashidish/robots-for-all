<script lang="ts">
  // Event builder EV-34, EV-35, EV-37 (migration 0281): the check-in desk scans event passes. The
  // event's passes are downloaded while there is signal and kept on the phone, so codes are
  // checked without signal; scans wait in a queue on the phone and are sent when the connection
  // returns, and the database checks every code again. A team pass opens its members to tick
  // present. The desk can also show the self check-in code, which changes every 30 seconds.
  // The judging-hall rule (EV-92, migration 0441): the desk names the hall it stands at; while
  // that hall is learners and judges only, other passes are refused (here, and again by the
  // database when the scans arrive).
  import { onDestroy, onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { keep, kept } from '../competitions/eventday';
  import {
    arrivedToday,
    checkCode,
    type DeskScan,
    deskCode,
    type EventPass
  } from '../competitions/passes';
  import { canScan, qrImage, startScanning } from '../competitions/qr';
  import { closedNow, type HallClosure, timeSpan } from '../competitions/table-plan';
  import { closedOut } from '../../../../packages/events/src/blocks';

  interface DeskPass extends EventPass {
    members?: { id: string; nickname: string }[] | null;
    guest_size?: number;
  }
  interface Props {
    id: string;
    labels: Record<string, string>;
    changed: () => void;
  }
  let { id, labels, changed }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();
  const KEYS = 'rfa-pass-keys';
  const QUEUE = 'rfa-pass-queue';
  const SENT = 'rfa-pass-sent';
  const HALLS = 'rfa-pass-halls';
  const store = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Johannesburg' });

  let passes = $state<DeskPass[]>([]);
  // The judging times (null: the hall rule is off) and the halls this desk can stand at.
  let closures = $state<HallClosure[] | null>(null);
  let halls = $state<{ id: string; name: string }[]>([]);
  let hall = $state('');
  let keysAt = $state<number | null>(null);
  let queue = $state<DeskScan[]>([]);
  let sent = $state<string[]>([]);
  let direction = $state<'in' | 'out'>('in');
  let scanning = $state(false);
  let video = $state<HTMLVideoElement | null>(null);
  let stop: (() => void) | null = null;
  let result = $state<{ tone: 'ok' | 'warn' | 'bad'; text: string } | null>(null);
  let team = $state<{ pass: DeskPass; scan: DeskScan; ticked: string[]; count: number } | null>(
    null
  );
  let problems = $state<string[]>([]);
  let showDesk = $state(false);
  let deskKey = $state('');
  let deskQr = $state('');
  let error = $state('');
  let timer: ReturnType<typeof setInterval> | null = null;

  const nameOf = (p: DeskPass) =>
    p.kind === 'team'
      ? (p.team_name ?? '')
      : p.kind === 'ticket'
        ? `${t('comp_pass_ticket')}: ${p.ticket ?? ''}`
        : (p.roles ?? []).map((r) => t(`comp_pass_role_${r}`)).join(', ');

  async function loadKeys() {
    try {
      const fresh = await client.rpc<DeskPass[]>('event_pass_keys', { p_id: id });
      passes = fresh ?? [];
      keysAt = Date.now();
      keep(store(), KEYS, id, { day: today(), passes: passes });
      const [c, plan] = await Promise.all([
        client.rpc<HallClosure[] | null>('hall_closures', { p_comp: id }).catch(() => null),
        client
          .rpc<{ halls: { id: string; name: string }[] } | null>('table_plan', { p_comp: id })
          .catch(() => null)
      ]);
      closures = c;
      halls = (plan?.halls ?? []).map((h) => ({ id: h.id, name: h.name }));
      keep(store(), HALLS, id, { closures, halls });
    } catch (err) {
      const h = kept<{ closures: HallClosure[] | null; halls: { id: string; name: string }[] }>(
        store(),
        HALLS,
        id
      );
      closures = h?.value.closures ?? null;
      halls = h?.value.halls ?? [];
      const old = kept<{ day: string; passes: DeskPass[] }>(store(), KEYS, id);
      if (old) {
        passes = old.value.passes;
        keysAt = old.at;
      } else
        error =
          err instanceof AccountError && err.message ? err.message : t('comp_pass_keys_needed');
    }
  }

  function save() {
    keep(store(), QUEUE, id, $state.snapshot(queue));
    keep(store(), SENT, id, { day: today(), sent: $state.snapshot(sent) });
  }

  /** A scan as the database takes it: the hall goes with the batch, not each scan. */
  const withoutHall = (x: DeskScan): DeskScan => {
    const out = { ...x };
    delete out.hall;
    return out;
  };

  let sending = false;
  async function send() {
    if (sending || queue.length === 0) return;
    sending = true;
    // One hall at a time: the scans taken at the same hall, in order.
    const at = queue[0]?.hall ?? null;
    const run = queue.findIndex((x) => (x.hall ?? null) !== at);
    const batch = queue.slice(0, Math.min(200, run === -1 ? queue.length : run));
    try {
      const results = await client.rpc<
        { ok: boolean; pass?: string; flagged?: boolean; reason?: string }[]
      >(
        closures !== null ? 'hall_scans' : 'record_pass_scans',
        closures !== null
          ? { p_id: id, p_hall: at, p_scans: batch.map(withoutHall) }
          : { p_id: id, p_scans: batch.map(withoutHall) }
      );
      queue = queue.slice(batch.length);
      const name = (pass?: string) => nameOf(passes.find((p) => p.pass === pass) ?? passes[0]);
      problems = [
        ...problems,
        ...(results ?? []).flatMap((r, i) =>
          !r.ok
            ? [
                `${r.pass ? name(r.pass) : (batch[i]?.at.slice(11, 16) ?? '')}: ${t(`comp_pass_refused_${r.reason ?? 'code'}`)}`
              ]
            : r.flagged
              ? [`${name(r.pass)}: ${t('comp_pass_flagged')}`]
              : []
        )
      ].slice(-10);
      save();
      changed();
    } catch {
      // No connection: the scans wait on this phone.
    } finally {
      sending = false;
    }
  }

  function record(scan: DeskScan, pass: DeskPass) {
    queue = [...queue, scan];
    if (scan.direction === 'in') sent = [...sent, pass.pass];
    save();
    void send();
  }

  async function found(text: string) {
    const ms = Date.now();
    const r = await checkCode(text, passes, ms);
    if (!r.ok) {
      result = { tone: 'bad', text: t(`comp_pass_bad_${r.reason}`) };
      return;
    }
    const pass = r.pass as DeskPass;
    if (direction === 'in' && arrivedToday(pass, queue, sent)) {
      result = { tone: 'warn', text: `${nameOf(pass)}: ${t('comp_pass_used_today')}` };
      return;
    }
    const shut = direction === 'in' && closures ? closedNow(closures, hall || null, ms) : null;
    if (shut && closedOut(pass.kind, pass.roles)) {
      result = {
        tone: 'bad',
        text: `${nameOf(pass)}: ${t('comp_hr_desk_refused')} ${timeSpan(shut.starts_at, shut.ends_at)}`
      };
      return;
    }
    const scan: DeskScan = {
      code: text,
      at: new Date(ms).toISOString(),
      direction,
      ...(closures !== null ? { hall: hall || null } : {})
    };
    if (pass.kind === 'team' && direction === 'in') {
      team = {
        pass,
        scan,
        ticked: (pass.members ?? []).map((x) => x.id),
        count: pass.guest_size ?? 0
      };
      result = null;
      return;
    }
    record(scan, pass);
    result = {
      tone: 'ok',
      text: `${nameOf(pass)}: ${t(direction === 'in' ? 'comp_pass_welcome' : 'comp_pass_bye')}`
    };
  }

  function confirmTeam() {
    if (!team) return;
    const scan: DeskScan = team.pass.members?.length
      ? { ...team.scan, present: team.ticked }
      : { ...team.scan, present_count: team.count };
    record(scan, team.pass);
    const shut = closures ? closedNow(closures, hall || null, Date.now()) : null;
    result = {
      tone: shut ? 'warn' : 'ok',
      text: `${nameOf(team.pass)}: ${t('comp_pass_welcome')}${shut ? ` ${t('comp_hr_adults_wait')}` : ''}`
    };
    team = null;
  }

  async function startScan() {
    error = '';
    scanning = true;
    await Promise.resolve();
    if (!video) return;
    try {
      stop = await startScanning(video, found);
    } catch {
      scanning = false;
      error = t('comp_event_scan_failed');
    }
  }
  function stopScan() {
    stop?.();
    stop = null;
    scanning = false;
  }

  async function drawDesk() {
    if (!deskKey) return;
    deskQr = await qrImage(await deskCode(id, deskKey, Date.now()), 8);
  }
  async function openDesk() {
    error = '';
    try {
      deskKey = await client.rpc<string>('event_desk_key', { p_id: id });
      showDesk = true;
      await drawDesk();
    } catch {
      error = t('comp_event_need_connection');
    }
  }

  onMount(() => {
    const q = kept<DeskScan[]>(store(), QUEUE, id);
    if (q) queue = q.value;
    const s = kept<{ day: string; sent: string[] }>(store(), SENT, id);
    if (s && s.value.day === today()) sent = s.value.sent;
    void loadKeys().then(send);
    window.addEventListener('online', send);
    timer = setInterval(() => {
      void send();
      if (showDesk) void drawDesk();
    }, 5_000);
  });
  onDestroy(() => {
    stop?.();
    if (typeof window !== 'undefined') window.removeEventListener('online', send);
    if (timer) clearInterval(timer);
  });
</script>

<section class="desk" aria-labelledby="pass-desk-title" data-testid="pass-desk">
  <h3 id="pass-desk-title">{t('comp_pass_desk_title')}</h3>
  <p class="muted">{t('comp_pass_desk_about')}</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if keysAt}
    <p class="muted" data-testid="pass-keys">
      {t('comp_pass_keys_count')}
      {passes.length} · {t('comp_pass_keys_at')}
      {new Date(keysAt).toLocaleTimeString()}
      <button type="button" onclick={loadKeys}>{t('comp_pass_keys_refresh')}</button>
    </p>
  {/if}
  {#if closures !== null}
    <label data-testid="pass-hall">
      {t('comp_hr_desk_hall')}
      <select bind:value={hall}>
        <option value="">{t('comp_hr_desk_door')}</option>
        {#each halls as h (h.id)}<option value={h.id}>{h.name}</option>{/each}
      </select>
    </label>
    {#if closedNow(closures, hall || null, Date.now())}
      <p class="result warn" data-testid="pass-hall-shut">{t('comp_hr_desk_shut')}</p>
    {/if}
  {/if}
  <div class="row" role="group" aria-label={t('comp_pass_direction')}>
    <button type="button" aria-pressed={direction === 'in'} onclick={() => (direction = 'in')}>
      {t('comp_pass_in')}
    </button>
    <button type="button" aria-pressed={direction === 'out'} onclick={() => (direction = 'out')}>
      {t('comp_pass_out')}
    </button>
  </div>
  {#if canScan()}
    {#if scanning}
      <video bind:this={video} playsinline muted width="320" height="240"></video>
      <button type="button" onclick={stopScan}>{t('comp_pass_scan_stop')}</button>
    {:else}
      <button type="button" disabled={passes.length === 0} onclick={startScan}>
        {t('comp_pass_scan')}
      </button>
    {/if}
  {:else}
    <p class="muted">{t('comp_pass_no_camera')}</p>
  {/if}
  {#if result}
    <p class="result {result.tone}" role="status" data-testid="pass-result">{result.text}</p>
  {/if}
  {#if team}
    <fieldset data-testid="pass-team">
      <legend>{team.pass.team_name}: {t('comp_pass_who_came')}</legend>
      {#if team.pass.members?.length}
        {#each team.pass.members as x (x.id)}
          <label class="check">
            <input
              type="checkbox"
              checked={team.ticked.includes(x.id)}
              onchange={(e) => {
                if (!team) return;
                const on = e.currentTarget.checked;
                team.ticked = on ? [...team.ticked, x.id] : team.ticked.filter((y) => y !== x.id);
              }}
            />
            {x.nickname}
          </label>
        {/each}
      {:else}
        <label>
          {t('comp_pass_how_many')}
          <input type="number" min="0" max="8" bind:value={team.count} />
        </label>
      {/if}
      <button type="button" onclick={confirmTeam}>{t('comp_pass_check_in_team')}</button>
      <button type="button" onclick={() => (team = null)}>{t('comp_appeal_cancel')}</button>
    </fieldset>
  {/if}
  <p class="muted" data-testid="pass-queue">
    {queue.length ? `${queue.length} ${t('comp_pass_waiting')}` : t('comp_pass_all_sent')}
  </p>
  {#if problems.length}
    <ul class="problems" data-testid="pass-problems">
      {#each problems as x, i (i)}<li>{x}</li>{/each}
    </ul>
  {/if}
  {#if showDesk}
    <div class="desk-code" data-testid="desk-code">
      <p>{t('comp_pass_self_about')}</p>
      {#if deskQr}<img src={deskQr} alt={t('comp_pass_self_qr')} width="264" height="264" />{/if}
      <p class="muted">{t('comp_pass_self_changes')}</p>
      <button type="button" onclick={() => (showDesk = false)}>{t('comp_pass_self_close')}</button>
    </div>
  {:else}
    <button type="button" onclick={openDesk}>{t('comp_pass_self_open')}</button>
  {/if}
</section>

<style>
  .desk {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-3);
    margin-block: var(--space-3);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-block: var(--space-2);
  }
  .row button[aria-pressed='true'] {
    font-weight: 700;
    outline: 2px solid var(--color-accent);
  }
  button,
  input,
  select {
    min-height: 44px;
    min-width: 44px;
    font: inherit;
  }
  video {
    display: block;
    max-width: 100%;
    height: auto;
  }
  .result {
    font-weight: 700;
    padding: var(--space-2);
    border-left: 4px solid var(--color-border);
  }
  .result.ok {
    border-left-color: var(--color-accent);
  }
  .result.warn {
    border-left-color: var(--color-gold);
  }
  .result.bad {
    border-left-color: var(--color-error);
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  label {
    display: grid;
    gap: 0.25rem;
  }
  .desk-code {
    text-align: center;
  }
  .desk-code img {
    max-width: 100%;
    height: auto;
    image-rendering: pixelated;
  }
</style>
