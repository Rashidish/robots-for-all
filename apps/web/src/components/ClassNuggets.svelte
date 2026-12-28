<script lang="ts">
  // Where my class is stuck (nuggets NG-6, NG-d2): per Nugget, how many of the class tried and
  // finished, the median tries and the goal most often not reached yet. Counts only, never a
  // learner's name; "fewer than 10" for a Nugget fewer than 10 of the class tried. The figures
  // come from nuggets_class_stuck (migration 0536), the titles and goals from the site.
  import type { AccountClient } from '../account/client';
  import { readClassNuggets, stuckItems, type StuckItem, type StuckRow } from '../nuggets/stuck';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
  }
  let { client, labels, classId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let items = $state<StuckItem[] | null>(null);
  let message = $state('');
  let loaded = false;

  async function load() {
    if (loaded) return;
    loaded = true;
    message = '';
    try {
      const res = await fetch('/nuggets-class.json');
      const nuggets = res.ok ? readClassNuggets(await res.json()) : [];
      const rows = await client.rpc<StuckRow[]>('nuggets_class_stuck', { p_class: classId });
      items = stuckItems(nuggets, rows);
    } catch {
      loaded = false;
      message = t('account_error');
    }
  }
</script>

<details
  class="class-nuggets"
  data-testid="class-nuggets"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && load()}
>
  <summary>{t('nuggets_stuck_title')}</summary>
  <p class="muted">{t('nuggets_stuck_about')}</p>
  {#if items && items.length === 0}
    <p class="muted" data-testid="class-nuggets-none">{t('nuggets_stuck_none')}</p>
  {:else if items}
    <ul>
      {#each items as item (item.id)}
        <li data-testid="class-nugget" data-nugget={item.id}>
          <strong>{item.title}</strong>
          {#if item.small}
            <p class="muted" data-testid="class-nugget-small">{t('nuggets_stuck_fewer')}</p>
          {:else}
            <dl>
              <div>
                <dt>{t('nuggets_stuck_tried')}</dt>
                <dd>{item.tried}</dd>
              </div>
              <div>
                <dt>{t('nuggets_stuck_finished')}</dt>
                <dd>{item.finished}</dd>
              </div>
              <div>
                <dt>{t('nuggets_stuck_median')}</dt>
                <dd>{item.median}</dd>
              </div>
            </dl>
            <p data-testid="class-nugget-stuck">
              {item.stuckAt === null
                ? t('nuggets_stuck_all')
                : t('nuggets_stuck_at').replace('{goal}', item.stuckAt)}
            </p>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  ul {
    list-style: none;
    padding: 0;
    display: grid;
    gap: var(--space-3);
  }
  li {
    border-left: 4px solid var(--color-accent, currentColor);
    padding-left: var(--space-2);
  }
  dl {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-3);
    margin: var(--space-1) 0;
  }
  dl div {
    display: flex;
    gap: var(--space-1);
  }
  dt::after {
    content: ':';
  }
  dd {
    margin: 0;
    font-weight: 700;
  }
  p {
    margin: var(--space-1) 0 0;
  }
</style>
