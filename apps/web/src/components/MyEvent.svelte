<script lang="ts">
  // Event builder EV-80, EV-83 to EV-85 (EV-ME-a): My event, /competitions/my-event/?c=<id>, for a
  // learner in a registered team, with their own session on this phone. First the team's next
  // slot counted in teams before it; then the whole programme for every table with a filter
  // (table, category, my team); then Watch on the organiser's other events, which opens the
  // Follow page with this slot pinned at the top. Asked for every 30 seconds while shown; when the
  // connection drops, the last copy with "as at" (EV-84). Nicknames only; nothing about where
  // anyone is (EV-85). The table plan (EV-91, EV-SF-e): the team's projects with their project
  // IDs, tables and halls.
  import { onDestroy, onMount } from 'svelte';
  import NextSlotCard from './NextSlotCard.svelte';
  import { noteEventsOn } from '../competitions/events-on';
  import { venueTime } from '../competitions/eventday';
  import { whoEnters } from '../competitions/entrant';
  import {
    filterChoices,
    filterSlots,
    idFrom,
    loadMyEvent,
    MY_EVENT_POLL_SECONDS,
    type MyEvent,
    noFilter,
    type SlotFilter,
    watchHref
  } from '../competitions/my-event';
  import { type MyProjectTable, tableName } from '../competitions/table-plan';
  import type { EventVoice } from '../competitions/read-aloud';
  import { dbCall } from '../competitions/tickets';

  interface Props {
    labels: Record<string, string>;
    voice?: EventVoice | null;
  }
  let { labels, voice = null }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t(key));
  const store = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  let id = $state<string | null>(null);
  let learner = $state<{ id: string; token: string } | null>(null);
  let event = $state<MyEvent | null>(null);
  let asAt = $state<number | null>(null);
  let problem = $state('');
  let loaded = $state(false);
  let filter = $state<SlotFilter>(noFilter());
  let projects = $state<MyProjectTable[]>([]);

  const choices = $derived(filterChoices(event?.slots ?? []));
  const shown = $derived(filterSlots(event?.slots ?? [], filter));

  async function refresh() {
    if (!id || !learner) return;
    const got = await loadMyEvent(id, learner.id, learner.token, store(), fetch);
    event = got.event;
    asAt = got.asAt;
    // Without a connection the last tables stay shown.
    projects =
      (await dbCall<MyProjectTable[] | null>(
        'my_project_tables',
        { p_comp: id },
        learner.token
      ).catch(() => projects)) ?? [];
    // EV-ME-b: with an event on, other pages ask for reminders (the banner, EV-81).
    if (event && asAt === null) noteEventsOn(store(), learner.id, true);
    if (!event) problem = t('learner_my_event_none');
    else problem = '';
    loaded = true;
  }

  let poller: ReturnType<typeof setInterval> | undefined;
  const onShow = () => {
    if (document.visibilityState === 'visible') void refresh();
  };
  onMount(() => {
    id = idFrom(location.search, 'c');
    void (async () => {
      const who = await whoEnters();
      if (!who?.owner.startsWith('learner:')) {
        problem = t('learner_my_event_sign_in');
        loaded = true;
        return;
      }
      learner = { id: who.owner.slice('learner:'.length), token: who.token };
      if (!id) {
        problem = t('learner_my_event_none');
        loaded = true;
        return;
      }
      await refresh();
      poller = setInterval(() => {
        if (document.visibilityState === 'visible') void refresh();
      }, MY_EVENT_POLL_SECONDS * 1000);
      document.addEventListener('visibilitychange', onShow);
    })();
  });
  onDestroy(() => {
    clearInterval(poller);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onShow);
  });
</script>

