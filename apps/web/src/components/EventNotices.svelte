<script lang="ts">
  // Event builder EV-81 (EV-ME-b): the learner's inbox of event reminders on Me, *On deck* and
  // *You're next*, newest first, each opening its My event. Opening Me marks them read. In the app
  // only; nicknames only (a notice holds the event, table and run, never a name).
  import { onMount } from 'svelte';
  import {
    loadNotices,
    myEventHref,
    readNotices,
    type Reminder,
    reminderKey
  } from '../competitions/reminders';

  interface Props {
    labels: Record<string, string>;
    token: string;
  }
  let { labels, token }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t(key));

  let notices = $state<readonly Reminder[]>([]);
  const unread = $derived(notices.filter((n) => !n.read).length);

  onMount(() => {
    void (async () => {
      notices = await loadNotices(token, fetch);
      if (notices.some((n) => !n.read)) await readNotices(token, fetch);
    })();
  });
</script>

{#if notices.length > 0}
  <section class="notices" aria-labelledby="event-notices-title">
    <h2 id="event-notices-title">
      {t('learner_reminders_title')}
      {#if unread > 0}<span class="new">{fill('learner_reminders_new', { n: unread })}</span>{/if}
    </h2>
    <ul>
      {#each notices as n (n.id)}
        <li class:unread={!n.read}>
          <a href={myEventHref(n.event)}>
            {fill(reminderKey(n.kind), { event: n.name, table: n.arena, run: n.run })}
          </a>
          <time class="muted" datetime={n.at}>
            {new Date(n.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </time>
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .notices ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .notices li {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-2);
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--color-border);
  }

  .notices li.unread a {
    font-weight: 700;
  }

  .new {
    margin-left: var(--space-2);
    font-size: 0.875rem;
    font-weight: 600;
  }
</style>
