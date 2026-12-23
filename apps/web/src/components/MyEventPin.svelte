<script lang="ts">
  // Event builder EV-80 (EV-ME-a): while a learner watches another event on the Follow page
  // (?pin=<their event>), their own team's next slot stays pinned at the top, so they can watch
  // others without missing their turn. Asked with the learner's own session every 30 seconds
  // while shown; the copy on the phone with "as at" when offline. Nothing shows for adults.
  import { onDestroy, onMount } from 'svelte';
  import NextSlotCard from './NextSlotCard.svelte';
  import { whoEnters } from '../competitions/entrant';
  import { loadMyEvent, MY_EVENT_POLL_SECONDS, type MyEvent } from '../competitions/my-event';

  interface Props {
    labels: Record<string, string>;
    pin: string;
  }
  let { labels, pin }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let event = $state<MyEvent | null>(null);
  let asAt = $state<number | null>(null);
  let learner: { id: string; token: string } | null = null;

  async function refresh() {
    if (!learner) return;
    let store: Storage | undefined;
    try {
      store = window.localStorage;
    } catch {
      store = undefined;
    }
    const got = await loadMyEvent(pin, learner.id, learner.token, store, fetch);
    event = got.event;
    asAt = got.asAt;
  }
  let poller: ReturnType<typeof setInterval> | undefined;
  onMount(() => {
    void (async () => {
      const who = await whoEnters();
      if (!who?.owner.startsWith('learner:')) return;
      learner = { id: who.owner.slice('learner:'.length), token: who.token };
      await refresh();
      poller = setInterval(() => {
        if (document.visibilityState === 'visible') void refresh();
      }, MY_EVENT_POLL_SECONDS * 1000);
    })();
  });
  onDestroy(() => clearInterval(poller));
</script>

{#if event}
  <div class="pin" data-testid="my-event-pin">
    <NextSlotCard
      {labels}
      name={event.name}
      venue={event.venue}
      team={event.team.name}
      next={event.next}
      onDeck={event.on_deck}
      {asAt}
      href={`/competitions/my-event/?c=${event.id}`}
      linkLabel={t('learner_my_event_back')}
    />
  </div>
{/if}

<style>
  .pin {
    position: sticky;
    inset-block-start: 0;
    z-index: 1;
    background: var(--color-bg);
  }
</style>
