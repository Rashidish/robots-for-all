<script lang="ts">
  // Competitions CPT-2b (CP-5a, CP-5b), for a competition's organisers: entries waiting for their
  // rerun are rerun on this device (one at a time, in a Web Worker, stoppable), and runs that need
  // a person's check are listed: the run stands, or it is removed. The database checks every rule.
  import { onDestroy } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import { rerunInWorker, toJob, type WaitingRerun } from '../competitions/reruns';

  interface Props {
    id: string;
    labels: Record<string, string>;
    client: AccountClient;
    waiting: number;
    toCheck: number;
    onchange: () => Promise<void>;
  }
  let { id, labels, client, waiting, toCheck, onchange }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Check {
    id: string;
    why: 'mismatch' | 'not_rerun';
    entrant: string;
    world_id: string;
    status: string;
    score: number | null;
    time_ms: number;
    rerun_by: 'service' | 'organiser';
    detail: Record<string, unknown> | null;
    program: string;
  }
  let checks = $state<Check[]>([]);
  let running = $state(false);
  let done = $state(0);
  let total = $state(0);
  let busy = $state(false);
  let error = $state('');
  let reasons = $state<Record<string, string>>({});
  let controller: AbortController | null = null;

  async function loadChecks() {
    checks = toCheck > 0 ? await client.rpc<Check[]>('competition_rerun_checks', { p_id: id }) : [];
  }
  $effect(() => {
    void toCheck;
    loadChecks().catch(() => (error = t('comp_error')));
  });

  /** Reruns what waits, one entry at a time, keeping each result as it comes. */
  async function rerunAll() {
    if (running) return;
    running = true;
    error = '';
    controller = new AbortController();
    try {
      const rows = await client.rpc<WaitingRerun[]>('reruns_waiting', { p_id: id });
      total = rows.length;
      done = 0;
      for (const row of rows) {
        const job = toJob(row);
        const reply = 'result' in job ? job : await rerunInWorker(job, controller.signal);
        if (reply.retry) {
          console.warn('rerun could not start', reply.detail);
          error = t('comp_rerun_no_firmware');
          break;
        }
        await client.rpc('record_organiser_rerun', {
          p_entry: reply.id,
          p_result: reply.result,
          p_detail: reply.detail
        });
        done += 1;
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        error = err instanceof AccountError && err.message ? err.message : t('comp_error');
      }
    } finally {
      running = false;
      controller = null;
      await onchange().catch(() => undefined);
    }
  }
  const stop = () => controller?.abort();
  onDestroy(stop);

  // When the organiser opens the competition, what waits is rerun here (CP-5b).
  let started = false;
  $effect(() => {
    if (waiting > 0 && !started) {
      started = true;
      void rerunAll();
    }
  });

  async function decide(c: Check, stands: boolean) {
    busy = true;
    error = '';
    try {
      await client.rpc('decide_rerun', {
        p_entry: c.id,
        p_stands: stands,
        p_reason: reasons[c.id]?.trim() || null
      });
      await onchange();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }
  const seconds = (ms: number) => (ms / 1000).toFixed(1);
  /** The first difference, in words: which call, and when each run made it. */
  function difference(d: Record<string, unknown> | null): string {
    if (!d) return '';
    const step = (x: unknown) =>
      x && typeof x === 'object' && 'step' in x ? `${seconds(Number(x.step) * 20)} s` : '–';
    const call = (x: unknown) =>
      x && typeof x === 'object' && 'call' in x ? `${String(x.call)} ${String(x.value)}` : '–';
    if (
      d['why'] === 'limit' ||
      d['why'] === 'panic' ||
      d['why'] === 'reset' ||
      d['why'] === 'error'
    )
      return t(`comp_rerun_why_${String(d['why'])}`);
    return `${t(`comp_rerun_diff_${String(d['why'])}`)} · ${t('comp_rerun_recorded')}: ${call(d['recorded'])} (${step(d['recorded'])}) · ${t('comp_rerun_rerun')}: ${call(d['rerun'])} (${step(d['rerun'])})`;
  }
</script>

<section class="reruns" aria-labelledby={`reruns-${id}`}>
  <h5 id={`reruns-${id}`}>{t('comp_rerun_title')}</h5>
  {#if running}
    <p role="status">{t('comp_rerun_running')} {done} / {total}</p>
    <button type="button" onclick={stop}>{t('comp_rerun_stop')}</button>
  {:else if waiting > 0}
    <p>{waiting} {t('comp_rerun_waiting')}</p>
    <button type="button" onclick={rerunAll}>{t('comp_rerun_start')}</button>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#each checks as c (c.id)}
    <div class="check">
      <p>
        <strong>{c.entrant}</strong> · {c.score ?? '–'}
        {t('comp_board_points')} · {seconds(c.time_ms)} s
      </p>
      <p>
        {t(`comp_rerun_check_${c.why}`)}
        <span class="muted">({t(`comp_rerun_by_${c.rerun_by}`)})</span>
      </p>
      <p class="muted">{difference(c.detail)}</p>
      <details>
        <summary>{t('comp_rerun_program')}</summary>
        <pre>{c.program}</pre>
      </details>
      <label>
        {t('comp_rerun_reason')}
        <input bind:value={reasons[c.id]} maxlength="500" />
      </label>
      <div class="actions">
        <button type="button" disabled={busy} onclick={() => decide(c, true)}>
          {t('comp_rerun_stands')}
        </button>
        <button type="button" disabled={busy} onclick={() => decide(c, false)}>
          {t('comp_rerun_remove')}
        </button>
      </div>
    </div>
  {/each}
</section>

<style>
  .check {
    border-left: 4px solid var(--color-border);
    padding-left: var(--space-2);
    margin-block: var(--space-2);
  }
  pre {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    max-height: 16rem;
    overflow: auto;
    font-size: 0.85rem;
  }
  label {
    display: grid;
    gap: 0.25rem;
    margin-block: var(--space-2);
  }
  input {
    font: inherit;
    min-height: 44px;
    padding: 0.4rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  button {
    min-height: 44px;
  }
  .error {
    color: var(--color-error, #b3261e);
  }
</style>
