<script lang="ts">
  // Inventory IN-b3 (docs/specs/inventory.md IN-6, IN-13): reorder what is running low. A shopping
  // list with the catalogue's rand ranges (to print or share), and, while the kit store is open,
  // a basket of the store's kits that have those parts, added to the cart on this phone. Both come
  // from the list the page already has; nothing new is stored. Hidden while the organisation's
  // reorder sub-switch is off (inventory_reorder_on); offline, the shopping list still works.
  import type { AccountClient } from '../account/client';
  import { loadKits, readCart, writeCart } from '../store/cart';
  import type { Item } from '../inventory/inventory';
  import { addToCart, reorderBasket, shoppingList, shoppingText } from '../inventory/reorder';
  import { rand } from '../lab/wiring';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    org: string;
    items: Item[];
    partName: (id: string) => string;
    /** Catalogue part id → rand range for one. */
    prices: Record<string, [number, number]>;
    /** The kit store page is built on this site. */
    storeOn: boolean;
    offline: boolean;
  }
  let { client, labels, org, items, partName, prices, storeOn, offline }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, n: string | number) => t(key).replace('{n}', String(n));

  /** null: not known yet (or offline). */
  let on = $state<boolean | null>(null);
  let showList = $state(false);
  let busy = $state(false);
  let note = $state('');
  let added = $state(0);

  $effect(() => {
    if (!org || offline) return;
    void client
      .rpc<boolean>('inventory_reorder_on', { p_org: org })
      .then((v) => (on = v))
      .catch(() => (on = null));
  });

  const lines = $derived(shoppingList(items, partName, prices));
  const storage = () => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };

  async function share() {
    const text = `${t('inventory_shopping_title')}\n${shoppingText(lines, rand)}`;
    try {
      if (typeof navigator.share === 'function') await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        note = t('inventory_shopping_copied');
      }
    } catch {
      // Sharing cancelled: nothing to do.
    }
  }

  async function reorder() {
    busy = true;
    note = '';
    added = 0;
    try {
      const kits = await loadKits((input, init) => fetch(input, init));
      const basket = reorderBasket(items, kits);
      if (basket.kits.length === 0) {
        note = t('inventory_reorder_none');
        return;
      }
      writeCart(storage(), addToCart(readCart(storage()), basket.cart));
      added = basket.kits.length;
      if (basket.unmatched.length > 0) note = t('inventory_reorder_some');
    } catch {
      note = t('inventory_need_connection');
    } finally {
      busy = false;
    }
  }
</script>

{#if lines.length > 0 && on !== false}
  <div class="reorder" data-testid="inventory-reorder">
    <div class="row">
      <button type="button" aria-expanded={showList} onclick={() => (showList = !showList)}>
        {t('inventory_shopping_list')}
      </button>
      {#if storeOn && on === true && !offline}
        <button type="button" disabled={busy} onclick={() => void reorder()}>
          {t('inventory_reorder_button')}
        </button>
      {/if}
    </div>
    {#if added > 0}
      <p class="done">
        {fill('inventory_reorder_added', added)}
        <a href="/store/">{t('inventory_reorder_open_store')}</a>
      </p>
    {/if}
    {#if note}<p>{note}</p>{/if}
    {#if showList}
      <section class="list" data-testid="inventory-shopping">
        <h3>{t('inventory_shopping_title')}</h3>
        <ul>
          {#each lines as l (l.name)}
            <li>
              {l.buy} × {l.name}{#if l.zar}: {rand(l.zar)}{/if}
              <span class="muted">({fill('inventory_shopping_have', l.have)})</span>
            </li>
          {/each}
        </ul>
        <p class="muted">{t('inventory_shopping_prices')}</p>
        <div class="row">
          <button type="button" onclick={() => window.print()}>
            {t('inventory_shopping_print')}
          </button>
          <button type="button" onclick={() => void share()}>
            {t('inventory_shopping_share')}
          </button>
        </div>
      </section>
    {/if}
  </div>
{/if}

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin: 0.5rem 0;
  }
  .list ul {
    padding-left: 1.25rem;
  }
  .muted {
    color: var(--color-muted);
  }
  .done {
    font-weight: 700;
  }
</style>
