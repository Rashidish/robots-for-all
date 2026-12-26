<script lang="ts">
  // Competitions CPT-4b (spec CP-14 to CP-16, CP-19): event day for a real-robot event's
  // organisers and judges, on a phone. Check teams in (scan their card or pick from the list),
  // mark late or absent, add walk-ins, inspect each robot with the checklist, and (organisers)
  // build, change and print the run schedule. The last state seen stays on the phone for a venue
  // without internet; changes need a connection (one phone's hotspot is enough).
  // EV-BS3: the organiser names the hall and the day for the big screen on the Schedule tab.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import RoleGate from './RoleGate.svelte';
  import EventPlan from './EventPlan.svelte';
  import EventResults from './EventResults.svelte';
  import EventBrand from './EventBrand.svelte';
  import PassDesk from './PassDesk.svelte';
  import EventAttendance from './EventAttendance.svelte';
  import ShareEvent from './ShareEvent.svelte';
  import { type Branding, loadBranding, shows } from '../competitions/branding';
  import { READY_ANNOUNCEMENTS, type VoiceAnnouncement } from '../competitions/callouts';
  import TemplateChecklist from './TemplateChecklist.svelte';
  import {
    counts,
    type Display,
    EVENT_STORE,
    type EventDay,
    type EventTeam,
    keep,
    kept,
    type Slot,
    teamFrom,
    teamFromQr,
    teamQr,
    venueTime
  } from '../competitions/eventday';
  import { featureOn } from '../site';
  // Modules MOD-g4ar: the big screen link goes when its sub-switch is off.
  const screenOn = featureOn('big_screen') || __RFA_SHOW_DRAFTS__;

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();
  const store = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  let id = $state('');
  let day = $state<EventDay | null>(null);
  let savedAt = $state<number | null>(null);
  let tab = $state<'checkin' | 'inspect' | 'schedule' | 'results'>('checkin');
  let busy = $state(false);
  let error = $state('');
  let message = $state('');
  let walkIn = $state('');
  let inspecting = $state<string>('');
  let checks = $state<Record<string, boolean>>({});
  // The template's checklist (EV-14): yes/no or measured answers.
  let answers = $state<Record<string, boolean | number | null>>({});
  let reason = $state('');
  let scanning = $state(false);
  let video = $state<HTMLVideoElement | null>(null);
  let cards = $state<{ name: string; qr: string; line: string }[] | null>(null);
  let start = $state('');
  let runs = $state(2);
  let breakEvery = $state(10);
  let breakSlots = $state(1);
  // Event day settings (organisers).
  let walkIns = $state(false);
  let tables = $state(1);
  let cycleMinutes = $state(5);
  let venue = $state('');
  let dayName = $state('');
  // EV-ME-a: how many teams before theirs count as on deck in learners' My event (EV-83).
  let onDeck = $state(3);
  // EV-VA-a (EV-94, migration 0459): the big screen's voice call-outs, while the module is on.
  let callouts = $state<{ on: boolean; muted: boolean; onDeck: boolean; next: boolean } | null>(
    null
  );
  // EV-VA-b1 (EV-95, migration 0464): programme announcements read aloud on the big screen.
  let announcements = $state<VoiceAnnouncement[]>([]);
  let annBody = $state('');
  let annAt = $state('');
  let annPick = $state('');
  // EV-ME-c1: the day-before notice to the team's adults (minutes before the team's first run).
  let arriveMins = $state(30);
  let inspectMins = $state<number | null>(null);

  const n = $derived(counts(day?.teams ?? []));
  // Results (qualifying and knockout, EV-21, EV-22) for templates that rank teams.
  const tabs = $derived(
    day?.rules?.qualifying
      ? (['checkin', 'inspect', 'schedule', 'results'] as const)
      : (['checkin', 'inspect', 'schedule'] as const)
  );
  const teamName = (teamId: string | null) => day?.teams.find((x) => x.id === teamId)?.name ?? '';
  const from = { walkIn: t('comp_event_walk_in'), guest: t('comp_event_guest') };
  const scanner = typeof window !== 'undefined' && 'BarcodeDetector' in window;

  let branding = $state<Branding | null>(null);
  async function load() {
    try {
      const fresh = await client.rpc<EventDay>('competition_event_day', { p_id: id });
      day = fresh;
      savedAt = null;
      keep(store(), EVENT_STORE, id, fresh);
      walkIns = fresh.walk_ins;
      tables = fresh.tables;
      cycleMinutes = Math.round(fresh.cycle_seconds / 60);
      if (fresh.organiser)
        void client
          .rpc<Display | null>('competition_display', { p_id: id })
          .then((d) => {
            venue = d?.venue ?? '';
            dayName = d?.day_name ?? '';
          })
          .catch(() => {
            // Not shown yet (event day off): the fields stay as typed.
          });
      if (fresh.organiser)
        void client
          .rpc<{
            on: boolean;
            muted: boolean;
            moments: string[];
            announcements?: VoiceAnnouncement[];
          } | null>('event_voice', {
            p_comp: id
          })
          .then((v) => {
            announcements = v?.on ? (v.announcements ?? []) : [];
            callouts = v?.on
              ? {
                  on: true,
                  muted: v.muted,
                  onDeck: v.moments.includes('on_deck'),
                  next: v.moments.includes('next')
                }
              : null;
          })
          .catch(() => undefined);
      if (fresh.organiser)
        void client
          .rpc<number | null>('event_on_deck_teams', { p_comp: id })
          .then((n) => (onDeck = n ?? 3))
          .catch(() => undefined);
      if (fresh.organiser)
        void client
          .rpc<{ arrive: number; inspect: number | null } | null>('event_day_before_times', {
            p_comp: id
          })
          .then((x) => {
            arriveMins = x?.arrive ?? 30;
            inspectMins = x?.inspect ?? null;
          })
          .catch(() => undefined);
    } catch (err) {
      const old = kept<EventDay>(store(), EVENT_STORE, id);
      if (err instanceof AccountError && err.status !== 0 && !old) {
        error = err.message || t('comp_error');
        return;
      }
      if (old) {
        day = old.value;
        savedAt = old.at;
      } else error = t('comp_event_offline');
    }
  }
  async function run(work: () => Promise<unknown>, done = '') {
    busy = true;
    error = '';
    message = '';
    try {
      await work();
      await load();
      message = done;
    } catch (err) {
      error =
        err instanceof AccountError && err.message ? err.message : t('comp_event_need_connection');
    } finally {
      busy = false;
    }
  }
  const checkIn = (team: EventTeam, status: 'here' | 'late' | 'absent' | null) =>
    run(
      () => client.rpc('check_in_team', { p_team: team.id, p_status: status }),
      status ? `${team.name}: ${t(`comp_event_${status}`)}` : ''
    );
  const startInspection = (team: EventTeam) => {
    inspecting = team.id;
    checks = Object.fromEntries((day?.items ?? []).map((i) => [i, team.checks?.[i] === true]));
    // An unticked box is a "no"; a measurement starts empty until it is measured.
    answers = Object.fromEntries(
      (day?.rules?.inspection?.items ?? []).map((i) => [
        i.id,
        team.checks?.[i.id] ?? (i.kind === 'yes_no' ? false : null)
      ])
    );
    reason = team.reason ?? '';
  };
  const inspect = (result: 'passed' | 'fix' | 'failed') =>
    run(
      async () => {
        await client.rpc('inspect_robot', {
          p_team: inspecting,
          p_result: result,
          p_checks: day?.rules?.inspection
            ? Object.fromEntries(Object.entries(answers).filter(([, v]) => v !== null))
            : checks,
          p_reason: reason
        });
        inspecting = '';
      },
      t(`comp_event_inspection_${result}`)
    );

  async function scan() {
    if (!scanner || !navigator.mediaDevices) return;
    scanning = true;
    error = '';
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      await Promise.resolve();
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      const Detector = (
        window as unknown as {
          BarcodeDetector: new (o: { formats: string[] }) => {
            detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
          };
        }
      ).BarcodeDetector;
      const detector = new Detector({ formats: ['qr_code'] });
      const until = Date.now() + 30_000;
      while (scanning && Date.now() < until) {
        const [code] = await detector.detect(video);
        const found = code ? teamFromQr(code.rawValue) : null;
        const team = found ? day?.teams.find((x) => x.id === found) : undefined;
        if (team) {
          scanning = false;
          await checkIn(team, 'here');
          break;
        }
        await new Promise((r) => setTimeout(r, 300));
      }
    } catch {
      error = t('comp_event_scan_failed');
    } finally {
      stream?.getTracks().forEach((x) => x.stop());
      scanning = false;
    }
  }

  async function printCards() {
    if (!day) return;
    const { default: qrcode } = await import('qrcode-generator');
    cards = day.teams.map((x) => {
      const code = qrcode(0, 'M');
      code.addData(teamQr(x.id));
      code.make();
      return {
        name: x.name,
        qr: code.createDataURL(4, 4),
        line: [teamFrom(x, from), x.members.join(', ')].filter(Boolean).join(': ')
      };
    });
    await Promise.resolve();
    window.print();
  }

  const bySlot = (schedule: Slot[], arena: number) => schedule.filter((s) => s.arena === arena);
  const swap = (a: Slot, b: Slot | undefined) =>
    b &&
    run(() =>
      client.rpc('swap_schedule_slots', {
        p_id: id,
        p_arena: a.arena,
        p_slot: a.slot,
        p_to_arena: b.arena,
        p_to_slot: b.slot
      })
    );

  onMount(() => {
    id = new URLSearchParams(location.search).get('c') ?? '';
    // The next whole hour, in the phone's own time, for the schedule's first run.
    const hour = Math.ceil(Date.now() / 3_600_000) * 3_600_000;
    const offset = new Date(hour).getTimezoneOffset() * 60_000;
    start = new Date(hour - offset).toISOString().slice(0, 16);
    if (id) {
      void load();
      void loadBranding(
        () => client.rpc<Branding | null>('competition_branding_of', { p_id: id }),
        store(),
        id
      ).then((b) => (branding = b));
    } else error = t('comp_event_which');
  });
