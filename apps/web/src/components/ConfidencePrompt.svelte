<script lang="ts">
  // The teacher confidence check (impact reporting IR-5, §4.4): two questions, 1 to 5, offered to
  // teachers and coaches at the start and end of each term. The database decides when one is due
  // (never more than twice a term); "Not now" counts as that time's answer, so it isn't asked again.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
  }
  let { client, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  const LEVELS = [1, 2, 3, 4, 5] as const;
  let due = $state<string | null>(null);
  let teaching = $state<number | null>(null);
  let caps = $state<number | null>(null);
  let busy = $state(false);
  let message = $state('');
  let error = $state('');

  onMount(async () => {
    try {
      const v = await client.rpc<string | null>('confidence_due');
      due = v === 'start' || v === 'end' ? v : null;
    } catch {
      // Older database or offline: nothing to ask.
    }
  });

  async function answer(both: boolean) {
    if (!due || (both && (teaching === null || caps === null))) return;
    busy = true;
    error = '';
    try {
      await client.rpc('answer_confidence', {
        p_moment: due,
        p_teaching: both ? teaching : null,
        p_caps: both ? caps : null
      });
      due = null;
      message = both ? t('confidence_thanks') : '';
    } catch {
      error = t('confidence_error');
    } finally {
      busy = false;
    }
  }
</script>

{#if due}
  <section class="confidence" aria-labelledby="confidence-title">
    <h2 id="confidence-title">{t('confidence_title')}</h2>
    <p>{t('confidence_intro')}</p>
    <form
      onsubmit={(e) => {
        e.preventDefault();
        void answer(true);
      }}
    >
      {#each [{ key: 'confidence_teaching', id: 'teaching' }, { key: 'confidence_caps', id: 'caps' }] as q (q.id)}
        <fieldset>
          <legend>{t(q.key)}</legend>
          <div class="levels">
            {#each LEVELS as n (n)}
              <label>
                {#if q.id === 'teaching'}
                  <input
                    type="radio"
                    name="confidence-teaching"
                    value={n}
                    bind:group={teaching}
                    required
                  />
                {:else}
                  <input type="radio" name="confidence-caps" value={n} bind:group={caps} required />
                {/if}
                {n}
              </label>
            {/each}
          </div>
        </fieldset>
      {/each}
      <div class="buttons">
        <button class="button" type="submit" disabled={busy}>{t('confidence_send')}</button>
        <button type="button" class="plain" disabled={busy} onclick={() => void answer(false)}>
          {t('confidence_not_now')}
        </button>
      </div>
    </form>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
{/if}
{#if message}<p class="message" role="status">{message}</p>{/if}

<style>
  .confidence {
    padding: var(--space-3) var(--space-4);
    border-inline-start: 6px solid var(--color-accent);
    background: var(--color-surface);
    border-radius: var(--radius);
    margin-block: var(--space-3);
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 0 0 var(--space-3);
  }
  legend {
    font-weight: 700;
  }
  .levels {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .levels label {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    min-height: 44px;
    min-width: 44px;
  }
  .levels input {
    width: 1.5rem;
    height: 1.5rem;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    align-items: center;
  }
</style>
