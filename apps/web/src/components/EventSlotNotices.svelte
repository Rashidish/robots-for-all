<script lang="ts">
  // Event builder EV-82 (EV-ME-c): each adult can turn the event notices off (On deck, You're
  // next and the day-before notice for their child's team, or a team they teach or coach, in the
  // inbox and by email; migration 0395).
  import type { AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    initial: boolean;
  }
  let { client, labels, initial }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  let on = $state(initial);
  let busy = $state(false);
  let status = $state('');

  async function save(next: boolean) {
    busy = true;
    status = '';
    try {
      await client.rpc('set_event_slot_notices', { p_on: next });
      on = next;
      status = t('parent_slot_saved');
    } catch {
      on = !next;
      status = t('parent_slot_error');
    } finally {
      busy = false;
    }
  }
</script>

<section class="slot-notices" data-testid="event-slot-notices" aria-labelledby="slot-notices-title">
  <h2 id="slot-notices-title">{t('parent_slot_title')}</h2>
  <p>{t('parent_slot_about')}</p>
  <label>
    <input
      type="checkbox"
      checked={on}
      disabled={busy}
      onchange={(e) => void save((e.currentTarget as HTMLInputElement).checked)}
    />
    {t('parent_slot_on')}
  </label>
  <p role="status">{status}</p>
</section>

<style>
  .slot-notices label {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    min-height: 44px;
  }
</style>