<div class="my-event" data-testid="my-event">
  {#if !loaded}<p>{t('comp_loading')}</p>{/if}
  {#if problem}
    <p role="alert">{problem}</p>
    {#if !learner}<p><a href="/me/">{t('learner_my_event_go_me')}</a></p>{/if}
  {/if}
  {#if event}
    <NextSlotCard
      {labels}
      name={event.name}
      venue={event.venue}
      team={event.team.name}
      next={event.next}
      onDeck={event.on_deck}
      {voice}
      {asAt}
    />
    {#if projects.length > 0}
      <section aria-labelledby="my-event-tables" data-testid="my-event-tables">
        <h2 id="my-event-tables">{t('learner_my_event_tables')}</h2>
        <ul class="watch">
          {#each projects as x (x.code)}
            <li>
              <strong>{x.code}</strong>
              {x.name}: {x.table ? tableName(x.table) : t('learner_my_event_no_table')}
            </li>
          {/each}
        </ul>
      </section>
    {/if}
    <p class="muted">{t('learner_my_event_no_location')}</p>

    <section aria-labelledby="my-event-programme">
      <h2 id="my-event-programme">{t('learner_my_event_programme')}</h2>
      {#if event.slots.length === 0}
        <p>{t('learner_my_event_no_slots')}</p>
      {:else}
        <div class="filters">
          <label>
            {t('learner_my_event_filter_table')}
            <select
              data-testid="filter-table"
              onchange={(e) => {
                const v = e.currentTarget.value;
                filter = { ...filter, arena: v ? Number(v) : null };
              }}
            >
              <option value="">{t('learner_my_event_filter_all')}</option>
              {#each choices.arenas as a (a)}<option value={a}>{a}</option>{/each}
            </select>
          </label>
          {#if choices.categories.length > 1}
            <label>
              {t('learner_my_event_filter_category')}
              <select
                onchange={(e) => {
                  const v = e.currentTarget.value;
                  filter = { ...filter, category: v || null };
                }}
              >
                <option value="">{t('learner_my_event_filter_all')}</option>
                {#each choices.categories as c (c)}<option value={c}>{c}</option>{/each}
              </select>
            </label>
          {/if}
          <label class="check">
            <input
              type="checkbox"
              data-testid="filter-mine"
              checked={filter.mine}
              onchange={(e) => (filter = { ...filter, mine: e.currentTarget.checked })}
            />
            {t('learner_my_event_filter_mine')}
          </label>
        </div>
        <ol class="slots" data-testid="my-event-slots">
          {#each shown as s (`${String(s.arena)}:${String(s.slot)}`)}
            <li class:mine={s.mine} class:done={s.done}>
              <span>{fill('learner_my_event_planned', { time: venueTime(s.planned) })}</span>
              <span>{fill('learner_my_event_table', { table: s.arena })}</span>
              <span>
                {#if s.kind === 'break'}
                  {t('learner_my_event_break')}
                {:else if s.mine}
                  <strong>{s.team ?? t('learner_my_event_name_waits')}</strong>
                {:else}
                  {s.team ?? t('learner_my_event_team_hidden')}
                {/if}
              </span>
              {#if s.done}<span class="muted">{t('learner_my_event_done_run')}</span>{/if}
            </li>
          {/each}
        </ol>
      {/if}
      {#if event.programme}
        <p>
          <a href={`/competitions/programme/?c=${event.id}`}>{t('learner_my_event_sessions')}</a>
        </p>
      {/if}
    </section>

    {#if event.watch.length > 0}
      <section aria-labelledby="my-event-watch">
        <h2 id="my-event-watch">{t('learner_my_event_watch')}</h2>
        <p>{t('learner_my_event_watch_about')}</p>
        <ul class="watch">
          {#each event.watch as w (w.id)}
            <li>
              <a href={watchHref(w.id, event.id)}>{w.name}</a>{#if w.venue}<span class="muted">
                  · {w.venue}
                </span>{/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  {/if}
</div>

<style>
  .my-event {
    display: grid;
    gap: var(--space-3);
    max-width: 40rem;
  }
  h2 {
    margin: 0 0 var(--space-1);
  }
  .muted {
    color: var(--color-muted);
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: end;
    margin-block-end: var(--space-2);
  }
  .filters label {
    display: grid;
    gap: 0.2rem;
  }
  .filters .check {
    display: flex;
    gap: var(--space-1);
    align-items: center;
    min-block-size: 2.75rem;
  }
  .slots,
  .watch {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: var(--space-1);
  }
  .slots li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-card);
    border: 1px solid var(--color-border);
  }
  .slots li.mine {
    border-width: 2px;
    border-color: var(--color-accent);
  }
  .slots li.done {
    opacity: 0.75;
  }
  .watch a {
    display: inline-block;
    min-block-size: 2.75rem;
    line-height: 2.75rem;
  }
</style>
