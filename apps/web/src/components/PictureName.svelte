<script lang="ts">
  // A Junior learner's picture name (access AP-12, AP-c2): two pictures and four number tiles,
  // shown to their parent or teacher, who can choose the two pictures with the child. The numbers
  // stay unless that name is taken (set_picture_name, migration 0398).
  import type { AccountClient } from '../account/client';
  import { NAME_PICTURES, pictureNameParts } from '../learner/sessions';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    learner: string;
    name: string;
  }
  let { client, labels, learner, name }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  // A copy of the prop, updated when the pictures are chosen here.
  let current = $derived(name);
  const parts = $derived(pictureNameParts(current));
  let choosing = $state(false);
  let picked = $state<string[]>([]);
  let busy = $state(false);
  let message = $state('');

  const pick = async (id: string) => {
    picked = [...picked, id];
    if (picked.length < 2) return;
    busy = true;
    message = '';
    try {
      current = await client.rpc<string>('set_picture_name', {
        p_learner: learner,
        p_first: picked[0],
        p_second: picked[1]
      });
      choosing = false;
      message = t('signin_picture_saved');
    } catch {
      message = t('signin_picture_error');
    } finally {
      busy = false;
      picked = [];
    }
  };
</script>

<div class="picture-name">
  {#if parts}
    <p>
      {t('signin_picture_name')}
      <span
        class="name"
        role="img"
        aria-label={`${t(`learner_name_pic_${parts.first.id}`)} ${t(`learner_name_pic_${parts.second.id}`)} ${parts.digits}`}
      >
        {parts.first.emoji}{parts.second.emoji}
        {parts.digits}
      </span>
    </p>
  {/if}
  {#if choosing}
    <p class="muted">{t('signin_picture_pick_two')}</p>
    <div class="grid" role="group" aria-label={t('signin_picture_choose')}>
      {#each NAME_PICTURES as p (p.id)}
        <button
          type="button"
          class="pic"
          class:on={picked.includes(p.id)}
          disabled={busy}
          aria-label={t(`learner_name_pic_${p.id}`)}
          onclick={() => pick(p.id)}
        >
          <span aria-hidden="true">{p.emoji}</span>
        </button>
      {/each}
    </div>
    <button
      type="button"
      class="plain"
      onclick={() => {
        choosing = false;
        picked = [];
      }}
    >
      {t('signin_picture_cancel')}
    </button>
  {:else}
    <button
      type="button"
      class="plain"
      onclick={() => {
        message = '';
        choosing = true;
      }}
    >
      {t('signin_picture_choose')}
    </button>
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</div>

<style>
  .name {
    font-size: 1.4rem;
    font-weight: 700;
    white-space: nowrap;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 3.5rem));
    gap: var(--space-2);
  }
  .pic {
    min-block-size: 48px;
    font-size: 1.8rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface);
    cursor: pointer;
  }
  .pic.on {
    border: 3px solid var(--color-text);
  }
</style>
