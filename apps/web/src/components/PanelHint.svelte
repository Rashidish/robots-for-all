<script lang="ts" module>
  import { getContext, setContext } from 'svelte';
  import type { PageGuide } from '../../../../packages/ui/src/guide';
  import type { GuideVoice } from '../guides/read-aloud';

  /** What a tool shares with its panels' hints (guides spec GD-5). */
  export interface HintContext {
    readonly on: boolean;
    readonly guides: readonly PageGuide[];
    readonly stage: number;
    readonly words: Readonly<Record<string, string>>;
    /** Read aloud for the hint's line (GD-6); null when voice is off. */
    readonly voice?: GuideVoice | null;
    /** Start a task's walkthrough (Show me). */
    show: (id: string) => void;
  }

  const KEY = Symbol('rfa-guide-hints');
  export const setHints = (context: HintContext) => setContext(KEY, context);
  export const getHints = () => getContext<HintContext | undefined>(KEY);
</script>

<script lang="ts">
  // The small ? on a tool's panel (guides spec GD-5): one line, then Show me opens the matching
  // How do I…? walkthrough. With `show`, only a Show me for that task (an empty-state hint). Nothing shows when the hints switch is off, the guide isn't on this
  // site, or its task is beyond the learner's stage (GD-7).
  import { hintAt, tasksAt } from '../../../../packages/ui/src/guide';
  import GuideSpeak from './GuideSpeak.svelte';

  interface Props {
    /** The panel's `data-guide` id, as named in a guide's `hint.at`. */
    at?: string;
    /** A task id: just its Show me, e.g. under "Nothing on the board yet". */
    show?: string;
  }
  let { at = '', show }: Props = $props();
  const hints = getHints();
  const task = $derived(hints?.on && at ? hintAt(hints.guides, at, hints.stage) : undefined);
  const shown = $derived(
    hints?.on && show ? tasksAt(hints.guides, hints.stage).find((g) => g.id === show) : undefined
  );
  let open = $state(false);
  const say = (key: string) => hints?.words[key] ?? key;
</script>

{#if shown}
  <button type="button" class="show" onclick={() => hints?.show(shown.id)}>
    {say('guide_show_me')}
  </button>
{:else if task?.hint}
  <span class="hint">
    <button
      type="button"
      class="q"
      aria-expanded={open}
      aria-label={say('guide_hint')}
      aria-describedby={`guide-hint-${at}`}
      onclick={() => (open = !open)}
    >
      ?
    </button>
    <span id={`guide-hint-${at}`} hidden>{task.title}</span>
    {#if open}
      <span class="line">
        {task.hint.say}
        <button
          type="button"
          class="show"
          onclick={() => {
            open = false;
            hints?.show(task.id);
          }}
        >
          {say('guide_show_me')}
        </button>
        <GuideSpeak text={task.hint.say} voice={hints?.voice ?? null} words={hints?.words ?? {}} />
      </span>
    {/if}
  </span>
{/if}

<style>
  .hint {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.95rem;
    font-weight: normal;
  }
  .q {
    min-width: 2.25rem;
    min-height: 2.25rem;
    border-radius: 50%;
    border: 2px solid var(--color-accent);
    background: var(--color-surface);
    color: var(--color-accent);
    font-weight: bold;
    cursor: pointer;
  }
  .q[aria-expanded='true'] {
    background: var(--color-accent);
    color: var(--color-on-accent);
  }
  .line {
    max-width: 100%;
  }
  .show {
    min-height: 2.75rem;
    padding: 0 0.75rem;
    border-radius: 0.5rem;
    border: none;
    background: var(--color-accent);
    color: var(--color-on-accent);
    font-weight: bold;
    cursor: pointer;
  }
</style>
