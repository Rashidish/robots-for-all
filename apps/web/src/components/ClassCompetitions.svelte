<script lang="ts">
  // Competitions CPT-5 (spec CP-12, CP-13): for teachers and coaches, the competitions their
  // classes entered: appeal for an entrant (until 3 days after the close) and print the class's
  // certificates once the results are confirmed. Nicknames and team names only.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import { saveFile } from '../account/download';

  interface Props {
    labels: Record<string, string>;
    client: AccountClient;
  }
  let { labels, client }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Entrant {
    team: string | null;
    learner: string | null;
    name: string;
  }
  interface Row {
    id: string;
    name: string;
    closes_at: string;
    appeals_until: string;
    confirmed: boolean;
    class_id: string;
    class_name: string;
    entrants: Entrant[];
  }
  interface Appeal {
    id: string;
    entrant: string;
    outcome: 'upheld' | 'dismissed' | null;
    decision: string | null;
    mine: boolean;
  }
  let rows = $state<Row[]>([]);
  let appeals = $state<Record<string, Appeal[]>>({});
  let appealing = $state<{ row: string; entrant: Entrant } | null>(null);
  let reason = $state('');
  let busy = $state(false);
  let error = $state('');
  let message = $state('');
  const key = (r: Row) => `${r.id}:${r.class_id}`;

  async function load() {
    rows = await client.rpc<Row[]>('my_class_competitions', {});
    const ids = [...new Set(rows.map((r) => r.id))];
    const lists = await Promise.all(
      ids.map((id) => client.rpc<Appeal[]>('competition_appeals_list', { p_id: id }))
    );
    appeals = Object.fromEntries(ids.map((id, i) => [id, (lists[i] ?? []).filter((a) => a.mine)]));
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
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }
  const lodge = (r: Row, e: Entrant) =>
    run(async () => {
      await client.rpc('lodge_competition_appeal', {
        p_id: r.id,
        p_team: e.team,
        p_learner: e.learner,
        p_reason: reason
      });
      appealing = null;
      reason = '';
    }, t('comp_appeal_sent'));
  const print = (r: Row) =>
    run(async () => {
      const pdf = await client.certPdf('competition', { competition: r.id, class: r.class_id });
      saveFile(pdf, 'competition-certificates.pdf');
    }, t('comp_certs_saved'));
  const canAppeal = (r: Row) => !r.confirmed && Date.now() < new Date(r.appeals_until).getTime();

  onMount(() => {
    load().catch(() => (error = t('comp_error')));
  });
</script>

{#if rows.length > 0}
  <h2>{t('comp_classes_title')}</h2>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#each rows as r (key(r))}
    <section class="card">
      <h3>{r.name}</h3>
      <p>
        {r.class_name} ·
        {r.confirmed ? t('comp_classes_confirmed') : t('comp_classes_provisional')}
      </p>
      <ul role="list">
        {#each r.entrants as e (e.team ?? e.learner)}
          <li>
            <span>{e.name}</span>
            {#if canAppeal(r)}
              <button
                type="button"
                disabled={busy}
                onclick={() => ((appealing = { row: key(r), entrant: e }), (reason = ''))}
              >
                {t('comp_appeal')}
              </button>
            {/if}
          </li>
        {/each}
      </ul>
      {#if appealing?.row === key(r)}
        <form
          onsubmit={(ev) => {
            ev.preventDefault();
            if (appealing) void lodge(r, appealing.entrant);
          }}
        >
          <label>
            {t('comp_appeal_reason')} ({appealing.entrant.name})
            <textarea bind:value={reason} minlength="10" maxlength="500" required></textarea>
          </label>
          <div class="actions">
            <button type="submit" disabled={busy}>{t('comp_appeal_send')}</button>
            <button type="button" onclick={() => (appealing = null)}>
              {t('comp_appeal_cancel')}
            </button>
          </div>
        </form>
      {/if}
      {#each appeals[r.id] ?? [] as a (a.id)}
        <p class="muted">
          {t('comp_appeal_for')}
          {a.entrant}:
          {a.outcome
            ? `${t(`comp_appeal_${a.outcome}`)}: ${a.decision ?? ''}`
            : t('comp_appeal_waiting')}
        </p>
      {/each}
      {#if canAppeal(r)}
        <p class="muted">
          {t('comp_appeal_until')}
          {new Date(r.appeals_until).toLocaleDateString()}
        </p>
      {/if}
      {#if r.confirmed}
        <button type="button" disabled={busy} onclick={() => print(r)}>
          {t('comp_certs_print')}
        </button>
      {/if}
    </section>
  {/each}
{/if}

<style>
  ul {
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  label {
    display: grid;
    gap: 0.25rem;
  }
  textarea {
    font: inherit;
    min-height: 5rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-block: var(--space-2);
  }
  button {
    min-height: 44px;
  }
</style>
