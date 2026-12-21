<script lang="ts">
  // Inventory IN-b1 (docs/specs/inventory.md IN-2, IN-14; migration 0339): the organisation's
  // boards by code, with the class they were last used in (never a learner) and their status. The
  // admin marks a board spare or back in use; reporting one lost, stolen or broken stays on the
  // Boards list of Your account (EL-43). Shown only while the board register is open; needs a
  // connection (nothing about boards is kept on the phone).
  import type { AccountClient } from '../account/client';

  interface Board {
    id: string;
    code: string;
    model: 'microbit' | 'pico' | 'esp32';
    first_seen: string;
    last_seen: string;
    class_name: string | null;
    status: 'in_use' | 'spare' | 'lost' | 'stolen' | 'broken';
    may_change: boolean;
  }
  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    org: string;
    offline: boolean;
  }
  let { client, labels, org, offline }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let rows = $state<Board[]>([]);
  let busy = $state(false);
  let failed = $state(false);

  async function load(id: string) {
    try {
      rows = await client.rpc<Board[]>('inventory_boards', { p_org: id });
      failed = false;
    } catch {
      rows = [];
    }
  }
  $effect(() => {
    if (org && !offline) void load(org);
  });

  async function spare(b: Board, yes: boolean) {
    busy = true;
    failed = false;
    try {
      await client.rpc('inventory_board_spare', { p_org: org, p_board: b.id, p_spare: yes });
      await load(org);
    } catch {
      failed = true;
    } finally {
      busy = false;
    }
  }
  const counts = $derived(
    rows.reduce<Record<string, number>>((acc, b) => {
      acc[b.status] = (acc[b.status] ?? 0) + 1;
      return acc;
    }, {})
  );
</script>

{#if rows.length > 0}
  <section class="boards" data-testid="inventory-boards">
    <h2>{t('inventory_boards_title')}</h2>
    <p class="muted">{t('inventory_boards_intro')}</p>
    <p data-testid="inventory-boards-counts">
      {['in_use', 'spare', 'broken', 'lost', 'stolen']
        .filter((s) => counts[s])
        .map((s) => `${t(`inventory_board_status_${s}`)}: ${String(counts[s])}`)
        .join(' · ')}
    </p>
    {#if failed}<p class="problem" role="alert">{t('inventory_save_failed')}</p>{/if}
    <ul class="items">
      {#each rows as b (b.id)}
        <li>
          <div class="top">
            <span class="name">{b.code}</span>
            <span class="status status-{b.status}">{t(`inventory_board_status_${b.status}`)}</span>
          </div>
          <p class="muted">
            {t(`inventory_board_model_${b.model.replace(/\d/g, '')}`)}
            {#if b.class_name}· {t('inventory_board_last_class').replace('{n}', b.class_name)}{/if}
            · {t('inventory_board_last_seen').replace('{n}', b.last_seen)}
          </p>
          {#if b.may_change && (b.status === 'in_use' || b.status === 'spare')}
            <button
              type="button"
              disabled={busy}
              onclick={() => void spare(b, b.status === 'in_use')}
            >
              {t(
                b.status === 'in_use' ? 'inventory_board_make_spare' : 'inventory_board_make_in_use'
              )}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .items {
    list-style: none;
    padding: 0;
  }
  .items li {
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    padding: 0.5rem 0.75rem;
    margin: 0.5rem 0;
    background: var(--color-surface);
  }
  .top {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .name {
    font-weight: 600;
    letter-spacing: 0.05em;
  }
  .status {
    font-weight: 700;
  }
  .status-lost,
  .status-stolen,
  .status-broken,
  .problem {
    color: var(--color-error);
  }
  .muted {
    color: var(--color-muted);
  }
  p {
    margin: 0.25rem 0;
  }
</style>
