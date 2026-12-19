<script lang="ts">
  // The word trainer and the scam detector (docs/specs/ai-lab.md AI-9): the shared trainer
  // screens with a message box as the way to make examples. Starts with two groups, scam and
  // safe, and example messages to pick from; learners can rename them (happy and sad, …).
  // Word models need the phone: a micro:bit can't read messages.
  import Trainer from './Trainer.svelte';
  import WordPad from './WordPad.svelte';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const starter = [
    { id: 'c1', name: t('ai_words_scam'), picture: 'NO' },
    { id: 'c2', name: t('ai_words_safe'), picture: 'YES' }
  ];
  const examples = Object.keys(labels).filter((k) => k.startsWith('ai_words_example_'));
</script>

<Trainer
  trainer="words"
  {labels}
  {starter}
  programName={t('ai_words_program')}
  testHint={t('ai_words_to_test')}
  startSure={55}
>
  {#snippet source({ take, clear }: { take: (f: number[] | null) => void; clear: number })}
    <WordPad onwords={take} {clear} {labels} {examples} />
  {/snippet}
</Trainer>
