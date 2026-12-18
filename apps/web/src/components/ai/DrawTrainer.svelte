<script lang="ts">
  // The drawing trainer (docs/specs/ai-lab.md AI-8): the shared trainer screens with a drawing
  // pad as the way to make examples. Starts with two groups, circle and zig-zag.
  import Trainer from './Trainer.svelte';
  import DrawPad from './DrawPad.svelte';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const starter = [
    { id: 'c1', name: t('ai_draw_circle'), picture: 'TARGET' },
    { id: 'c2', name: t('ai_draw_zigzag'), picture: 'ARROW_E' }
  ];
</script>

<Trainer trainer="drawing" {labels} {starter} programName={t('ai_draw_program')}>
  {#snippet source({ take, clear }: { take: (f: number[] | null) => void; clear: number })}
    <DrawPad ondraw={take} {clear} label={t('ai_draw_area')} clearLabel={t('ai_clear_drawing')} />
  {/snippet}
</Trainer>
