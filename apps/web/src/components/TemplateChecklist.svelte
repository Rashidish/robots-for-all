<script lang="ts">
  // Event builder EV-14: the inspector's checklist from the event's template. Yes/no items and
  // measurements with limits; the result the answers allow is worked out here as the database
  // will (inspect, migration 0108): items that fail a robot stop it, the others are notes, and
  // the last attempt is passed or failed. Item words are the template's own.
  import type { InspectionItem } from '../../../../packages/events/src/blocks';
  import { inspect, itemOk } from '../../../../packages/events/src/eventday';

  interface Props {
    team: string;
    items: InspectionItem[];
    attempts: number;
    /** Inspections done so far. */
    done: number;
    answers: Record<string, boolean | number | null>;
    reason: string;
    busy: boolean;
    labels: Record<string, string>;
    onresult: (result: 'passed' | 'fix' | 'failed') => void;
  }
  let {
    team,
    items,
    attempts,
    done,
    answers = $bindable(),
    reason = $bindable(),
    busy,
    labels,
    onresult
  }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const attempt = $derived(done + 1);
  const result = $derived(inspect(items, answers, attempt, attempts));
  const limits = (i: InspectionItem) =>
    [
      i.min !== undefined ? `${t('comp_check_min')} ${i.min}` : '',
      i.max !== undefined ? `${t('comp_check_max')} ${i.max}` : ''
    ]
      .filter(Boolean)
      .join(', ') + (i.unit ? ` ${i.unit}` : '');
  const setNumber = (id: string, v: string) => {
    const n = v.trim() === '' ? null : Number(v);
    answers = { ...answers, [id]: n !== null && Number.isFinite(n) ? n : null };
  };
</script>

<fieldset>
  <legend>{t('comp_event_checklist')}: {team}</legend>
  <p class="muted">{t('comp_check_attempt')} {attempt} / {attempts}</p>
  {#each items as i (i.id)}
    {#if i.kind === 'yes_no'}
      <label class="check">
        <input
          type="checkbox"
          checked={answers[i.id] === true}
          onchange={(e) => (answers = { ...answers, [i.id]: e.currentTarget.checked })}
        />
        {i.label}
        {#if !i.fails}<small class="muted">({t('comp_check_note_only')})</small>{/if}
      </label>
    {:else}
      <label>
        {i.label} <small class="muted">({limits(i)})</small>
        <input
          type="number"
          inputmode="decimal"
          value={typeof answers[i.id] === 'number' ? String(answers[i.id]) : ''}
          oninput={(e) => setNumber(i.id, e.currentTarget.value)}
        />
      </label>
      {#if typeof answers[i.id] === 'number' && !itemOk(i, answers[i.id] as number)}
        <p class="error">{t('comp_check_out_of_limits')}</p>
      {/if}
    {/if}
  {/each}
  {#if result.notes.length > 0}
    <p class="muted">
      {t('comp_check_notes')}: {result.notes
        .map((id) => items.find((x) => x.id === id)?.label ?? id)
        .join(', ')}
    </p>
  {/if}
  <label>
    {t('comp_event_reason')}
    <input bind:value={reason} maxlength="300" />
  </label>
  <span class="actions">
    <button
      type="button"
      disabled={busy || result.result !== 'passed'}
      onclick={() => onresult('passed')}
    >
      {t('comp_event_pass')}
    </button>
    {#if attempt < attempts}
      <button type="button" disabled={busy} onclick={() => onresult('fix')}>
        {t('comp_event_fix')}
      </button>
    {:else}
      <span class="muted">{t('comp_check_last')}</span>
    {/if}
    <button type="button" disabled={busy} onclick={() => onresult('failed')}>
      {t('comp_event_fail')}
    </button>
  </span>
</fieldset>

<style>
  fieldset {
    display: grid;
    gap: var(--space-2);
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  input:not([type='checkbox']) {
    font: inherit;
    padding: 0.5rem;
    min-height: 44px;
    max-width: 10rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  button {
    min-height: 44px;
  }
</style>
