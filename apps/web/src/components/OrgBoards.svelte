<script lang="ts">
  // Electronics lab EL-k2b1 (docs/specs/electronics-lab.md EL-40, migration 0220): the
  // organisation's admin sees its boards by a short label, model and dates, and marks one lost or
  // stolen, or found. A lost board seen again shows the date only. Hidden while the board register
  // is closed (the `board_register` legal switch); the database checks everything.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';

  interface Board {
    id: string;
    label: string;
    model: string;
    first_seen: string;
    last_seen: string;
    lost_at: string | null;
    seen_after_lost: string | null;
  }
  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
  }
  let { client, labels, orgId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const MODELS: Record<string, string> = {
    microbit: 'controller_microbit',
    pico: 'controller_pico',
    esp32: 'controller_esp'
  };

  let open = $state(false);
  let rows = $state<Board[] | null>(null);
  let error = $state('');
  let busy = $state(false);

  async function load() {
    try {
      rows = await client.rpc<Board[]>('org_boards', { p_org: orgId });
    } catch {
      error = t('account_error');
    }
  }
  onMount(async () => {
    try {
      open = await client.rpc<boolean>('board_register_open', {});
    } catch {
      open = false;
    }
    if (open) await load();
  });

  async function mark(b: Board, lost: boolean) {
    error = '';
    busy = true;
    try {
      await client.rpc('set_board_lost', { p_org: orgId, p_board: b.id, p_lost: lost });
      await load();
    } catch {
      error = t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

{#if open}
  <details class="boards" data-testid="org-boards">
    <summary>{t('account_boards_title')}</summary>
    <p class="muted">{t('account_boards_intro')}</p>
    {#if error}<p role="alert">{error}</p>{/if}
    {#if rows === null}
      <p>{t('module_list_loading')}</p>
    {:else if rows.length === 0}
      <p>{t('account_boards_none')}</p>
    {:else}
      <ul class="list">
        {#each rows as b (b.id)}
          <li class:lost={b.lost_at !== null}>
            <strong>{b.label}</strong>
            <span>{t(MODELS[b.model] ?? b.model)}</span>
            <span class="muted">{t('account_boards_last_seen').replace('{n}', b.last_seen)}</span>
            {#if b.lost_at !== null}
              <span>{t('account_boards_lost_since').replace('{n}', b.lost_at)}</span>
              {#if b.seen_after_lost !== null}
                <span class="warn" role="status">
                  {t('account_boards_seen_again').replace('{n}', b.seen_after_lost)}
                </span>
              {/if}
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => mark(b, false)}
              >
                {t('account_boards_found')}
              </button>
            {:else}
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => mark(b, true)}
              >
                {t('account_boards_mark_lost')}
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </details>
{/if}

<style>
  .list {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .list li {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
    align-items: center;
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--color-surface-2);
  }
  .muted {
    color: var(--color-muted);
  }
  .warn {
    font-weight: 700;
  }
</style>
