<script lang="ts">
  // The sound trainer (docs/specs/ai-lab.md AI-12): the shared trainer screens with the
  // microphone as the way to make examples. Starts with *clap* and *knock*. Behind the
  // `ai_lab_sound` legal switch and module: the database says first whether this person may open
  // it (ai_sound_check, migration 0318), and the page explains why not in plain words. Its
  // model is too big for a micro:bit, so the phone is the brain (AI-14).
  import { onMount } from 'svelte';
  import Trainer from './Trainer.svelte';
  import SoundPad from './SoundPad.svelte';
  import { browserAsker } from '../../helper/client';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const starter = [
    { id: 'c1', name: t('ai_sound_clap'), picture: 'SURPRISED' },
    { id: 'c2', name: t('ai_sound_knock'), picture: 'HOUSE' }
  ];
  /** undefined while asking; null when the trainer may open; else why not. */
  let why = $state<string | null | undefined>(undefined);

  onMount(async () => {
    try {
      // The child signed in on this phone now, else the signed-in adult, else nobody.
      const asker = await browserAsker().catch(() => null);
      const res = await fetch('/db/rest/v1/rpc/ai_sound_check', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(asker ? { authorization: `Bearer ${asker.token}` } : {})
        },
        body: '{}'
      });
      if (!res.ok) throw new Error(String(res.status));
      why = (await res.json()) as string | null;
    } catch {
      // Offline or the database is down: the server decides, so stay closed and say so.
      why = 'offline';
    }
  });

  const WHY = ['switch', 'sign_in', 'module', 'teacher', 'consent', 'offline'];
</script>

{#if why === undefined}
  <p class="muted">{t('ai_loading')}</p>
{:else if why === null}
  <p class="muted small">{t('ai_sound_private')}</p>
  <Trainer
    trainer="sound"
    {labels}
    {starter}
    programName={t('ai_sound_program')}
    testHint={t('ai_sound_to_test')}
  >
    {#snippet source({ take, clear }: { take: (f: number[] | null) => void; clear: number })}
      <SoundPad onsound={take} {clear} {labels} />
    {/snippet}
  </Trainer>
{:else}
  <p class="closed" role="status" data-testid="ai-sound-closed">
    {t(`ai_sound_why_${WHY.includes(why) ? why : 'switch'}`)}
  </p>
  {#if why === 'sign_in'}
    <p>
      <a href="/account/">{t('ai_sound_sign_in_adult')}</a> ·
      <a href="/class/">{t('ai_sound_sign_in_learner')}</a>
    </p>
  {/if}
{/if}

<style>
  .closed {
    font-weight: 600;
  }
  .small {
    font-size: 0.9rem;
  }
</style>
