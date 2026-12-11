<script lang="ts">
  // AI drafting of the foundation's own lessons (foundations FO-26 to FO-29), shown only when its
  // licence switches AI drafting on (the server refuses otherwise). An editor gives an outline;
  // our helper service writes a draft in a few minutes; "Use this draft" fills the lesson editor,
  // where saving runs the usual checks and the lesson needs the foundation's own sign-off. No
  // names go in the outline, and the console says the foundation is accountable for the content.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    org: string;
    role: string;
    onuse: (draft: { front: Record<string, unknown>; body: string }) => void;
  }
  let { client, labels, org, role, onuse }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  interface Draft {
    id: string;
    phase: number;
    grades: number[];
    topic: string;
    status: 'waiting' | 'taken' | 'done' | 'failed';
    failure: 'refused' | 'unsafe' | 'error' | 'switched_off' | null;
    draft: { front: Record<string, unknown>; body: string } | null;
    created_at: string;
  }
  interface Usage {
    day_cap: number;
    month_cap: number;
    today: number;
    month: number;
    month_cents: number;
  }

  let drafts = $state<Draft[]>([]);
  let usage = $state<Usage | null>(null);
  let phase = $state(1);
  let grades = $state('');
  let topic = $state('');
  let parts = $state('');
  let minutes = $state(45);
  let busy = $state(false);
  let message = $state('');

  async function run(work: () => Promise<void>, done = '') {
    busy = true;
    message = '';
    try {
      await work();
      message = done;
    } catch (err) {
      message =
        err instanceof AccountError && err.status < 500 && err.message
          ? err.message
          : t('account_error');
    } finally {
      busy = false;
    }
  }

  const load = async () => {
    drafts = await client.rpc<Draft[]>('my_foundation_drafts', { p_org: org });
    const rows = await client.rpc<Usage[]>('foundation_drafting_usage', { p_org: org });
    usage = rows[0] ?? null;
  };
  onMount(() => void run(load));

  const ask = (e: SubmitEvent) => {
    e.preventDefault();
    const list = grades
      .split(',')
      .map((g) => Number(g.trim()))
      .filter((g) => Number.isInteger(g) && g > 0);
    void run(async () => {
      await client.rpc('ask_foundation_draft', {
        p_org: org,
        p_phase: phase,
        p_grades: list,
        p_topic: topic,
        p_parts: parts,
        p_minutes: minutes
      });
      topic = '';
      parts = '';
      await load();
    }, t('foundation_drafts_asked'));
  };

  const rand = (cents: number) => `R${(cents / 100).toFixed(2)}`;
  const stateText = (d: Draft) =>
    d.status === 'failed'
      ? t(`foundation_drafts_failed_${d.failure ?? 'error'}`)
      : t(`foundation_drafts_status_${d.status === 'taken' ? 'waiting' : d.status}`);
</script>

<section aria-labelledby="fo-drafts" class="fdrafts">
  <h3 id="fo-drafts">{t('foundation_drafts')}</h3>
  <p>{t('foundation_drafts_about')}</p>
  <p class="accountable"><strong>{t('foundation_drafts_accountable')}</strong></p>
  {#if usage}
    <p>
      {fill(t('foundation_drafts_usage'), {
        today: usage.today,
        day_cap: usage.day_cap,
        month: usage.month,
        month_cap: usage.month_cap
      })}
      {#if role === 'admin'}
        {fill(t('foundation_drafts_cost'), { cost: rand(usage.month_cents) })}
      {/if}
    </p>
  {/if}

  <form onsubmit={ask}>
    <label>
      {t('foundation_lesson_phase')}
      <select bind:value={phase}>
        {#each [1, 2, 3] as p (p)}
          <option value={p}>
            {t(`foundation_lesson_phase_${['', 'build', 'control', 'integrate'][p]}`)}
          </option>
        {/each}
      </select>
    </label>
    <label>
      {t('foundation_drafts_grades')}
      <input bind:value={grades} required inputmode="numeric" pattern="[0-9 ,]+" />
    </label>
    <label>
      {t('foundation_drafts_topic')}
      <input bind:value={topic} required minlength="3" maxlength="200" />
    </label>
    <label>
      {t('foundation_drafts_parts')}
      <input bind:value={parts} maxlength="500" />
    </label>
    <label>
      {t('foundation_drafts_minutes')}
      <input type="number" bind:value={minutes} min="15" max="180" required />
    </label>
    <p class="hint">{t('foundation_drafts_no_names')}</p>
    <button type="submit" class="button" disabled={busy}>{t('foundation_drafts_ask')}</button>
  </form>

  {#if message}<p role="status">{message}</p>{/if}

  {#if drafts.length}
    <div class="actions">
      <button type="button" class="button" disabled={busy} onclick={() => void run(load)}>
        {t('foundation_drafts_refresh')}
      </button>
    </div>
    <ul class="list">
      {#each drafts as d (d.id)}
        <li class="card">
          <p><strong>{d.topic}</strong></p>
          <p>{stateText(d)}</p>
          {#if d.status === 'done' && d.draft}
            {@const draft = d.draft}
            <button type="button" class="button" onclick={() => onuse(draft)}>
              {t('foundation_drafts_use')}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .fdrafts form {
    display: grid;
    gap: var(--space-2);
    max-width: 32rem;
  }
  .fdrafts label {
    display: grid;
    gap: var(--space-1);
  }
  .fdrafts input,
  .fdrafts select {
    min-height: 44px;
    max-width: 100%;
  }
  .fdrafts .list {
    list-style: none;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .fdrafts .card p {
    margin: 0 0 var(--space-1);
  }
  .fdrafts .hint {
    margin: 0;
    font-size: 0.9em;
  }
  .fdrafts button {
    min-height: 44px;
  }
</style>
