<script lang="ts">
  // Impact reporting IR-7b2b2b1 (IR-35): where the foundation's members are, by its centres'
  // suburbs, for one month. Counts only: suburbs under 10 are merged into "other", and "other" under
  // 10 shows as "fewer than 10". IR-7b2b2b2: *Show on the map* draws the province outlines and a
  // point at the centre of each suburb with a figure; the places table loads only then.
  import { AccountError, type AccountClient } from '../account/client';
  import type { FoundationMap } from '../foundation/place-map';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    org: string;
  }
  let { client, labels, org }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Cell {
    cell: { region: string | null; city: string | null; suburb: string | null };
    value: number | null;
    suppressed: boolean;
  }

  const now = new Date();
  const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  let month = $state(last.toISOString().slice(0, 7));
  let cells = $state<Cell[] | null>(null);
  let busy = $state(false);
  let message = $state('');
  let map = $state<FoundationMap | null>(null);
  let words = $state<((p: FoundationMap['points'][number]) => string) | null>(null);
  let mapBusy = $state(false);

  const other = (c: Cell) => c.cell.suburb === 'other';
  /** Only a suburb that shows a figure can be a point: never "other" or one under 10. */
  const mappable = (cs: Cell[]) =>
    cs.some((c) => !other(c) && !c.suppressed && c.value !== null && c.cell.region);
  const count = (c: Cell) =>
    c.suppressed || c.value === null ? t('foundation_impact_fewer') : String(c.value);

  async function show(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    message = '';
    map = null;
    try {
      cells = await client.rpc<Cell[]>('foundation_place_cells', {
        p_org: org,
        p_month: `${month}-01`
      });
    } catch (err) {
      cells = null;
      message =
        err instanceof AccountError && err.status < 500 && err.message
          ? err.message
          : t('account_error');
    } finally {
      busy = false;
    }
  }

  async function openMap() {
    if (!cells) return;
    mapBusy = true;
    try {
      const { foundationMap, pointWords } = await import('../foundation/place-map');
      map = foundationMap(cells);
      words = (p) => pointWords(p, t);
    } catch {
      message = t('account_error');
    } finally {
      mapBusy = false;
    }
  }
</script>

<section aria-labelledby="fo-places" class="fplaces">
  <h3 id="fo-places">{t('foundation_places')}</h3>
  <p>{t('foundation_places_about')}</p>
  <form onsubmit={show} class="noprint">
    <label>
      {t('foundation_places_month')}
      <input type="month" bind:value={month} required />
    </label>
    <button type="submit" class="button" disabled={busy}>{t('foundation_places_run')}</button>
  </form>
  {#if message}<p role="alert">{message}</p>{/if}
  {#if cells}
    {#if cells.length === 0}
      <p>{t('foundation_places_none')}</p>
    {:else}
      <table>
        <thead>
          <tr>
            <th scope="col">{t('foundation_centre_suburb')}</th>
            <th scope="col">{t('foundation_centre_city')}</th>
            <th scope="col">{t('foundation_province')}</th>
            <th scope="col">{t('foundation_impact_count')}</th>
          </tr>
        </thead>
        <tbody>
          {#each cells as c, i (i)}
            <tr>
              {#if other(c)}
                <td colspan="3">{t('foundation_places_other')}</td>
              {:else}
                <td>{c.cell.suburb}</td>
                <td>{c.cell.city}</td>
                <td>{c.cell.region ?? ''}</td>
              {/if}
              <td>{count(c)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
      {#if mappable(cells) && !map}
        <button type="button" class="button noprint" disabled={mapBusy} onclick={openMap}>
          {t('foundation_places_map')}
        </button>
      {/if}
      {#if map && words}
        <figure class="fmap">
          <!-- prettier-ignore -->
          <svg viewBox={map.viewBox} role="img" aria-labelledby="fo-map-title"><!-- not an icon: the map of members by suburb -->
            <title id="fo-map-title">{t('foundation_places_map_title')}</title>
            {#each map.provinces as p (p.code)}
              <path class="prov" d={p.d} />
            {/each}
            {#each map.points as p, i (i)}
              {#if p.spot}
                <circle class="pt" cx={p.spot.x} cy={p.spot.y} r={p.r}>
                  <title>{words(p)}</title>
                </circle>
              {/if}
            {/each}
          </svg>
          <figcaption>
            <p>{t('foundation_places_map_about')}</p>
            <ul>
              {#each map.points as p, i (i)}
                <li>{words(p)}</li>
              {/each}
            </ul>
            <p class="hint">{map.credit}</p>
          </figcaption>
        </figure>
      {/if}
    {/if}
    <p class="hint">{t('foundation_places_privacy')}</p>
  {/if}
</section>

<style>
  .fplaces form {
    display: grid;
    gap: var(--space-2);
    max-width: 32rem;
  }
  .fplaces label {
    display: grid;
    gap: var(--space-1);
  }
  .fplaces input,
  .fplaces button {
    min-height: 44px;
    max-width: 100%;
  }
  .fplaces {
    overflow-wrap: anywhere;
  }
  /* A wide table scrolls on its own, never the page (360 px phones). */
  .fplaces table {
    display: block;
    max-width: 100%;
    overflow-x: auto;
    border-collapse: collapse;
    margin-block: var(--space-2);
  }
  .fplaces th,
  .fplaces td {
    border: 1px solid var(--color-border);
    padding: var(--space-1) var(--space-2);
    text-align: left;
  }
  .fmap {
    margin: var(--space-2) 0;
  }
  .fmap svg {
    display: block;
    width: 100%;
    max-width: 36rem;
    height: auto;
  }
  .fmap .prov {
    fill: var(--color-gold-tint);
    stroke: var(--color-ink);
    stroke-width: 1;
  }
  .fmap .pt {
    fill: var(--color-brand);
    fill-opacity: 0.8;
    stroke: var(--color-bg);
    stroke-width: 1.5;
  }
  .fplaces .hint {
    font-size: 0.9em;
  }
  @media print {
    .fplaces .noprint {
      display: none;
    }
  }
</style>
