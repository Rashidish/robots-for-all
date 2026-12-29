<script lang="ts">
  // A term move (allowances AL-8, migration 0563): a school class moves to its new grade, for
  // example at the start of the year. Learners keep their work and progress. While allowances
  // apply, the database allows it only in a term's first days (or while the class is new) and
  // says so in plain words, with the next term's start.
  import type { AccountClient } from '../account/client';
  import { GRADE_BANDS } from '../account/classes';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
    band: string;
    /** Called after a move, so the page can load the class again. */
    onmoved?: () => void | Promise<void>;
  }
  let { client, labels, classId, band, onmoved }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let chosen = $state('');
  let busy = $state(false);
  let message = $state('');

  async function move(e: SubmitEvent) {
    e.preventDefault();
    if (!chosen || chosen === band) return;
    busy = true;
    message = '';
    try {
      await client.rpc('move_class_grade', { p_class: classId, p_band: chosen });
      message = t('account_class_move_done');
      await onmoved?.();
    } catch (err) {
      // The database explains a refusal in plain words (the allowance, the next term's start).
      message = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

<details class="class-move" data-testid="class-move">
  <summary>{t('account_class_move_title')}</summary>
  <p class="muted">{t('account_class_move_about')}</p>
  <form onsubmit={move}>
    <label for={`class-move-${classId}`}>{t('account_class_move_label')}</label>
    <select id={`class-move-${classId}`} bind:value={chosen} disabled={busy} required>
      <option value="" disabled></option>
      {#each GRADE_BANDS.filter((b) => b !== band) as b (b)}
        <option value={b}>{b === 'mixed' ? t('account_grades_mixed') : b}</option>
      {/each}
    </select>
    <button type="submit" class="button" disabled={busy || !chosen}>
      {t('account_class_move_button')}
    </button>
  </form>
  <p role="status">{message}</p>
</details>

<style>
  form {
    display: grid;
    gap: var(--space-2);
  }
  select {
    max-width: 100%;
  }
</style>
