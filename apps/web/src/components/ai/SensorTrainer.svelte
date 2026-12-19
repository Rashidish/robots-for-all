<script lang="ts">
  // The sensors trainer (docs/specs/ai-lab.md AI-10): the shared trainer screens with a
  // micro:bit's light, temperature, loudness level (never a recording), magnet and buttons as
  // the way to make examples, for questions like day or night, too noisy, door open. Its model
  // runs on the micro:bit V2 by itself (rfa_ai.py), the same six numbers each half second.
  import Trainer from './Trainer.svelte';
  import MicrobitPad from './MicrobitPad.svelte';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const starter = [
    { id: 'c1', name: t('ai_sensors_day'), picture: 'HAPPY' },
    { id: 'c2', name: t('ai_sensors_night'), picture: 'ASLEEP' }
  ];
</script>

<Trainer
  trainer="sensors"
  {labels}
  {starter}
  programName={t('ai_sensors_program')}
  testHint={t('ai_sensors_to_test')}
>
  {#snippet source({ take, clear }: { take: (f: number[] | null) => void; clear: number })}
    <MicrobitPad kind="sensors" onfeatures={take} {clear} {labels} />
  {/snippet}
</Trainer>
