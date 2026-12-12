<script lang="ts">
  // Competitions and events for the foundation (foundations FO-38 to FO-42), for its admin: what
  // its licence allows, and a link to set them up on /competitions/, where the foundation is one
  // of the places a competition can be run from. The server checks the switches.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    org: string;
  }
  let { client, labels, org }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Switches {
    competitions: boolean;
    events: string;
  }
  let switches = $state<Switches | null>(null);

  onMount(async () => {
    try {
      const [l] = await client.select<Switches>(
        'foundation_licences',
        'competitions,events',
        `organisation_id=eq.${org}`
      );
      switches = l ?? null;
    } catch {
      switches = null;
    }
  });

  const on = $derived(Boolean(switches?.competitions) || (switches?.events ?? 'off') !== 'off');
</script>

<section aria-labelledby="fo-compete" id="compete">
  <h2 id="fo-compete">{t('foundation_compete')}</h2>
  <ul>
    <li>
      {t(switches?.competitions ? 'foundation_compete_on' : 'foundation_compete_off')}
    </li>
    <li>{t(`foundation_events_${switches?.events ?? 'off'}`)}</li>
  </ul>
  <p>{t('foundation_compete_branding')}</p>
  {#if on}
    <a class="button" href="/competitions/">{t('foundation_compete_open')}</a>
  {/if}
</section>
