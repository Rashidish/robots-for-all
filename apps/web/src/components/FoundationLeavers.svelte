<script lang="ts">
  // Foundations FO-45a (migration 0194): who left the foundation's classes in the last 30 days, by
  // nickname only, for its admins (its data protection officer among them). Their own profiles
  // stay with Robots For All; nothing else about them is kept for the foundation (FO-47).
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    org: string;
  }
  let { client, labels, org }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Leaver {
    nickname: string;
    reason: 'left' | 'agreement_end';
    left_at: string;
  }
  let rows = $state<Leaver[] | null>(null);
  let error = $state('');

  onMount(async () => {
    try {
      rows = await client.rpc<Leaver[]>('foundation_leavers', { p_org: org });
    } catch {
      error = t('account_error');
    }
  });
</script>

<details>
  <summary>{t('foundation_leavers_title')}</summary>
  <p class="muted">{t('foundation_leavers_intro')}</p>
  {#if error}
    <p role="alert">{error}</p>
  {:else if rows && rows.length === 0}
    <p>{t('foundation_leavers_none')}</p>
  {:else if rows}
    <ul>
      {#each rows as r, i (i)}
        <li>
          {r.nickname} · {t(`foundation_leavers_${r.reason}`)} · {new Date(
            r.left_at
          ).toLocaleDateString()}
        </li>
      {/each}
    </ul>
  {/if}
</details>

<style>
  .muted {
    color: var(--color-muted);
  }
</style>
