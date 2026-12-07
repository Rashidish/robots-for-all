<script lang="ts">
  // Event builder EV-f part 3d: the event's terms and conditions shown before a team is
  // registered, with the one box the adult ticks to accept them. Shows nothing when there is
  // nothing to accept (no version published yet, or already accepted).
  import { type EventTerms, needsTerms } from '../competitions/terms';

  interface Props {
    terms: EventTerms | null;
    t: (key: string) => string;
    id: string;
    agreed: boolean;
  }
  let { terms, t, id, agreed = $bindable(false) }: Props = $props();
</script>

{#if needsTerms(terms)}
  <fieldset class="terms">
    <legend>{t('comp_terms_title')}</legend>
    <div class="text" tabindex="0" role="region" aria-labelledby={`${id}-ours`}>
      <h4 id={`${id}-ours`}>{t('comp_terms_ours')}</h4>
      <p>{terms.body}</p>
      {#if terms.extra}
        <h4>{t('comp_terms_extra')}</h4>
        <p>{terms.extra}</p>
      {/if}
    </div>
    <label class="check">
      <input type="checkbox" bind:checked={agreed} required />
      {t('comp_terms_accept')}
    </label>
  </fieldset>
{/if}

<style>
  .terms {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  .text {
    max-height: 14rem;
    overflow-y: auto;
    padding: var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  .text p {
    white-space: pre-wrap;
    margin-block: var(--space-2);
  }
  h4 {
    margin: 0;
    font-size: 1rem;
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
</style>
