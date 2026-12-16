<script lang="ts">
  // Live help session reminders by WhatsApp (live sessions spec FR-16; LS-7c2). Every parent gets
  // a reminder in the inbox about an hour before a class or school session; this switch also sends
  // it by WhatsApp. Off until the parent switches it on. The message holds only the start time
  // and a link to the live page: never the session, the coach, the class or a child's name.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    /** Whether the parent chose WhatsApp (the reminder goes only by WhatsApp). */
    whatsapp: boolean;
  }
  let { client, labels, whatsapp }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let on = $state(false);
  let ready = $state(false);
  let busy = $state(false);
  let note = $state('');

  onMount(async () => {
    try {
      on = (await client.rpc<boolean>('my_live_reminders')) === true;
      ready = true;
    } catch {
      ready = false;
    }
  });

  async function change(next: boolean) {
    busy = true;
    note = '';
    try {
      await client.rpc('save_live_reminders', { p_on: next });
      on = next;
      note = t(next ? 'parent_live_on' : 'parent_live_off');
    } catch {
      note = t('parent_live_failed');
    }
    busy = false;
  }
</script>

{#if ready}
  <section class="live-reminders" aria-labelledby="parent-live-title">
    <h3 id="parent-live-title">{t('parent_live_title')}</h3>
    <p class="hint">{t('parent_live_about')}</p>
    <label class="choice">
      <input
        type="checkbox"
        checked={on}
        disabled={busy || (!whatsapp && !on)}
        onchange={(e) => void change((e.currentTarget as HTMLInputElement).checked)}
      />
      {t('parent_live_whatsapp')}
    </label>
    {#if !whatsapp}<p class="hint">{t('parent_live_need_whatsapp')}</p>{/if}
    {#if note}<p class="note" role="status">{note}</p>{/if}
  </section>
{/if}

<style>
  .live-reminders {
    margin: var(--space-3) 0;
  }

  .choice {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
</style>
