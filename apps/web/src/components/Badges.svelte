<script lang="ts">
  // Event builder EV-13: the event's badges to print, from its template's accreditation block
  // (or every role, for a template without one). Participants carry their nickname and team,
  // coaches their team; other roles are blank for a name written by hand. The last event day
  // seen on this phone works offline.
  import { onMount } from 'svelte';
  import EventBrand from './EventBrand.svelte';
  import { type Branding, loadBranding, shows } from '../competitions/branding';
  import { AccountError, browserClient } from '../account/client';
  import {
    type Badge,
    badgesFor,
    EVENT_STORE,
    type EventDay,
    keep,
    kept,
    ROLES
  } from '../competitions/eventday';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();
  const store = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  let day = $state<EventDay | null>(null);
  let branding = $state<Branding | null>(null);
  let error = $state('');
  const rules = $derived(
    day?.rules?.accreditation ?? { roles: [...ROLES], per_page: 6, show_team: true }
  );
  const badges = $derived<Badge[]>(day ? badgesFor(day.teams, rules.roles, rules.show_team) : []);

  onMount(() => {
    const id = new URLSearchParams(location.search).get('c') ?? '';
    if (!id) {
      error = t('comp_event_which');
      return;
    }
    void loadBranding(
      () => client.rpc<Branding | null>('competition_branding_of', { p_id: id }),
      store(),
      id
    ).then((b) => (branding = b));
    void (async () => {
      try {
        day = await client.rpc<EventDay>('competition_event_day', { p_id: id });
        keep(store(), EVENT_STORE, id, day);
      } catch (err) {
        const old = kept<EventDay>(store(), EVENT_STORE, id);
        if (old) day = old.value;
        else
          error =
            err instanceof AccountError && err.message ? err.message : t('comp_event_offline');
      }
    })();
  });
</script>

{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if day}
  <p class="screen-only">
    {badges.length}
    {t('comp_badges_count')}
    <button type="button" onclick={() => window.print()}>{t('comp_badges_print')}</button>
  </p>
  <ul role="list" class="badges" style={`--per-row: ${rules.per_page > 4 ? 2 : 1}`}>
    {#each badges as b, i (i)}
      <li class="badge">
        {#if shows(branding, 'badges')}
          <EventBrand {branding} {labels} />
        {/if}
        <span class="event">{day.name}</span>
        <strong class="role">{t(`comp_badge_role_${b.role}`)}</strong>
        <span class="name">{b.name || ' '}</span>
        {#if b.team}<span class="team">{b.team}</span>{/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  .badges {
    display: grid;
    grid-template-columns: repeat(var(--per-row), minmax(0, 1fr));
    gap: var(--space-2);
    padding: 0;
  }
  .badge {
    display: grid;
    gap: 0.25rem;
    border: 2px solid currentColor;
    border-radius: var(--radius);
    padding: var(--space-2);
    min-height: 6rem;
    break-inside: avoid;
  }
  .role {
    font-size: 1.4rem;
    text-transform: uppercase;
  }
  .name {
    font-size: 1.2rem;
    border-bottom: 1px solid currentColor;
    min-height: 1.6rem;
  }
  .event,
  .team {
    font-size: 0.9rem;
  }
  @media print {
    .screen-only {
      display: none;
    }
  }
</style>
