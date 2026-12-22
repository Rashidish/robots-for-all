<script lang="ts">
  // Ask to talk, for the parent (build together §2a, BT-24 and BT-25; BT-D3). A child asked to
  // talk by voice in a Build together room: the parent says Yes or No, for this room only (the
  // request goes after 30 minutes unanswered, or when the room closes). Once they said yes, they
  // may listen, muted, while their child is in the room; everyone there sees "A parent is
  // listening". Nothing is recorded. The database and the rooms service check all of it.
  import { onDestroy, onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import type { VoiceLine } from '../rooms/voice';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
  }
  let { client, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Ask {
    room: string;
    learner_id: string;
    nickname: string;
    asked_at: string;
    expires_at: string;
    yes: boolean | null;
  }
  let asks = $state<Ask[]>([]);
  let busy = $state(false);
  let message = $state('');
  /** The room this phone is listening in, if any. */
  let listeningIn = $state<string | null>(null);
  let line: VoiceLine | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  async function load() {
    try {
      asks = (await client.rpc<Ask[] | null>('my_room_voice_asks', {})) ?? [];
    } catch {
      // Offline: nothing to answer now (a request lasts 30 minutes at most).
    }
  }

  async function answer(a: Ask, yes: boolean) {
    busy = true;
    message = '';
    try {
      await client.rpc('answer_room_voice_ask', {
        p_room: a.room,
        p_learner: a.learner_id,
        p_yes: yes
      });
      message = yes ? t('parent_room_voice_said_yes') : t('parent_room_voice_said_no');
      await load();
    } catch {
      message = t('parent_room_voice_expired');
      await load();
    } finally {
      busy = false;
    }
  }

  async function listen(a: Ask) {
    busy = true;
    message = '';
    try {
      const session = await client.session();
      if (!session) return;
      const res = await fetch('/rooms/listen', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${session.accessToken}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ room: a.room })
      });
      if (!res.ok) {
        message = t('parent_room_voice_cant_listen');
        return;
      }
      const { url, token } = (await res.json()) as { url: string; token: string };
      const { VoiceLine: Line } = await import('../rooms/voice');
      const next = new Line({
        speaking: () => undefined,
        ended: () => {
          line = null;
          listeningIn = null;
          message = t('parent_room_voice_listen_ended');
        },
        needsTap: () => undefined
      });
      if (!(await next.connect(url, token))) {
        message = t('parent_room_voice_cant_listen');
        return;
      }
      line = next;
      listeningIn = a.room;
    } catch {
      message = t('parent_room_voice_cant_listen');
    } finally {
      busy = false;
    }
  }

  async function stopListening() {
    const was = line;
    line = null;
    listeningIn = null;
    await was?.leave();
  }

  onMount(() => {
    void load();
    // A child may ask while the inbox is open.
    timer = setInterval(() => void load(), 30_000);
  });
  onDestroy(() => {
    if (timer) clearInterval(timer);
    void stopListening();
  });
</script>

{#if asks.length > 0 || message}
  <section class="voice-asks" aria-labelledby="voice-asks-title">
    <h3 id="voice-asks-title">{t('parent_room_voice_title')}</h3>
    {#each asks as a (`${a.room}-${a.learner_id}`)}
      <article class="ask">
        {#if a.yes === null}
          <p>
            <strong>{a.nickname}</strong>
            {t('parent_room_voice_asks')}
          </p>
          <p class="muted">{t('parent_room_voice_about')}</p>
          <div class="row">
            <button type="button" disabled={busy} onclick={() => answer(a, true)}>
              {t('parent_room_voice_yes')}
            </button>
            <button
              type="button"
              class="secondary"
              disabled={busy}
              onclick={() => answer(a, false)}
            >
              {t('parent_room_voice_no')}
            </button>
          </div>
        {:else if a.yes}
          <p>
            <strong>{a.nickname}</strong>
            {t('parent_room_voice_talking')}
          </p>
          {#if listeningIn === a.room}
            <p class="muted" role="status">{t('parent_room_voice_listening')}</p>
            <button type="button" class="secondary" onclick={stopListening}>
              {t('parent_room_voice_stop')}
            </button>
          {:else}
            <button type="button" class="secondary" disabled={busy} onclick={() => listen(a)}>
              {t('parent_room_voice_listen')}
            </button>
          {/if}
        {:else}
          <p>
            <strong>{a.nickname}</strong>
            {t('parent_room_voice_no_this_time')}
          </p>
        {/if}
      </article>
    {/each}
    <p role="status">{message}</p>
  </section>
{/if}

<style>
  .ask {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2) var(--space-3);
    margin-bottom: var(--space-2);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
