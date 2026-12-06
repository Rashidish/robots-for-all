<script lang="ts">
  // Admission numbers (assessment ASM-6b3, §4.6): where the school chose to keep them, the class's
  // staff type each learner's number. The certificate service locks it with the name key before it
  // reaches the database; this page never sees a saved number again, only whether one is saved.
  // Printed only on the SA-SAMS capture sheet. Offered only while the `named_records` legal switch
  // is on and the school keeps admission numbers; the server checks both.
  import { AccountError, type AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
  }
  let { client, labels, classId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Row {
    learner_id: string;
    nickname: string;
    learner_code: string;
    has_number: boolean;
  }
  let rows = $state<Row[] | null>(null);
  let typed = $state<Record<string, string>>({});
  let busy = $state('');
  let message = $state('');

  async function load() {
    try {
      rows = (await client.rpc<Row[] | null>('class_admission_state', { p_class: classId })) ?? [];
    } catch {
      // Not kept by this school (or switched off): nothing to show.
      rows = null;
    }
  }
  load();

  async function save(r: Row, number: string | null) {
    busy = r.learner_id;
    message = '';
    try {
      await client.cert('admission', { class: classId, learner: r.learner_id, number });
      typed[r.learner_id] = '';
      await load();
      message = number ? t('admission_saved') : t('admission_removed');
    } catch (err) {
      message =
        err instanceof AccountError && err.message === 'recent sign-in needed'
          ? t('task_marks_record_recent')
          : err instanceof AccountError && err.status === 400
            ? t('admission_bad')
            : t('admission_failed');
    } finally {
      busy = '';
    }
  }
</script>

{#if rows}
  <details class="admission">
    <summary>{t('admission_title')}</summary>
    <p class="muted">{t('admission_about')}</p>
    <ul class="rows">
      {#each rows as r (r.learner_id)}
        <li>
          <p>
            <strong>{r.nickname}</strong> · {r.learner_code} ·
            {r.has_number ? t('admission_has') : t('admission_none')}
          </p>
          <form
            onsubmit={(e) => {
              e.preventDefault();
              const n = (typed[r.learner_id] ?? '').trim();
              if (n) save(r, n);
            }}
          >
            <label>
              <span class="visually-hidden">{`${t('admission_number')}: ${r.nickname}`}</span>
              <input
                bind:value={typed[r.learner_id]}
                autocomplete="off"
                maxlength="20"
                placeholder={t('admission_number')}
              />
            </label>
            <button type="submit" disabled={busy === r.learner_id}>{t('admission_save')}</button>
            {#if r.has_number}
              <button type="button" disabled={busy === r.learner_id} onclick={() => save(r, null)}>
                {t('admission_remove')}
              </button>
            {/if}
          </form>
        </li>
      {/each}
    </ul>
    {#if message}<p role="status">{message}</p>{/if}
  </details>
{/if}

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
  form {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  input {
    inline-size: 10rem;
    max-inline-size: 100%;
  }
</style>
