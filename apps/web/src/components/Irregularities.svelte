<script lang="ts">
  // The school's irregularity log (assessment §5.9, FR-I1; ASM-6e1), for the principal and DHs:
  // each report with the learner's nickname and Learner ID, the task, the kind and the account;
  // someone other than whoever recorded it clears or confirms it with the decision and what
  // follows (a recent sign-in needed). While open, the learner's mark is held. Needs a connection.
  import { AccountError, type AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
  }
  let { client, labels, orgId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));
  const day = (iso: string | null) => (iso ?? '').slice(0, 10);

  interface Row {
    id: string;
    class_name: string;
    title: string;
    learner_code: string;
    nickname: string;
    kind: string;
    account: string;
    reported_staff: string;
    reported_at: string;
    state: 'open' | 'cleared' | 'confirmed';
    decision: string | null;
    decided_staff: string | null;
    decided_at: string | null;
    i_reported: boolean;
  }
  let rows = $state<Row[] | null>(null);
  let decision = $state<Record<string, string>>({});
  let busy = $state(false);
  let message = $state('');

  async function load() {
    try {
      rows = (await client.rpc<Row[] | null>('school_irregularities', { p_org: orgId })) ?? [];
    } catch {
      message = t('account_error');
    }
  }

  async function decide(id: string, state: 'cleared' | 'confirmed') {
    busy = true;
    message = '';
    try {
      await client.rpc('decide_irregularity', {
        p_id: id,
        p_state: state,
        p_decision: (decision[id] ?? '').trim()
      });
      message = t('task_irregularity_decided');
      await load();
    } catch (err) {
      message =
        err instanceof AccountError && err.message === 'recent sign-in needed'
          ? t('task_marks_record_recent')
          : err instanceof Error && err.message
            ? err.message
            : t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

<details ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !rows && load()}>
  <summary>{t('task_irregularity_log')}</summary>
  <p class="muted">{t('task_irregularity_log_about')}</p>
  {#if rows && rows.length === 0}<p>{t('task_irregularity_none')}</p>{/if}
  <ul class="rows">
    {#each rows ?? [] as r (r.id)}
      <li>
        <p>
          <strong>{r.nickname}</strong> · {r.learner_code} · {r.class_name} · {r.title}
        </p>
        <p>
          {t(`task_irregularity_kind_${r.kind}`)} · {fill(t('task_irregularity_reported'), {
            staff: r.reported_staff,
            date: day(r.reported_at)
          })} · <strong>{t(`task_irregularity_state_${r.state}`)}</strong>
        </p>
        <p class="text">{r.account}</p>
        {#if r.state !== 'open'}
          <p>
            {fill(t('task_irregularity_decided_by'), {
              staff: r.decided_staff ?? '',
              date: day(r.decided_at)
            })}
          </p>
          <p class="text">{r.decision}</p>
        {:else if r.i_reported}
          <p class="muted">{t('task_irregularity_not_yours')}</p>
        {:else}
          <label for={`dec-${r.id}`}>{t('task_irregularity_decision')}</label>
          <textarea id={`dec-${r.id}`} rows="3" maxlength="1000" bind:value={decision[r.id]}
          ></textarea>
          <p class="actions">
            <button
              type="button"
              class="button"
              disabled={busy || (decision[r.id] ?? '').trim().length < 10}
              onclick={() => decide(r.id, 'cleared')}
            >
              {t('task_irregularity_clear')}
            </button>
            <button
              type="button"
              disabled={busy || (decision[r.id] ?? '').trim().length < 10}
              onclick={() => decide(r.id, 'confirmed')}
            >
              {t('task_irregularity_confirm')}
            </button>
          </p>
        {/if}
      </li>
    {/each}
  </ul>
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  .rows {
    list-style: none;
    padding: 0;
  }
  .rows li {
    border-block-start: 1px solid var(--color-border);
    padding-block: var(--space-1);
  }
  .rows p {
    margin-block: 0.25rem;
    overflow-wrap: anywhere;
  }
  .text {
    white-space: pre-line;
  }
  textarea {
    inline-size: 100%;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
</style>
