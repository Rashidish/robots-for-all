<script lang="ts">
  // Event builder EV-82 (EV-ME-c1): the team's adults (teachers, coaches, parents) get *On deck*,
  // *You're next* and a day-before notice in their in-app inbox and by email (EV-ME-c2). Each adult
  // can turn them off here, or keep them in the inbox only.
  import type { AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    /** Whether the notices are off now (my_event_slot_notices). */
    off: boolean;
    /** Whether they come by email too (EV-ME-c2). */
    email: boolean;
  }
  let { client, labels, off, email }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  // Starts from the server's answer; the checkbox then keeps its own state.
  // svelte-ignore state_referenced_locally
  let on = $state(!off);
  // svelte-ignore state_referenced_locally
  let byEmail = $state(email);
  let busy = $state(false);
  let note = $state('');

  async function change(next: boolean) {
    busy = true;
    note = '';
    try {
      await client.rpc('set_event_slot_notices', { p_on: next });
      on = next;
      note = t(next ? 'parent_slot_notices_on' : 'parent_slot_notices_off');
    } catch {
      note = t('parent_slot_notices_failed');
    }
    busy = false;
  }

  async function changeEmail(next: boolean) {
    busy = true;
    note = '';
    try {
      await client.rpc('set_event_slot_notices', { p_on: on, p_email: next });
      byEmail = next;
      note = t(next ? 'parent_slot_email_on' : 'parent_slot_email_off');
    } catch {
      note = t('parent_slot_notices_failed');
    }
    busy = false;
  }
</script>

<section class="slot-notices" aria-labelledby="slot-notices-title" data-testid="slot-notices">
  <h3 id="slot-notices-title">{t('parent_slot_notices_title')}</h3>
  <p class="hint">{t('parent_slot_notices_about')}</p>
  <label class="choice">
    <input
      type="checkbox"
      checked={on}
      disabled={busy}
      onchange={(e) => void change((e.currentTarget as HTMLInputElement).checked)}
    />
    {t('parent_slot_notices_label')}
  </label>
  <label class="choice">
    <input
      type="checkbox"
      checked={byEmail}
      disabled={busy || !on}
      onchange={(e) => void changeEmail((e.currentTarget as HTMLInputElement).checked)}
    />
    {t('parent_slot_notices_email')}
  </label>
  {#if note}<p class="note" role="status">{note}</p>{/if}
</section>

<style>
  .slot-notices {
    margin: var(--space-3) 0;
  }

  .choice {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
</style>
