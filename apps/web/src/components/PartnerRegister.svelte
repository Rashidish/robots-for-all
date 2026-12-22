<script lang="ts">
  // Partners and funders register FR-b3a (funders register FR-16a, migration 0384): in a
  // foundation's or outside organiser's settings, its admin ticks or unticks being in Robots For
  // All's partners register. Hidden while the register isn't open, unless the organisation is in
  // it (unticking always works and deletes the entry).
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import { setRegister, showSetting, tickText, type RegisterState } from '../partners/register';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
    name: string;
  }
  let { client, labels, orgId, name }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let state = $state<RegisterState | null>(null);
  let ticked = $state(false);
  let busy = $state(false);
  let notice = $state('');
  let error = $state('');

  async function load() {
    try {
      state = await client.rpc<RegisterState>('partner_register_state', { p_org: orgId });
      ticked = state.on;
    } catch {
      state = null;
    }
  }
  onMount(load);

  async function save(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    notice = '';
    error = '';
    try {
      await setRegister(client, orgId, ticked);
      notice = t('account_partner_register_saved');
      await load();
    } catch {
      error = t('account_partner_register_error');
    } finally {
      busy = false;
    }
  }
</script>

{#if showSetting(state)}
  <form class="partner-register" onsubmit={save}>
    <h4>{t('account_partner_register_title')}</h4>
    <label class="check">
      <input type="checkbox" bind:checked={ticked} disabled={!state?.open && !state?.on} />
      {tickText(labels, name)}
    </label>
    {#if state?.on}<p class="muted">{t('account_partner_register_remove')}</p>{/if}
    <button class="button" type="submit" disabled={busy || ticked === state?.on}>
      {t('account_partner_register_save')}
    </button>
    {#if notice}<p role="status">{notice}</p>{/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </form>
{/if}

<style>
  .partner-register {
    display: grid;
    gap: var(--space-2);
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: flex-start;
  }
</style>
