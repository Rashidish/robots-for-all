<script lang="ts">
  // Hand-ins for one formal task in one class (submissions S3, assessment FR-M2, FR-M3; SUB-3b1):
  // every learner it is for, with their latest hand-in (on time, late or not yet, files in). The
  // teacher authenticates a hand-in once every file is in (it locks, and its hash is kept), and
  // can give a learner a second opportunity with a reason type and a new due date.
  import type { AccountClient } from '../account/client';
  import { dayOf, dueAt } from '../account/allocation';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    allocationId: string;
  }
  let { client, labels, allocationId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  interface Row {
    learner_id: string;
    nickname: string;
    submission_id: string | null;
    version: number | null;
    handed_in_at: string | null;
    late: boolean | null;
    files_in: number;
    files_expected: number | null;
    locked_at: string | null;
    due_at: string;
    reopened: boolean;
  }
  const REASONS = ['illness', 'family', 'school', 'technical', 'other'] as const;

  let rows = $state<Row[] | null>(null);
  let reopening = $state<string | null>(null);
  let reason = $state<(typeof REASONS)[number]>('illness');
  let due = $state('');
  let busy = $state(false);
  let message = $state('');

  async function load() {
    try {
      rows =
        (await client.rpc<Row[] | null>('task_hand_ins', { p_allocation: allocationId })) ?? [];
    } catch {
      message = t('account_error');
    }
  }

  async function act(fn: string, args: Record<string, unknown>, done: string) {
    busy = true;
    message = '';
    try {
      await client.rpc(fn, args);
      await load();
      message = t(done);
      return true;
    } catch (err) {
      message = err instanceof Error && err.message ? err.message : t('account_error');
      return false;
    } finally {
      busy = false;
    }
  }

  function stateLine(r: Row): string {
    if (!r.submission_id) return t('task_handin_not_yet');
    const when = { date: dayOf(r.handed_in_at), version: r.version ?? 1 };
    const base = fill(t(r.late ? 'task_handin_late' : 'task_handin_on_time'), when);
    const files =
      r.files_expected && r.files_in < r.files_expected
        ? ` · ${fill(t('task_handin_files'), { n: r.files_in, of: r.files_expected })}`
        : '';
    return `${base}${files}${r.locked_at ? ` · ${t('task_handin_locked')}` : ''}`;
  }

  async function reopen(e: SubmitEvent, r: Row) {
    e.preventDefault();
    if (!due) return;
    const ok = await act(
      'reopen_task',
      { p_allocation: allocationId, p_learner: r.learner_id, p_reason: reason, p_due: dueAt(due) },
      'task_handin_reopened'
    );
    if (ok) reopening = null;
  }

  const counts = $derived({
    done: rows?.filter((r) => r.submission_id).length ?? 0,
    all: rows?.length ?? 0
  });
</script>

<details
  class="hand-ins"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !rows && load()}
>
  <summary>
    {t('task_handin_title')}{rows ? ` (${fill(t('task_handin_count'), counts)})` : ''}
  </summary>
  <p class="muted">{t('task_handin_about')}</p>
  <ul class="rows">
    {#each rows ?? [] as r (r.learner_id)}
      <li>
        <p>
          <strong>{r.nickname}</strong> · {stateLine(r)}
          {#if r.reopened}<br />{fill(t('task_handin_second'), { date: dayOf(r.due_at) })}{/if}
        </p>
        <p class="actions">
          {#if r.submission_id && !r.locked_at}
            <button
              type="button"
              class="button"
              disabled={busy || (r.files_expected ?? 0) > r.files_in}
              onclick={() =>
                act('lock_hand_in', { p_submission: r.submission_id }, 'task_handin_locked_done')}
            >
              {t('task_handin_lock')}
            </button>
          {/if}
          <button
            type="button"
            class="plain"
            disabled={busy}
            onclick={() => {
              reopening = reopening === r.learner_id ? null : r.learner_id;
              due = '';
            }}
          >
            {t('task_handin_reopen')}
          </button>
        </p>
        {#if reopening === r.learner_id}
          <form onsubmit={(e) => reopen(e, r)}>
            <label for={`reopen-why-${allocationId}-${r.learner_id}`}>
              {t('task_handin_reason')}
            </label>
            <select id={`reopen-why-${allocationId}-${r.learner_id}`} bind:value={reason}>
              {#each REASONS as k (k)}<option value={k}>
                  {t(`task_handin_reason_${k}`)}
                </option>{/each}
            </select>
            <label for={`reopen-due-${allocationId}-${r.learner_id}`}>
              {t('task_handin_new_due')}
            </label>
            <input id={`reopen-due-${allocationId}-${r.learner_id}`} type="date" bind:value={due} />
            <p class="muted">{t('task_handin_reason_note')}</p>
            <button class="button" type="submit" disabled={busy || !due}>
              {t('task_handin_reopen_save')}
            </button>
          </form>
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
    border-block-start: 1px solid var(--color-border, #ccc);
    padding-block: 0.25rem;
  }
  form {
    display: grid;
    gap: 0.25rem;
  }
  select,
  input[type='date'] {
    inline-size: 100%;
  }
</style>
