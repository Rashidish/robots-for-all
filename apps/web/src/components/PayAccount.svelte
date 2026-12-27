<script lang="ts">
  // Event builder EV-PAY-b (EV-72, EV-77; migration 0471): on a verified event organiser's or
  // foundation's settings, its admin links its own payment account at PayFast or Paystack, so the
  // money from its events goes straight to it. The keys go to the shop service only, which keeps
  // them encrypted; this page never shows them again. The admin removes the account at any time.
  // EV-PAY-e2 (EV-78, migration 0515): the admin also saves the seller details buyers see on its
  // paid tickets and ticket pages; paid tickets wait for them.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import { KEY_FIELDS, linkPayAccount, type PayAccountState } from '../competitions/pay-account';
  import { hasCardNumber } from '../security/card-numbers';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
  }
  let { client, labels, orgId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let state = $state<PayAccountState | null>(null);
  let provider = $state('');
  let fields = $state<Record<string, string>>({});
  let busy = $state(false);
  let notice = $state('');
  let error = $state('');
  let seller = $state({ name: '', email: '', phone: '', address: '' });

  async function load() {
    try {
      state = await client.rpc<PayAccountState>('my_pay_account', { p_org: orgId });
      if (!provider) provider = state.providers[0]?.id ?? '';
      const s = state.seller;
      if (s)
        seller = {
          name: s.name,
          email: s.email,
          phone: s.phone ?? '',
          address: s.address ?? ''
        };
    } catch {
      state = null;
    }
  }
  onMount(load);

  async function link(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    notice = '';
    error = '';
    try {
      const session = await client.session().catch(() => null);
      if (!session) {
        error = t('account_pay_sign_in');
        return;
      }
      await linkPayAccount(session.accessToken, orgId, provider, fields);
      fields = {};
      notice = t('account_pay_linked');
      await load();
    } catch (err) {
      error = `${t('account_pay_error')} ${err instanceof Error ? err.message : ''}`.trim();
    } finally {
      busy = false;
    }
  }

  async function saveSeller(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    notice = '';
    error = '';
    if (hasCardNumber(`${seller.name} ${seller.address}`)) {
      error = t('card_number_refused');
      busy = false;
      return;
    }
    try {
      await client.rpc('save_seller_details', {
        p_org: orgId,
        p_name: seller.name,
        p_email: seller.email,
        p_phone: seller.phone,
        p_address: seller.address
      });
      notice = t('account_pay_seller_saved');
      await load();
    } catch {
      error = t('account_pay_error');
    } finally {
      busy = false;
    }
  }

  async function unlink() {
    if (!window.confirm(t('account_pay_remove_sure'))) return;
    busy = true;
    notice = '';
    error = '';
    try {
      await client.rpc('unlink_my_pay_account', { p_org: orgId });
      notice = t('account_pay_removed');
      await load();
    } catch {
      error = t('account_pay_error');
    } finally {
      busy = false;
    }
  }
</script>

{#if state && (state.may_link || state.account)}
  <details class="pay-account">
    <summary>{t('account_pay_title')}</summary>
    <p>{t('account_pay_about')}</p>
    {#if state.account}
      <p>
        <strong>{state.account.name}</strong>
        {t('account_pay_ending')}
        <code>{state.account.hint}</code>,
        {t('account_pay_linked_on')}
        {new Date(state.account.linked_at).toLocaleDateString()}.
        {#if !state.account.keys}{t('account_pay_no_keys')}{/if}
      </p>
      {#if state.account.provider === 'paystack'}
        <!-- EV-PAY-f2: Paystack sends its notifications to the address set in the host's dashboard. -->
        <p>
          {t('account_pay_paystack_webhook')}
          <code>{`${location.origin}/shop/webhook/paystack/${orgId}`}</code>
        </p>
      {/if}
      {#if !state.account.on}<p class="error">{t('account_pay_provider_off')}</p>{/if}
      <button type="button" disabled={busy} onclick={unlink}>{t('account_pay_remove')}</button>
    {:else}
      <p class="muted">{t('account_pay_none')}</p>
    {/if}
    {#if state.may_link && state.providers.length > 0}
      <form onsubmit={link} autocomplete="off">
        <h4>{state.account ? t('account_pay_replace') : t('account_pay_link')}</h4>
        <fieldset>
          <legend>{t('account_pay_provider')}</legend>
          {#each state.providers as p (p.id)}
            <label class="choice">
              <input
                type="radio"
                name={`pay-provider-${orgId}`}
                value={p.id}
                bind:group={provider}
              />
              {p.name}
            </label>
          {/each}
        </fieldset>
        {#each KEY_FIELDS[provider] ?? [] as f (f.name)}
          <label for={`pay-${orgId}-${f.name}`}>{t(f.label)}</label>
          <input
            id={`pay-${orgId}-${f.name}`}
            type={f.secret ? 'password' : 'text'}
            autocomplete="off"
            spellcheck="false"
            required={f.required}
            maxlength="120"
            bind:value={fields[f.name]}
          />
        {/each}
        <p class="muted">{t('account_pay_keys_note')}</p>
        <button type="submit" disabled={busy || !provider}>{t('account_pay_save')}</button>
      </form>
    {:else if state.may_link}
      <p class="muted">{t('account_pay_no_providers')}</p>
    {/if}
    {#if state.may_link}
      <form onsubmit={saveSeller} data-testid="seller-details">
        <h4>{t('account_pay_seller_title')}</h4>
        <p class="muted">{t('account_pay_seller_about')}</p>
        {#if !state.seller}<p class="muted">{t('account_pay_seller_none')}</p>{/if}
        <label for={`seller-${orgId}-name`}>{t('account_pay_seller_name')}</label>
        <input
          id={`seller-${orgId}-name`}
          required
          minlength="2"
          maxlength="120"
          bind:value={seller.name}
        />
        <label for={`seller-${orgId}-email`}>{t('account_pay_seller_email')}</label>
        <input
          id={`seller-${orgId}-email`}
          type="email"
          required
          maxlength="200"
          bind:value={seller.email}
        />
        <label for={`seller-${orgId}-phone`}>{t('account_pay_seller_phone')}</label>
        <input id={`seller-${orgId}-phone`} type="tel" maxlength="20" bind:value={seller.phone} />
        <label for={`seller-${orgId}-address`}>{t('account_pay_seller_address')}</label>
        <input id={`seller-${orgId}-address`} maxlength="200" bind:value={seller.address} />
        <button type="submit" disabled={busy}>{t('account_pay_seller_save')}</button>
      </form>
    {/if}
    {#if notice}<p role="status">{notice}</p>{/if}
    {#if error}<p role="alert" class="error">{error}</p>{/if}
  </details>
{/if}

<style>
  .pay-account {
    margin-block: 1rem;
  }
  .choice {
    display: block;
    min-height: 44px;
  }
  input:not([type='radio']) {
    display: block;
    width: 100%;
    max-width: 24rem;
    box-sizing: border-box;
  }
  code {
    overflow-wrap: anywhere;
  }
</style>
