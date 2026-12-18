<script lang="ts">
  // The phone as the brain (docs/specs/ai-lab.md AI-14): for models a micro:bit can't run by
  // itself (drawing, words; later sound and camera), the phone keeps guessing and sends each new
  // guess to a micro:bit plugged in by USB, as "ai:<group>,<how sure>". The micro:bit's program
  // (from *Use it in code*) then runs its *when the AI sees* blocks. Only the group number and
  // how sure go to the micro:bit: no drawing, no words.
  import { canUseUsb, connect, guessLine, isConnected, sendGuess } from '../../ai/usb-link';

  interface Props {
    /** The group the phone sees now (best match, -1 for none) and how sure, 0–100. */
    index: number;
    sure: number;
    labels: Record<string, string>;
  }
  let { index, sure, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  const usable = canUseUsb();
  let on = $state(isConnected());
  let busy = $state(false);
  let problem = $state('');
  let last = '';

  async function start() {
    problem = '';
    busy = true;
    try {
      await connect();
      on = true;
    } catch {
      problem = t('ai_microbit_failed');
    }
    busy = false;
  }

  $effect(() => {
    const line = guessLine(index, sure);
    // Only changes go to the micro:bit, so a steady guess doesn't flood the cable.
    if (!on || line === last) return;
    last = line;
    void sendGuess(index, sure).then((ok) => {
      if (!ok) problem = t('ai_link_lost');
    });
  });
</script>

<section class="link" aria-labelledby="ai-link" data-testid="ai-guess-link">
  <h3 id="ai-link">{t('ai_link_title')}</h3>
  <p>{t('ai_link_about')}</p>
  {#if !usable}
    <p class="problem">{t('ai_microbit_no_usb')}</p>
  {:else if !on}
    <button type="button" class="secondary" onclick={start} disabled={busy}>
      {t('ai_microbit_connect')}
    </button>
  {:else}
    <p class="on" role="status">{t('ai_link_on')}</p>
  {/if}
  {#if problem}
    <p class="problem" role="alert">{problem}</p>
  {/if}
</section>

<style>
  .link {
    display: grid;
    gap: var(--space-2);
    justify-items: start;
    border-top: 1px solid var(--color-border);
    padding-top: var(--space-3);
  }
  h3 {
    margin: 0;
  }
  .secondary {
    min-height: var(--tap);
    padding: var(--space-2) var(--space-4);
    border: 2px solid var(--color-accent);
    border-radius: var(--radius);
    background: transparent;
    color: var(--color-text);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .on,
  .problem {
    font-weight: 600;
  }
</style>
