<script lang="ts">
  // Event builder EV-f part 3d: the organiser's own extra terms for its event, added to Robots For
  // All's event terms. Set while the event is a draft (the database refuses later); every adult who
  // registers a team accepts both.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import { loadTerms } from '../competitions/terms';

  interface Props {
    id: string;
    status: string;
    labels: Record<string, string>;
    client: AccountClient;
  }
  let { id, status, labels, client }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let text = $state('');
  let saved = $state('');
  let busy = $state(false);
  let error = $state('');
  let message = $state('');

  onMount(() => {
    loadTerms(client, id)
      .then((x) => {
        saved = x?.extra ?? '';
        text = saved;
      })
      .catch(() => (error = t('comp_error')));
  });

  async function save(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    message = '';
    try {
      await client.rpc('set_competition_extra_terms', { p_id: id, p_text: text.trim() || null });
      saved = text.trim();
      message = t('comp_saved');
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }
</script>

<details class="extra-terms">
  <summary>{t('comp_terms_extra_title')}</summary>
  <p class="muted">{t('comp_terms_extra_intro')}</p>
  {#if status === 'draft'}
    <form onsubmit={save}>
      <label for={`extra-terms-${id}`}>{t('comp_terms_extra')}</label>
      <textarea id={`extra-terms-${id}`} rows="6" maxlength="5000" bind:value={text}></textarea>
      <button type="submit" disabled={busy || text.trim() === saved}>
        {t('comp_terms_extra_save')}
      </button>
    </form>
  {:else if saved}
    <p class="text">{saved}</p>
  {:else}
    <p class="muted">{t('comp_terms_extra_none')}</p>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  .extra-terms {
    margin-block: var(--space-2);
  }
  form {
    display: grid;
    gap: var(--space-2);
    max-width: 28rem;
  }
  textarea {
    font: inherit;
    padding: 0.6rem;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  button {
    min-height: 44px;
  }
  .text {
    white-space: pre-wrap;
  }
</style>
