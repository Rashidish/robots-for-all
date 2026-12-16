<script lang="ts">
  // Lesson readiness (docs/specs/inventory.md IN-9; IN-c3): "You have enough for N learners" and
  // what is short for a class, from an inventory already kept on this phone. No request is made.
  import { readiness, type ReadyNeed, type Stock } from '../inventory/ready';

  interface Source {
    id: string;
    name: string;
    stock: Stock;
  }
  interface Props {
    needs: ReadyNeed[];
    sources: Source[];
    labels: Record<string, string>;
  }
  const { needs, sources, labels }: Props = $props();

  const t = (key: string, vars: Record<string, string | number> = {}) =>
    (labels[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));

  let source = $state(sources[0]?.id ?? '');
  // Text inputs with a numeric keyboard: a cleared box is read as nothing, not as an error.
  let learners = $state('30');
  let groupSize = $state('4');
  const num = (s: string, fallback: number, most: number) => {
    const n = Number.parseInt(s, 10);
    return Number.isFinite(n) && n > 0 ? Math.min(n, most) : fallback;
  };
  const n = $derived(num(learners, 0, 500));
  const size = $derived(num(groupSize, 4, 10));
  const stock = $derived(sources.find((s) => s.id === source)?.stock ?? new Map());
  const r = $derived(readiness(needs, stock, n, size));
</script>

<h3>{t('ready_title')}</h3>
{#if sources.length > 1}
  <label class="field">
    {t('ready_source')}
    <select bind:value={source}>
      {#each sources as s (s.id)}
        <option value={s.id}>{s.name}</option>
      {/each}
    </select>
  </label>
{/if}
<div class="sizes">
  <label class="field">
    {t('ready_learners')}
    <input type="text" inputmode="numeric" pattern="[0-9]*" bind:value={learners} />
  </label>
  <label class="field">
    {t('ready_group')}
    <input type="text" inputmode="numeric" pattern="[0-9]*" bind:value={groupSize} />
  </label>
</div>
<p class="enough" role="status">
  <strong>
    {r.enough === null
      ? t('ready_enough_all')
      : r.enough === 0
        ? t('ready_enough_none')
        : t('ready_enough', { n: r.enough })}
  </strong>
</p>
{#if n > 0}
  {#if r.short.length > 0}
    <p>{t('ready_short', { n })}</p>
    <ul>
      {#each r.short as s (s.part)}
        <li>
          {t('ready_short_line', { more: s.more, item: s.item, have: s.have })}
          {#if s.substitute}
            <span class="muted">{t('ready_stand_in', { substitute: s.substitute })}</span>
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p>{t('ready_nothing_short', { n })}</p>
  {/if}
{/if}
{#if r.notCounted.length > 0}
  <p class="muted">{t('ready_not_counted', { items: r.notCounted.join(', ') })}</p>
{/if}
<p class="muted">
  {t('ready_seen')}
  <a href="/inventory/">{t('ready_update')}</a>
</p>

<style>
  .sizes {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin-block: 0.5rem;
  }
  .sizes input {
    width: 6rem;
  }
  select {
    max-width: 100%;
  }
  .muted {
    color: var(--color-muted);
  }
</style>