</script>

{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if message}<p role="status">{message}</p>{/if}
{#if day}
  <div class="screen-only">
    {#if shows(branding, 'event_page')}<EventBrand {branding} {labels} />{/if}
    <h2>{day.name}</h2>
    {#if savedAt}
      <p class="muted">{t('comp_event_saved_at')} {new Date(savedAt).toLocaleTimeString()}</p>
    {/if}
    <p>
      {t('comp_event_here')}: {n.here} · {t('comp_event_late')}: {n.late} · {t(
        'comp_event_absent'
      )}:
      {n.absent} · {t('comp_event_not_yet')}: {n.waiting} · {t('comp_event_passed')}: {n.passed}
    </p>
    <p>
      {#if screenOn}<a href={`../screen/?c=${day.id}`}>{t('comp_screen_link')}</a> ·{/if}
      <a href={`../judge/?c=${day.id}`}>{t('comp_judge_open')}</a> ·
      <a href="../passes/">{t('comp_pass_link')}</a>
      {#if day.organiser}
        · <a href={`../exports/?c=${day.id}`}>{t('comp_exports_link')}</a>
      {/if}
    </p>
    <ShareEvent id={day.id} name={day.name} {labels} />
    <div class="tabs" role="group" aria-label={t('comp_event_title')}>
      {#each tabs as x (x)}
        <button type="button" aria-pressed={tab === x} onclick={() => (tab = x)}>
          {t(`comp_event_tab_${x}`)}
        </button>
      {/each}
    </div>

    {#if tab === 'checkin'}
      <RoleGate {id} roles={['scorekeeper']} {labels}>
        <PassDesk {id} {labels} changed={() => void load()} />
        {#if day.organiser}<EventAttendance {id} {labels} />{/if}
        {#if scanner}
          <button type="button" disabled={busy || scanning} onclick={scan}>
            {t('comp_event_scan')}
          </button>
          {#if scanning}
            <video bind:this={video} playsinline muted width="320" height="240"></video>
            <button type="button" onclick={() => (scanning = false)}>
              {t('comp_appeal_cancel')}
            </button>
          {/if}
        {/if}
        <ul role="list" class="teams">
          {#each day.teams as x (x.id)}
            <li>
              <strong>{x.name}</strong>
              <span class="muted">
                {teamFrom(x, from)}{x.members.length ? `: ${x.members.join(', ')}` : ''}
              </span>
              <span>
                {x.checked_in ? t(`comp_event_${x.checked_in}`) : t('comp_event_not_yet')}
              </span>
              <span class="actions">
                {#each ['here', 'late', 'absent'] as const as s (s)}
                  <button
                    type="button"
                    disabled={busy || x.checked_in === s}
                    onclick={() => checkIn(x, s)}
                  >
                    {t(`comp_event_mark_${s}`)}
                  </button>
                {/each}
              </span>
            </li>
          {/each}
        </ul>
        {#if day.walk_ins}
          <form
            onsubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await client.rpc('add_walk_in_team', { p_id: id, p_name: walkIn });
                walkIn = '';
              }, t('comp_event_walk_in_added'));
            }}
          >
            <label>
              {t('comp_event_walk_in_name')}
              <input bind:value={walkIn} minlength="2" maxlength="30" required />
            </label>
            <button type="submit" disabled={busy}>{t('comp_event_walk_in_add')}</button>
          </form>
        {/if}
        <button type="button" onclick={printCards}>{t('comp_event_print_cards')}</button>
      </RoleGate>
    {:else if tab === 'inspect'}
      <RoleGate {id} roles={['inspector']} {labels}>
        <p class="muted">{t('comp_event_inspect_about')}</p>
        <ul role="list" class="teams">
          {#each day.teams.filter((x) => x.checked_in !== 'absent') as x (x.id)}
            <li>
              <strong>{x.name}</strong>
              <span>
                {x.inspection
                  ? t(`comp_event_inspection_${x.inspection}`)
                  : t('comp_event_not_inspected')}
                {#if x.reason}: {x.reason}{/if}
              </span>
              <button type="button" disabled={busy} onclick={() => startInspection(x)}>
                {t('comp_event_inspect')}
              </button>
              {#if inspecting === x.id && day.rules?.inspection}
                <TemplateChecklist
                  team={x.name}
                  items={day.rules.inspection.items}
                  attempts={day.rules.inspection.attempts}
                  done={x.attempt ?? 0}
                  bind:answers
                  bind:reason
                  {busy}
                  {labels}
                  onresult={(r) => void inspect(r)}
                />
              {:else if inspecting === x.id}
                <fieldset>
                  <legend>{t('comp_event_checklist')}: {x.name}</legend>
                  {#each day.items as item (item)}
                    <label class="check">
                      <input type="checkbox" bind:checked={checks[item]} />
                      {t(`comp_event_check_${item}`)}
                    </label>
                  {/each}
                  <label>
                    {t('comp_event_reason')}
                    <input bind:value={reason} maxlength="300" />
                  </label>
                  <span class="actions">
                    <button
                      type="button"
                      disabled={busy || !day.items.every((i) => checks[i])}
                      onclick={() => inspect('passed')}
                    >
                      {t('comp_event_pass')}
                    </button>
                    <button type="button" disabled={busy} onclick={() => inspect('fix')}>
                      {t('comp_event_fix')}
                    </button>
                    <button type="button" disabled={busy} onclick={() => inspect('failed')}>
                      {t('comp_event_fail')}
                    </button>
                  </span>
                </fieldset>
              {/if}
            </li>
          {/each}
        </ul>
      </RoleGate>
    {:else if tab === 'schedule'}
      {#if day.organiser}
        <form
          onsubmit={(e) => {
            e.preventDefault();
            void run(
              () =>
                client.rpc('set_event_day', {
                  p_id: id,
                  p_on: true,
                  p_walk_ins: walkIns,
                  p_tables: tables,
                  p_cycle_seconds: cycleMinutes * 60
                }),
              t('comp_event_settings_saved')
            );
          }}
        >
          <label>
            {t('comp_event_tables')}
            <input type="number" min="1" max="20" bind:value={tables} />
          </label>
          <label>
            {t('comp_event_cycle')}
            <input type="number" min="1" max="60" bind:value={cycleMinutes} />
          </label>
          <label class="check">
            <input type="checkbox" bind:checked={walkIns} />
            {t('comp_event_allow_walk_ins')}
          </label>
          <button type="submit" disabled={busy}>{t('comp_event_save_settings')}</button>
        </form>
        <form
          data-testid="screen-details"
          onsubmit={(e) => {
            e.preventDefault();
            void run(
              () =>
                client.rpc('set_screen_details', {
                  p_id: id,
                  p_venue: venue,
                  p_day_name: dayName
                }),
              t('comp_screen_details_saved')
            );
          }}
        >
          <h3>{t('comp_screen_details_title')}</h3>
          <label>
            {t('comp_screen_venue')}
            <input type="text" maxlength="60" bind:value={venue} />
          </label>
          <label>
            {t('comp_screen_day_name')}
            <input type="text" maxlength="60" bind:value={dayName} />
          </label>
          <button type="submit" disabled={busy}>{t('comp_screen_details_save')}</button>
        </form>
        <form
          data-testid="on-deck"
          onsubmit={(e) => {
            e.preventDefault();
            void run(
              () => client.rpc('set_on_deck_teams', { p_comp: id, p_teams: onDeck }),
              t('comp_on_deck_saved')
            );
          }}
        >
          <h3>{t('comp_on_deck_title')}</h3>
          <p>{t('comp_on_deck_about')}</p>
          <label>
            {t('comp_on_deck_label')}
            <input type="number" min="1" max="10" step="1" bind:value={onDeck} />
          </label>
          <button type="submit" disabled={busy}>{t('comp_on_deck_save')}</button>
        </form>
        {#if callouts}
          <form
            data-testid="voice-callouts"
            aria-labelledby="va-title"
            onsubmit={(e) => {
              e.preventDefault();
              const c = callouts;
              if (!c) return;
              void run(
                () =>
                  client.rpc('set_event_voice', {
                    p_comp: id,
                    p_muted: c.muted,
                    p_moments: [...(c.onDeck ? ['on_deck'] : []), ...(c.next ? ['next'] : [])]
                  }),
                t('comp_va_saved')
              );
            }}
          >
            <h3 id="va-title">{t('comp_va_title')}</h3>
            <p>{t('comp_va_about')}</p>
            <label class="check">
              <input type="checkbox" bind:checked={callouts.muted} />
              {t('comp_va_muted')}
            </label>
            <label class="check">
              <input type="checkbox" bind:checked={callouts.next} disabled={callouts.muted} />
              {t('comp_va_next')}
            </label>
            <label class="check">
              <input type="checkbox" bind:checked={callouts.onDeck} disabled={callouts.muted} />
              {t('comp_va_on_deck')}
            </label>
            <button type="submit" disabled={busy}>{t('comp_va_save')}</button>
          </form>
          <section data-testid="voice-announcements" aria-labelledby="vann-title">
            <h3 id="vann-title">{t('comp_vann_title')}</h3>
            <p>{t('comp_vann_about')}</p>
            {#if announcements.length}
              <ul class="vann">
                {#each announcements as a (a.id)}
                  <li>
                    <span>{a.body}</span>
                    <small>
                      {a.at
                        ? t('comp_vann_at').replace('{time}', new Date(a.at).toLocaleString())
                        : t('comp_vann_tap_only')}
                    </small>
                    <button
                      type="button"
                      disabled={busy || callouts.muted}
                      onclick={() =>
                        void run(
                          () =>
                            client.rpc('play_event_voice_announcement', {
                              p_comp: id,
                              p_id: a.id
                            }),
                          t('comp_vann_played')
                        )}
                    >
                      {t('comp_vann_play')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onclick={() =>
                        void run(
                          () =>
                            client.rpc('delete_event_voice_announcement', {
                              p_comp: id,
                              p_id: a.id
                            }),
                          t('comp_vann_removed')
                        )}
                    >
                      {t('comp_vann_remove')}
                    </button>
                  </li>
                {/each}
              </ul>
            {:else}
              <p>{t('comp_vann_none')}</p>
            {/if}
            <form
              data-testid="voice-announcement-new"
              onsubmit={(e) => {
                e.preventDefault();
                const body = annBody.trim();
                if (!body) return;
                const at = annAt ? new Date(annAt).toISOString() : null;
                void run(
                  () =>
                    client.rpc('save_event_voice_announcement', {
                      p_comp: id,
                      p_id: null,
                      p_body: body,
                      p_at: at
                    }),
                  t('comp_vann_saved')
                ).then(() => {
                  if (!error) {
                    annBody = '';
                    annAt = '';
                    annPick = '';
                  }
                });
              }}
            >
              <label>
                {t('comp_vann_pick')}
                <select
                  bind:value={annPick}
                  onchange={() => {
                    if (annPick) annBody = t(annPick);
                  }}
                >
                  <option value="">{t('comp_vann_pick_none')}</option>
                  {#each READY_ANNOUNCEMENTS as k (k)}
                    <option value={k}>{t(k)}</option>
                  {/each}
                </select>
              </label>
              <label>
                {t('comp_vann_words')}
                <input bind:value={annBody} maxlength="200" required />
              </label>
              <label>
                {t('comp_vann_when')}
                <input type="datetime-local" bind:value={annAt} />
              </label>
              <button type="submit" disabled={busy}>{t('comp_vann_add')}</button>
            </form>
          </section>
        {/if}
        <form
          data-testid="day-before"
          onsubmit={(e) => {
            e.preventDefault();
            const inspect =
              inspectMins === null || String(inspectMins) === '' ? null : Number(inspectMins);
            void run(
              () =>
                client.rpc('set_event_day_before_times', {
                  p_comp: id,
                  p_arrive: Number(arriveMins),
                  p_inspect: inspect
                }),
              t('comp_day_before_saved')
            );
          }}
        >
          <h3>{t('comp_day_before_title')}</h3>
          <p>{t('comp_day_before_about')}</p>
          <label>
            {t('comp_day_before_arrive')}
            <input type="number" min="0" max="240" step="5" required bind:value={arriveMins} />
          </label>
          <label>
            {t('comp_day_before_inspect')}
            <input type="number" min="0" max="240" step="5" bind:value={inspectMins} />
          </label>
          <button type="submit" disabled={busy}>{t('comp_day_before_save')}</button>
        </form>
        <form
          onsubmit={(e) => {
            e.preventDefault();
            void run(
              () =>
                client.rpc('build_competition_schedule', {
                  p_id: id,
                  p_start: new Date(start).toISOString(),
                  p_runs: runs,
                  p_break_every: breakEvery,
                  p_break_slots: breakSlots
                }),
              t('comp_event_schedule_built')
            );
          }}
        >
          <p class="muted">{t('comp_event_schedule_about')}</p>
          <label>
            {t('comp_event_start')}
            <input type="datetime-local" bind:value={start} required />
          </label>
          <label>
            {t('comp_event_runs')}
            <input type="number" min="1" max="10" bind:value={runs} />
          </label>
          <label>
            {t('comp_event_break_every')}
            <input type="number" min="0" max="100" bind:value={breakEvery} />
          </label>
          <label>
            {t('comp_event_break_slots')}
            <input type="number" min="0" max="12" bind:value={breakSlots} />
          </label>
          <button type="submit" disabled={busy}>{t('comp_event_build')}</button>
        </form>
      {/if}
      {#if day.organiser}
        <p><a href={`../badges/?c=${day.id}`}>{t('comp_badges_link')}</a></p>
      {/if}
      <EventPlan {day} {labels} />
      {#if day.schedule.length > 0}
        <button type="button" onclick={() => ((cards = null), window.print())}>
          {t('comp_event_print_schedule')}
        </button>
      {/if}
    {:else if tab === 'results'}
      <EventResults {id} {labels} />
    {/if}
  </div>

  {#if day.schedule.length > 0 && (tab === 'schedule' || !cards)}
    <div class="schedule" class:print-only={tab !== 'schedule'}>
      {#each [...new Set(day.schedule.map((s) => s.arena))] as arena (arena)}
        <h3>{t('comp_event_table')} {arena}</h3>
        <ol>
          {#each bySlot(day.schedule, arena) as s, i (s.slot)}
            <li>
              {venueTime(s.starts_at)} ·
              {s.kind === 'break'
                ? t('comp_event_break')
                : `${teamName(s.team)} (${t('comp_judge_run')} ${s.run})`}
              {#if day.organiser}
                <span class="actions screen-only">
                  <button
                    type="button"
                    aria-label={`${t('comp_event_earlier')}: ${venueTime(s.starts_at)}`}
                    disabled={busy || i === 0}
                    onclick={() => swap(s, bySlot(day?.schedule ?? [], arena)[i - 1])}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`${t('comp_event_later')}: ${venueTime(s.starts_at)}`}
                    disabled={busy || i === bySlot(day.schedule, arena).length - 1}
                    onclick={() => swap(s, bySlot(day?.schedule ?? [], arena)[i + 1])}
                  >
                    ↓
                  </button>
                </span>
              {/if}
            </li>
          {/each}
        </ol>
      {/each}
    </div>
  {/if}

  {#if cards}
    <div class="cards print-only">
      {#each cards as c (c.qr)}
        <div class="card-print">
          <img src={c.qr} alt={`${t('comp_event_card_qr')} ${c.name}`} width="132" height="132" />
          <p><strong>{c.name}</strong></p>
          <p>{c.line}</p>
        </div>
      {/each}
    </div>
  {/if}
{/if}

<style>
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-block: var(--space-2);
  }
  .tabs button[aria-pressed='true'] {
    font-weight: 700;
    outline: 2px solid var(--color-accent);
  }
  .teams {
    padding: 0;
    list-style: none;
  }
  .teams li {
    display: grid;
    gap: 0.25rem;
    padding-block: var(--space-2);
    border-bottom: 1px solid var(--color-border);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  label {
    display: grid;
    gap: 0.25rem;
    margin-block: var(--space-2);
  }
  .vann {
    padding: 0;
    list-style: none;
  }
  .vann li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
    padding-block: var(--space-2);
    border-bottom: 1px solid var(--color-border);
  }
  .vann span {
    flex: 1 1 100%;
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  input {
    font: inherit;
    min-height: 44px;
  }
  button {
    min-height: 44px;
    min-width: 44px;
  }
  video {
    max-width: 100%;
    height: auto;
  }
  .print-only {
    display: none;
  }
  .cards {
    grid-template-columns: repeat(2, 1fr);
    gap: 1cm;
  }
  .card-print {
    border: 1px dashed #000; /* real colour: printed cut line */
    padding: 0.5cm;
    text-align: center;
    break-inside: avoid;
  }
  @media print {
    .screen-only {
      display: none;
    }
    .print-only {
      display: block;
    }
    .cards.print-only {
      display: grid;
    }
  }
</style>
