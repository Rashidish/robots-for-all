<script lang="ts">
  // Report a community project (project library §4b, PL-9, PL-21; PL-c2): any signed-in adult
  // (parents included) picks what is wrong; the project is hidden at once and checked again by
  // the AI judge under the strict rules, and three reports keep it hidden. Who reported is never
  // kept. Learners are told to tell a teacher or a parent instead.
  import { onMount } from 'svelte';
  import { whoEnters, type Entrant } from '../competitions/entrant';
  import { projectKey } from '../projects/library';

  interface Props {
    project: string;
    t: (key: string, vars?: Record<string, string | number>) => string;
  }
  let { project, t }: Props = $props();

  const REASONS = ['person', 'name', 'unsafe', 'copied', 'unkind', 'other'] as const;

  let who = $state<Entrant | null>(null);
  let open = $state(false);
  let reason = $state('');
  let sending = $state(false);
  let done = $state(false);
  let failed = $state(false);

  onMount(() => {
    void whoEnters().then((w) => (who = w));
  });

  async function send(e: SubmitEvent) {
    e.preventDefault();
    if (!who || !reason || sending) return;
    sending = true;
    failed = false;
    try {
      const res = await fetch('/db/rest/v1/rpc/library_report', {
        method: 'POST',
        headers: { authorization: `Bearer ${who.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_project: project, p_reason: reason })
      });
      if (!res.ok) throw new Error(`report ${res.status}`);
      done = true;
      try {
        // Not kept on this phone any more: it is hidden while it is checked again.
        window.localStorage.removeItem(projectKey(project));
      } catch {
        // Nothing kept.
      }
    } catch {
      failed = true;
    } finally {
      sending = false;
    }
  }
</script>

<section class="report no-print" aria-labelledby="report-heading">
  <h2 id="report-heading">{t('library_report_title')}</h2>
  {#if done}
    <p role="status">{t('library_report_done')}</p>
  {:else if who?.owner.startsWith('learner:')}
    <p>{t('library_report_learner')}</p>
  {:else if !who}
    <p>{t('library_report_signin')}</p>
  {:else if !open}
    <button type="button" class="open" onclick={() => (open = true)}>
      {t('library_report_button')}
    </button>
  {:else}
    <form onsubmit={send}>
      <fieldset>
        <legend>{t('library_report_why')}</legend>
        {#each REASONS as r (r)}
          <label>
            <input type="radio" name="reason" value={r} bind:group={reason} />
            {t(`library_report_${r}`)}
          </label>
        {/each}
      </fieldset>
      <p class="hint">{t('library_report_hint')}</p>
      <button type="submit" disabled={!reason || sending}>{t('library_report_send')}</button>
      <button type="button" class="secondary" onclick={() => (open = false)}>
        {t('library_report_cancel')}
      </button>
      {#if failed}
        <p role="alert">{t('library_report_failed')}</p>
      {/if}
    </form>
  {/if}
</section>

<style>
  .report {
    margin-top: var(--space-6);
    padding-top: var(--space-4);
    border-top: 1px solid var(--color-border);
    min-width: 0;
  }

  h2 {
    font-size: 1rem;
  }

  fieldset {
    min-width: 0;
    margin: 0 0 var(--space-3);
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: var(--space-2);
    font-weight: 600;
  }

  label {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--tap);
  }

  input[type='radio'] {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
  }

  button {
    min-height: var(--tap);
    padding: 0 var(--space-4);
    border: 2px solid var(--color-accent);
    border-radius: var(--radius);
    background: var(--color-accent);
    color: var(--color-on-accent);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .open,
  .secondary {
    background: var(--color-surface);
    color: var(--color-text);
  }

  .hint {
    font-size: var(--text-sm);
  }
</style>
