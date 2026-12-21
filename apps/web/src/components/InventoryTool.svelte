<script lang="ts">
  // Inventory IN-b2 (docs/specs/inventory.md IN-5; migration 0340): who has a tool, and signing
  // it out and back in. A tool goes to an adult of the organisation (by the name they chose to
  // show) or to one of its classes, never to a learner: there is no box to type a name in. An
  // adult-only tool goes to an adult only. Needs a connection; the server checks everything.
  import type { AccountClient } from '../account/client';
  import { toolsIn, type Item } from '../inventory/inventory';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    item: Item;
    /** The organisation's staff, from organisation_staff_list. */
    staff: { user_id: string; display_name: string }[];
    classes: { id: string; name: string }[];
    offline: boolean;
    /** Reload the list after a change; `done` is the message key to show. */
    onchange: (done: string) => Promise<void>;
  }
  let { client, labels, item, staff, classes, offline, onchange }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, n: string | number) => t(key).replace('{n}', String(n));

  let open = $state(false);
  let to = $state('');
  let due = $state('');
  let busy = $state(false);
  let failed = $state(false);
  const today = () => new Date().toISOString().slice(0, 10);
  const left = $derived(toolsIn(item));

  function start() {
    to = '';
    due = today();
    failed = false;
    open = true;
  }

  async function call(fn: string, args: Record<string, unknown>, done: string) {
    busy = true;
    failed = false;
    try {
      await client.rpc(fn, args);
      open = false;
      await onchange(done);
    } catch {
      failed = true;
    } finally {
      busy = false;
    }
  }

  function signOut(e: SubmitEvent) {
    e.preventDefault();
    const [kind, id] = to.split(':');
    if (!id) return;
    void call(
      'inventory_sign_out',
      {
        p_item: item.id,
        p_user: kind === 'u' ? id : null,
        p_class: kind === 'c' ? id : null,
        p_quantity: 1,
        p_due: due || null
      },
      'inventory_tool_out_done'
    );
  }
</script>

<div class="tool" data-testid="inventory-tool">
  {#if item.adult_only}
    <p class="adult">{t('inventory_tool_adult_only_badge')}</p>
  {/if}
  <p class="muted">{fill('inventory_tool_in_cupboard', left)}</p>
  {#if (item.signouts ?? []).length > 0}
    <ul class="out">
      {#each item.signouts ?? [] as s (s.id)}
        <li class:overdue={s.overdue}>
          <span>
            {fill('inventory_tool_out_to', s.out_to)} · {fill('inventory_tool_due', s.due_on)}
            {#if s.overdue}<strong>{t('inventory_tool_overdue')}</strong>{/if}
          </span>
          {#if !offline}
            <button
              type="button"
              disabled={busy}
              onclick={() =>
                void call('inventory_sign_in', { p_signout: s.id }, 'inventory_tool_in_done')}
            >
              {t('inventory_tool_sign_in')}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if !offline && left > 0}
    {#if open}
      <form class="signout" onsubmit={signOut}>
        <label class="field">
          {t('inventory_tool_to')}
          <select bind:value={to} required>
            <option value="" disabled>{t('inventory_tool_choose')}</option>
            <optgroup label={t('inventory_tool_adults')}>
              {#each staff as p (p.user_id)}
                <option value={`u:${p.user_id}`}>{p.display_name}</option>
              {/each}
            </optgroup>
            {#if !item.adult_only}
              <optgroup label={t('inventory_tool_classes')}>
                {#each classes as c (c.id)}
                  <option value={`c:${c.id}`}>{c.name}</option>
                {/each}
              </optgroup>
            {/if}
          </select>
        </label>
        <label class="field">
          {t('inventory_tool_due_on')}
          <input type="date" bind:value={due} min={today()} />
        </label>
        <p class="muted">{t('inventory_tool_never_learner')}</p>
        <div class="row">
          <button type="submit" disabled={busy || !to}>{t('inventory_tool_sign_out')}</button>
          <button type="button" onclick={() => (open = false)}>{t('inventory_cancel')}</button>
        </div>
      </form>
    {:else}
      <button type="button" onclick={start}>{t('inventory_tool_sign_out')}</button>
    {/if}
  {/if}
  {#if failed}
    <p role="alert">{t('inventory_save_failed')}</p>
  {/if}
</div>

<style>
  .tool {
    margin: 0.5rem 0;
  }
  .adult {
    font-weight: 700;
    margin: 0.25rem 0;
  }
  .out {
    list-style: none;
    padding: 0;
    margin: 0.25rem 0;
  }
  .out li {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
    justify-content: space-between;
    padding: 0.25rem 0;
  }
  .overdue strong {
    color: var(--color-error);
    margin-left: 0.25rem;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin: 0.5rem 0;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .muted {
    color: var(--color-muted);
    margin: 0.25rem 0;
  }
</style>
