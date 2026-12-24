<script lang="ts">
  // The staff inbox (inventory IN-4a; IN-a3a, migration 0389): for adults acting as staff of an
  // organisation, separate from the parents' inbox. Running-low alerts first: each says what is
  // low and links to the inventory. One-way; no typing. The last inbox is kept on the phone, so
  // it still shows with no signal. Hidden for adults who are staff of no organisation.
  // IN-a3b (migration 0391): *Email me too*, a tick per kind of notice, off until ticked.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import { messageText, parseKept, unread, type StaffInbox } from '../staff/inbox';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
  }
  let { client, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const KEY = 'rfa-staff-inbox';

  let box = $state<StaffInbox | null>(null);
  let offline = $state(false);
  let busy = $state(false);
  let error = $state('');
  let emailLow = $state<boolean | null>(null);
  let saved = $state(false);

  async function load() {
    try {
      box = await client.rpc<StaffInbox>('my_staff_messages', {});
      offline = false;
      try {
        localStorage.setItem(KEY, JSON.stringify(box));
      } catch {
        // Private mode: nothing kept.
      }
    } catch {
      let kept: string | null = null;
      try {
        kept = localStorage.getItem(KEY);
      } catch {
        // Private mode.
      }
      box = parseKept(kept);
      offline = box !== null;
    }
  }
  async function loadEmail() {
    try {
      emailLow = (await client.rpc<{ running_low: boolean }>('my_staff_notice_email', {}))
        .running_low;
    } catch {
      emailLow = null;
    }
  }
  onMount(() => {
    void load().then(() => (box?.staff && !offline ? loadEmail() : undefined));
  });

  async function setEmail(on: boolean) {
    error = '';
    saved = false;
    busy = true;
    try {
      await client.rpc('set_staff_notice_email', { p_kind: 'running_low', p_on: on });
      emailLow = on;
      saved = true;
    } catch {
      error = t('account_error');
    } finally {
      busy = false;
    }
  }

  async function read(id: number | null) {
    error = '';
    busy = true;
    try {
      await client.rpc('staff_messages_read', { p_id: id });
      await load();
    } catch {
      error = t('account_error');
    } finally {
      busy = false;
    }
  }
  // AP-c4: the one-tap Reset for a learner who forgot their picture PIN.
  async function resetPin(ask: number | null) {
    if (ask === null) return;
    error = '';
    busy = true;
    try {
      await client.rpc('reset_pin_for_ask', { p_ask: ask });
      await load();
    } catch {
      error = t('account_error');
    } finally {
      busy = false;
    }
  }
  const when = (at: string) => at.slice(0, 10);
</script>

{#if box?.staff}
  <section class="staff-inbox" data-testid="staff-inbox" aria-labelledby="staff-inbox-title">
    <h2 id="staff-inbox-title">
      {t('account_staff_inbox_title')}
      {#if unread(box.messages) > 0}
        <span class="count">
          {t('account_staff_inbox_unread').replace('{n}', String(unread(box.messages)))}
        </span>
      {/if}
    </h2>
    <p class="muted">{t('account_staff_inbox_intro')}</p>
    {#if offline}<p class="muted" role="status">{t('account_staff_inbox_offline')}</p>{/if}
    {#if box.messages.length === 0}
      <p class="muted">{t('account_staff_inbox_none')}</p>
    {:else}
      <ul class="list">
        {#each box.messages as m (m.id)}
          <li class:unread={!m.read && !m.done}>
            <strong>
              {t(
                m.kind === 'pin_forgotten'
                  ? 'account_staff_inbox_pin_title'
                  : 'account_staff_inbox_low_title'
              )}
            </strong>
            <span>{messageText(m, labels)}</span>
            <span class="muted">{m.organisation} · {when(m.at)}</span>
            {#if m.kind === 'pin_forgotten'}
              {#if m.done || m.pin_ask === null}
                <span class="muted">{t('account_staff_inbox_pin_done')}</span>
              {:else}
                <button
                  type="button"
                  class="button"
                  disabled={busy || offline}
                  onclick={() => resetPin(m.pin_ask)}
                >
                  {t('account_staff_inbox_pin_reset')}
                </button>
              {/if}
            {:else if m.done}
              <span class="muted">{t('account_staff_inbox_done')}</span>
            {:else}
              <a href="/inventory/">{t('account_staff_inbox_open')}</a>
            {/if}
            {#if !m.read && !offline}
              <button type="button" class="plain" disabled={busy} onclick={() => read(m.id)}>
                {t('account_staff_inbox_read')}
              </button>
            {/if}
          </li>
        {/each}
      </ul>
      {#if unread(box.messages) > 1 && !offline}
        <button type="button" class="plain" disabled={busy} onclick={() => read(null)}>
          {t('account_staff_inbox_read_all')}
        </button>
      {/if}
    {/if}
    {#if emailLow !== null && !offline}
      <fieldset class="email">
        <legend>{t('account_staff_inbox_email_title')}</legend>
        <p class="muted">{t('account_staff_inbox_email_intro')}</p>
        <label>
          <input
            type="checkbox"
            checked={emailLow}
            disabled={busy}
            onchange={(e) => setEmail(e.currentTarget.checked)}
          />
          {t('account_staff_inbox_email_low')}
        </label>
        {#if saved}<p class="muted" role="status">{t('account_staff_inbox_email_saved')}</p>{/if}
      </fieldset>
    {/if}
    {#if error}<p role="alert">{error}</p>{/if}
  </section>
{/if}

<style>
  .staff-inbox {
    margin-block: var(--space-4);
  }
  .list {
    list-style: none;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .list li {
    display: grid;
    gap: 0.25rem;
    padding: var(--space-2);
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  .list li.unread {
    border-width: 2px;
  }
  .email {
    margin-block-start: var(--space-3);
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
    padding: var(--space-2);
  }
  .email label {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
  .email input {
    width: 24px;
    height: 24px;
  }
  .count {
    font-size: 1rem;
    font-weight: 600;
  }
  .plain {
    border: 0;
    background: none;
    color: var(--color-link, inherit);
    text-decoration: underline;
    padding: 0;
    min-height: 44px;
    justify-self: start;
    font: inherit;
    cursor: pointer;
  }
</style>
