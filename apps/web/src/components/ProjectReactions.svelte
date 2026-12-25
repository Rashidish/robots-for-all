<script lang="ts">
  // Reactions under a community project, like WhatsApp (project library §4a, PL-6; PL-c1): tap
  // 🙂 (or press and hold the project's photos) for a row of 👍 ❤️ 💡 🤩 🛠️; one per person,
  // change it or tap it again to remove it. The bubble shows the emoji used and the total; tap it
  // for the count of each. Never who reacted, no comments, no messages.
  import { onMount } from 'svelte';
  import { whoEnters, type Entrant } from '../competitions/entrant';
  import {
    emojiOf,
    KINDS,
    type Kind,
    loadReactions,
    next,
    NONE,
    type Reactions,
    sendReaction,
    total,
    used
  } from '../projects/reactions';

  interface Props {
    project: string;
    t: (key: string, vars?: Record<string, string | number>) => string;
    /** Set by the page when someone presses and holds the project's photos. */
    picking?: boolean;
    /** MOD-g4ac: reactions switched on (site switch project_reactions); off, counts only. */
    reacting?: boolean;
  }
  let { project, t, picking = $bindable(false), reacting = true }: Props = $props();

  // Off, pressing and holding the photos opens nothing.
  $effect(() => {
    if (!reacting && picking) picking = false;
  });

  let who = $state<Entrant | null>(null);
  let reactions = $state<Reactions>(NONE);
  let showCounts = $state(false);
  let sending = $state(false);
  let note = $state('');

  let kinds = $derived(used(reactions));
  let sum = $derived(total(reactions));

  onMount(() => {
    void (async () => {
      who = await whoEnters();
      try {
        reactions = await loadReactions(fetch, who?.token ?? null, project);
      } catch {
        // No signal: the project still reads; reactions come back with the signal.
      }
    })();
  });

  function open() {
    note = '';
    if (!who) note = t('library_react_signin');
    else if (reactions.own) note = t('library_react_own');
    else if (!reactions.can_react) note = t('library_react_closed');
    else {
      picking = !picking;
      return;
    }
    picking = false;
  }

  async function choose(kind: Kind) {
    if (!who || sending) return;
    sending = true;
    note = '';
    const before = reactions;
    // Show it at once, like WhatsApp; the database's answer replaces it.
    const mine = next(reactions.mine, kind);
    const counts = { ...reactions.counts };
    if (reactions.mine) counts[reactions.mine] = Math.max(0, (counts[reactions.mine] ?? 1) - 1);
    if (mine) counts[mine] = (counts[mine] ?? 0) + 1;
    reactions = { ...reactions, counts, mine };
    picking = false;
    try {
      reactions = await sendReaction(fetch, who.token, project, kind);
    } catch (e) {
      reactions = before;
      note = t(
        e instanceof Error && e.message === 'busy' ? 'library_react_busy' : 'library_react_failed'
      );
    } finally {
      sending = false;
    }
  }
</script>

<div class="reactions no-print">
  {#if sum > 0}
    <button
      type="button"
      class="bubble"
      aria-expanded={showCounts}
      aria-label={t('library_react_counts', { n: sum })}
      onclick={() => (showCounts = !showCounts)}
    >
      <span aria-hidden="true">
        {kinds
          .slice(0, 3)
          .map((k) => k.emoji)
          .join('')}
      </span>
      <span>{sum}</span>
    </button>
  {/if}
  {#if reacting}
    <button
      type="button"
      class="add"
      aria-expanded={picking}
      aria-label={reactions.mine
        ? t('library_react_mine', { emoji: emojiOf(reactions.mine) })
        : t('library_react')}
      onclick={open}
    >
      {reactions.mine ? emojiOf(reactions.mine) : '🙂'}
    </button>
  {:else}
    <p class="note" data-testid="reactions-off">{t('library_react_off')}</p>
  {/if}
</div>
{#if picking && reacting}
  <div class="row no-print" role="group" aria-label={t('library_react')}>
    {#each KINDS as k (k.kind)}
      <button
        type="button"
        class:chosen={reactions.mine === k.kind}
        aria-pressed={reactions.mine === k.kind}
        aria-label={t(`library_react_${k.kind}`)}
        disabled={sending}
        onclick={() => choose(k.kind)}
      >
        {k.emoji}
      </button>
    {/each}
  </div>
{/if}
{#if showCounts && sum > 0}
  <ul class="counts no-print">
    {#each kinds as k (k.kind)}
      <li><span aria-hidden="true">{k.emoji}</span> {t(`library_react_${k.kind}`)}: {k.n}</li>
    {/each}
  </ul>
{/if}
{#if note}
  <p class="note no-print" role="status">{note}</p>
{/if}

<style>
  .reactions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin: var(--space-2) 0;
  }

  button {
    min-width: var(--tap);
    min-height: var(--tap);
    border: 1px solid var(--color-border);
    border-radius: 999px;
    background: var(--color-surface);
    color: var(--color-text);
    font: inherit;
    cursor: pointer;
  }

  .bubble {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    padding: 0 var(--space-3);
  }

  .add {
    font-size: 1.25rem;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    width: fit-content;
    max-width: 100%;
    padding: var(--space-1);
    border: 1px solid var(--color-border);
    border-radius: 999px;
    background: var(--color-surface);
  }

  .row button {
    border-color: transparent;
    font-size: 1.375rem;
  }

  .row .chosen {
    border-color: var(--color-accent);
    background: var(--color-surface-2);
  }

  .counts {
    margin: var(--space-1) 0;
    padding-left: var(--space-4);
    font-size: var(--text-sm);
  }

  .note {
    font-size: var(--text-sm);
  }
</style>
