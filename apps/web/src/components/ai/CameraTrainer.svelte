<script lang="ts">
  // The camera trainer (docs/specs/ai-lab.md AI-13): the shared trainer screens with the camera
  // as the way to make examples, things only (faces are refused). Starts with *can* and *bottle*.
  // Behind the `ai_lab_camera` legal switch and module: the database says first whether this
  // person may open it (ai_camera_check, migration 0321), and the page explains why not in plain
  // words. The camera is on the phone, so the phone is the brain (AI-14).
  import { onMount } from 'svelte';
  import Trainer from './Trainer.svelte';
  import CameraPad from './CameraPad.svelte';
  import { browserAsker } from '../../helper/client';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const starter = [
    { id: 'c1', name: t('ai_camera_can'), picture: 'SQUARE' },
    { id: 'c2', name: t('ai_camera_bottle'), picture: 'TRIANGLE' }
  ];
  /** undefined while asking; null when the trainer may open; else why not. */
  let why = $state<string | null | undefined>(undefined);

  onMount(async () => {
    try {
      // The child signed in on this phone now, else the signed-in adult, else nobody.
      const asker = await browserAsker().catch(() => null);
      const res = await fetch('/db/rest/v1/rpc/ai_camera_check', {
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
  <p class="muted small">{t('ai_camera_private')}</p>
  <Trainer
    trainer="camera"
    {labels}
    {starter}
    programName={t('ai_camera_program')}
    testHint={t('ai_camera_to_test')}
  >
    {#snippet source({ take, clear }: { take: (f: number[] | null) => void; clear: number })}
      <CameraPad onpicture={take} {clear} {labels} />
    {/snippet}
  </Trainer>
{:else}
  <p class="closed" role="status" data-testid="ai-camera-closed">
    {t(`ai_camera_why_${WHY.includes(why) ? why : 'switch'}`)}
  </p>
  {#if why === 'sign_in'}
    <p>
      <a href="/account/">{t('ai_camera_sign_in_adult')}</a> ·
      <a href="/class/">{t('ai_camera_sign_in_learner')}</a>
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
