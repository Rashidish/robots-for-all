<script lang="ts">
  // Event builder EV-26: the outside organisation's branding at the top of its event's screens
  // (its logos, name and colour), with Robots For All smaller, as the service provider, when the
  // template says so. Logos are images from our own domain (data URLs kept by the database).
  import type { Branding } from '../competitions/branding';

  interface Props {
    branding: Branding;
    labels: Record<string, string>;
    /** Larger, for the big screen. */
    big?: boolean;
  }
  let { branding, labels, big = false }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
</script>

<div
  class="brand"
  class:big
  style={branding.colour ? `--brand: ${branding.colour}` : undefined}
  data-testid="event-brand"
>
  <div class="logos">
    {#if branding.organiser_logo}
      <img src={branding.organiser_logo} alt={branding.organiser ?? ''} />
    {:else if branding.organiser}
      <strong>{branding.organiser}</strong>
    {/if}
    {#if branding.outside_logo}
      <img src={branding.outside_logo} alt={branding.outside_name ?? ''} />
    {:else if branding.outside_name}
      <strong>{branding.outside_name}</strong>
    {/if}
  </div>
  {#if branding.runs_on}<p class="runs-on">{t('comp_brand_runs_on')}</p>{/if}
</div>

<style>
  .brand {
    --brand: var(--color-accent, currentColor);
    border-bottom: 4px solid var(--brand);
    padding-block: var(--space-2);
    margin-bottom: var(--space-2);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .logos {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3, 1rem);
    color: var(--brand);
  }
  img {
    max-height: 3rem;
    max-width: 10rem;
    object-fit: contain;
  }
  .big img {
    max-height: 6rem;
    max-width: 18rem;
  }
  .runs-on {
    font-size: 0.75rem;
    margin: 0;
  }
  @media print {
    .brand {
      border-bottom-width: 2px;
    }
  }
</style>
