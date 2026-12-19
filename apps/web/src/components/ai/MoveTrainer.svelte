<script lang="ts">
  // The movement trainer (docs/specs/ai-lab.md AI-7): the shared trainer screens with the phone's
  // own motion sensor as the way to make examples. Starts with two moves, wave and still; its
  // model also runs on a micro:bit V2 (rfa_ai.py), the same six numbers each half second.
  import Trainer from './Trainer.svelte';
  import MovePad from './MovePad.svelte';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const starter = [
    { id: 'c1', name: t('ai_move_wave'), picture: 'HAPPY' },
    { id: 'c2', name: t('ai_move_still'), picture: 'ASLEEP' }
  ];
</script>

<Trainer
  trainer="movement"
  {labels}
  {starter}
  programName={t('ai_move_program')}
  testHint={t('ai_move_to_test')}
>
  {#snippet source({ take, clear }: { take: (f: number[] | null) => void; clear: number })}
    <MovePad onmove={take} {clear} {labels} />
  {/snippet}
</Trainer>
