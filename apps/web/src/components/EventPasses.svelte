<script lang="ts">
  // Event builder EV-33 to EV-35 (migration 0281): the signed-in adult's event passes. A pass's QR
  // code changes every 10 seconds and holds only the pass's random ID (never a name); it works
  // without signal once the passes are kept on the phone. A team pass (held by the team's teachers
  // or a guest team's coach) checks the whole team in, so learners never need their own phone.
  // Self check-in: scan the desk screen's code with this phone. The printed pass is the backup.
  // A Follow ticket's pass (EV-FO-b3c) has no code: it links to the event's Follow page instead.
  // The table plan (EV-91): a team pass shows its projects' IDs, tables and halls. The judging-hall
  // rule (EV-92): a pass that may not go into a hall while it is judged shows the hall closed
  // then; a team pass says the learners go in and the adults wait outside.
  // Read aloud (EV-96, EV-VA-c): each pass can be read in the page's language; its team name only
  // once the name has passed its check.
  import { onDestroy, onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { keep, kept } from '../competitions/eventday';
  import { type EventPass, PASS_STEP, passCode } from '../competitions/passes';
  import {
    type MyProjectTable,
    type PassHalls,
    tableName,
    timeSpan
  } from '../competitions/table-plan';
  import { canScan, qrImage, startScanning } from '../competitions/qr';
  import { passSpoken, readWords, type EventVoice } from '../competitions/read-aloud';
  import GuideSpeak from './GuideSpeak.svelte';
  import ShareEvent from './ShareEvent.svelte';
  import { featureOn } from '../site';
  // Modules MOD-g4ar: the big screen link goes when its sub-switch is off.
  const screenOn = featureOn('big_screen') || __RFA_SHOW_DRAFTS__;

  interface Props {
    labels: Record<string, string>;
    voice?: EventVoice | null;
  }
  let { labels, voice = null }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const words = readWords(t);
  const spoken = (p: EventPass) =>
    passSpoken(
      p,
      t,
      tablesOf(p).map((x) => ({
        code: x.code,
        place: x.table ? tableName(x.table) : t('comp_tp_no_table')
      })),
      hallsOf(p) ? t('comp_hr_pass_closed') : null
    );
  const client = browserClient();
  const KEPT = 'rfa-my-passes';
  const store = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  let passes = $state<EventPass[] | null>(null);
  let halls = $state<PassHalls[]>([]);
  let tables = $state<MyProjectTable[]>([]);
  const hallsOf = (p: EventPass) => halls.find((h) => h.pass === p.pass) ?? null;
  const tablesOf = (p: EventPass) =>
    p.kind === 'team' ? tables.filter((x) => x.team_id === p.team) : [];
  let savedAt = $state<number | null>(null);
  let shown = $state('');
  let qr = $state('');
  let printQr = $state('');
  let error = $state('');
  let message = $state('');
  let scanning = $state('');
  let video = $state<HTMLVideoElement | null>(null);
  let stop: (() => void) | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const current = $derived(passes?.find((p) => p.pass === shown) ?? null);
  const label = (p: EventPass) =>
    p.kind === 'team'
      ? `${t('comp_pass_team')}: ${p.team_name ?? ''}`
      : p.kind === 'ticket'
        ? `${t('comp_pass_ticket')}: ${p.ticket ?? ''}`
        : `${t('comp_pass_staff')}: ${(p.roles ?? []).map((r) => t(`comp_pass_role_${r}`)).join(', ')}`;

  async function load() {
    try {
      const fresh = await client.rpc<EventPass[]>('my_event_passes', {});
      passes = fresh ?? [];
      savedAt = null;
      keep(store(), KEPT, 'me', passes);
      // Older services have neither; the passes still work without them.
      const [h, x] = await Promise.all([
        client.rpc<PassHalls[]>('my_pass_halls', {}).catch(() => null),
        client.rpc<MyProjectTable[]>('my_project_tables', {}).catch(() => null)
      ]);
      halls = h ?? [];
      tables = x ?? [];
      keep(store(), `${KEPT}-halls`, 'me', { halls, tables });
    } catch (err) {
      const old = kept<EventPass[]>(store(), KEPT, 'me');
      const extra = kept<{ halls: PassHalls[]; tables: MyProjectTable[] }>(
        store(),
        `${KEPT}-halls`,
        'me'
      );
      halls = extra?.value.halls ?? [];
      tables = extra?.value.tables ?? [];
      if (old) {
        passes = old.value;
        savedAt = old.at;
      } else
        error =
          err instanceof AccountError && err.status === 401
            ? t('comp_pass_sign_in')
            : t('comp_event_offline');
    }
  }

  async function draw() {
    if (!current) return;
    qr = await qrImage(await passCode(current, Date.now()), 8);
  }
  async function show(p: EventPass) {
    shown = p.pass;
    await draw();
  }

  async function print(p: EventPass) {
    shown = p.pass;
    printQr = await qrImage(await passCode(p, 'print'), 6);
    await Promise.resolve();
    window.print();
  }

  async function selfCheckIn(p: EventPass) {
    error = '';
    message = '';
    scanning = p.pass;
    await Promise.resolve();
    if (!video) return;
    try {
      stop = await startScanning(video, async (text) => {
        if (!text.startsWith('rfa-desk:')) return;
        stop?.();
        stop = null;
        scanning = '';
        try {
          const r = await client.rpc<{ flagged: boolean }>('self_check_in', {
            p_pass: p.pass,
            p_desk_code: text
          });
          message = r.flagged ? t('comp_pass_self_again') : t('comp_pass_self_done');
        } catch (err) {
          error =
            err instanceof AccountError && err.message
              ? err.message
              : t('comp_event_need_connection');
        }
      });
    } catch {
      scanning = '';
      error = t('comp_event_scan_failed');
    }
  }

  onMount(() => {
    void load();
    timer = setInterval(() => void draw(), 1_000 * Math.min(PASS_STEP, 5));
  });
  onDestroy(() => {
    stop?.();
    if (timer) clearInterval(timer);
  });
</script>

<div class="screen-only">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if savedAt}
    <p class="muted">{t('comp_event_saved_at')} {new Date(savedAt).toLocaleTimeString()}</p>
  {/if}
  {#if passes && passes.length === 0}
    <p data-testid="passes-none">{t('comp_pass_none')}</p>
  {:else if passes}
    <ul role="list" class="passes" data-testid="passes">
      {#each passes as p (p.pass)}
        <li>
          <strong>{p.title}</strong>
          <span>{label(p)}</span>
          <GuideSpeak text={spoken(p)} {voice} {words} />
          {#if p.follow}
            <p class="links" data-testid="pass-follow">
              {t('comp_pass_follow_note')}
              <a href={`../follow/?c=${p.competition}`}>{t('comp_follow_link')}</a>
            </p>
          {:else}
            <span class="actions">
              <button type="button" aria-pressed={shown === p.pass} onclick={() => show(p)}>
                {t('comp_pass_show')}
              </button>
              {#if canScan()}
                <button type="button" disabled={!!scanning} onclick={() => selfCheckIn(p)}>
                  {t('comp_pass_self_scan')}
                </button>
              {/if}
              <button type="button" onclick={() => print(p)}>{t('comp_pass_print')}</button>
            </span>
          {/if}
          {#each tablesOf(p) as x (x.code)}
            <p data-testid="pass-table">
              <strong>{x.code}</strong>
              {x.name}: {x.table ? tableName(x.table) : t('comp_tp_no_table')}
            </p>
          {/each}
          {#if hallsOf(p)}
            <div class="closed" data-testid="pass-hall-closed">
              <p>
                <strong>{t('comp_hr_pass_closed')}</strong>
                {#each hallsOf(p)?.closed ?? [] as c, i (i)}
                  {i > 0 ? '; ' : ''}{c.hall_name ?? t('comp_hr_every_hall')}
                  {timeSpan(c.starts_at, c.ends_at)}
                {/each}
              </p>
              {#if hallsOf(p)?.adults_wait}<p>{t('comp_hr_adults_wait')}</p>{/if}
            </div>
          {/if}
          {#if p.kind === 'staff'}
            <p class="links">
              {t('comp_pass_screens')}
              <a href={`../event/?c=${p.competition}`}>{t('comp_event_title')}</a> ·
              <a href={`../judge/?c=${p.competition}`}>{t('comp_judge_open')}</a>
              {#if screenOn}· <a href={`../screen/?c=${p.competition}`}>
                  {t('comp_screen_link')}
                </a>{/if}
              {#if (p.roles ?? []).some((r) => r === 'door_sales' || r === 'organiser')}
                · <a href={`../door/?c=${p.competition}`}>{t('comp_door_title')}</a>
              {/if}
            </p>
          {/if}
          <ShareEvent id={p.competition} name={p.title ?? ''} {labels} />
          {#if scanning === p.pass}
            <video bind:this={video} playsinline muted width="320" height="240"></video>
            <button
              type="button"
              onclick={() => {
                stop?.();
                stop = null;
                scanning = '';
              }}
            >
              {t('comp_pass_scan_stop')}
            </button>
          {/if}
          {#if shown === p.pass && qr}
            <div class="code" data-testid="pass-code">
              <img src={qr} alt={t('comp_pass_qr')} width="264" height="264" />
              <p class="muted">
                {t('comp_pass_changes')}
              </p>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {:else if !error}
    <p>{t('comp_loading')}</p>
  {/if}
</div>

{#if current && printQr}
  <div class="print-only printed">
    <h2>{current.title}</h2>
    <p>{label(current)}</p>
    {#each tablesOf(current) as x (x.code)}
      <p><strong>{x.code}</strong> {x.name}: {x.table ? tableName(x.table) : ''}</p>
    {/each}
    <img src={printQr} alt={t('comp_pass_qr')} width="200" height="200" />
    <p>{t('comp_pass_print_note')}</p>
  </div>
{/if}

<style>
  .passes {
    padding: 0;
    list-style: none;
  }
  .passes li {
    display: grid;
    gap: 0.25rem;
    padding-block: var(--space-2);
    border-bottom: 1px solid var(--color-border);
  }
  .closed {
    padding: var(--space-1) var(--space-2);
    border-inline-start: 4px solid var(--color-accent);
    background: var(--color-gold-tint);
    color: var(--color-text);
  }
  .closed p {
    margin: 0;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  button {
    min-height: 44px;
    min-width: 44px;
  }
  .code {
    text-align: center;
  }
  .code img,
  video {
    max-width: 100%;
    height: auto;
  }
  .code img {
    image-rendering: pixelated;
  }
  .print-only {
    display: none;
  }
  @media print {
    .screen-only {
      display: none;
    }
    .print-only {
      display: block;
      text-align: center;
    }
  }
</style>
