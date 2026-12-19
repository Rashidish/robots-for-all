<script lang="ts">
  // The movement trainer (docs/specs/ai-lab.md AI-7): the shared trainer screens with the phone's
  // own motion sensor, or a micro:bit over USB, as the way to make examples. Starts with two
  // moves, wave and still; its model also runs on a micro:bit V2 (rfa_ai.py), the same six
  // numbers each half second, whichever sensor the examples came from.
  import Trainer from './Trainer.svelte';
  import MovePad from './MovePad.svelte';
  import MicrobitPad from './MicrobitPad.svelte';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const starter = [
    { id: 'c1', name: t('ai_move_wave'), picture: 'HAPPY' },
    { id: 'c2', name: t('ai_move_still'), picture: 'ASLEEP' }
  ];
  let from = $state<'phone' | 'microbit'>('phone');
</script>

<fieldset class="from">
  <legend>{t('ai_move_from')}</legend>
  <label><input type="radio" value="phone" bind:group={from} /> {t('ai_move_from_phone')}</label>
  <label>
    <input type="radio" value="microbit" bind:group={from} />
    {t('ai_move_from_microbit')}
  </label>
</fieldset>

<Trainer
  trainer="movement"
  {labels}
  {starter}
  programName={t('ai_move_program')}
  testHint={t('ai_move_to_test')}
>
  {#snippet source({ take, clear }: { take: (f: number[] | null) => void; clear: number })}
    {#if from === 'phone'}
      <MovePad onmove={take} {clear} {labels} />
    {:else}
      <MicrobitPad kind="movement" onfeatures={take} {clear} {labels} />
    {/if}
  {/snippet}
</Trainer>

<style>
  .from {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin: 0 0 var(--space-3);
  }
  .from label {
    min-height: var(--tap);
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
</style>
