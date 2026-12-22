<script lang="ts">
  // Funders register FR-b3 (docs/specs/funders-register.md FR-16a, migration 0385): the
  // organisation's admin ticks or unticks being in Robots For All's partners register, and the
  // STEM Brief while the mailing list switch is on. Both optional; unticking removes the entry.
  // Shown only once the `partner_register_signups` legal switch is on (or while it is ticked); the
  // database checks the switch and the admin.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import { partnerWords } from '../account/partner-register';

  interface Mine {
    open: boolean;
    mailing_open: boolean;
    on: boolean;
    mailing: boolean;
  }
  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
    orgName: string;
  }
  let { client, labels, orgId, orgName }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let mine = $state<Mine | null>(null);
  let on = $state(false);
  let mailing = $state(false);
  let notice = $state('');
  let busy = $state(false);
  const words = $derived(partnerWords(labels, orgName));

  onMount(() => {
    void (async () => {
      try {
        mine = await client.rpc<Mine | null>('partner_register_mine', { p_org: orgId });
        on = mine?.on ?? false;
        mailing = mine?.mailing ?? false;
      } catch {
        mine = null;
      }
    })();
  });

  async function save(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    notice = '';
    try {
      await client.rpc('set_partner_register', {
        p_org: orgId,
        p_on: on,
        p_mailing: on && mailing
      });
      if (!on) mailing = false;
      notice = t('partner_register_saved');
    } catch {
      notice = t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

{#if mine && (mine.open || mine.on)}
  <form class="partner" onsubmit={save}>
    <h4>{t('partner_register_title')}</h4>
    <p class="muted">{t('partner_register_optional')}</p>
    <label class="check">
      <input type="checkbox" bind:checked={on} />
      {words.register}
    </label>
    {#if mine.mailing_open && on}
      <label class="check">
        <input type="checkbox" bind:checked={mailing} />
        {words.mailing}
      </label>
    {/if}
    <button type="submit" class="button" disabled={busy}>{t('partner_register_save')}</button>
    <p role="status">{notice}</p>
  </form>
{/if}

<style>
  .partner {
    display: grid;
    gap: var(--space-2);
    margin-block: var(--space-4);
    max-width: 36rem;
  }
  .partner .check {
    display: flex;
    gap: var(--space-2);
    align-items: flex-start;
  }
</style>
