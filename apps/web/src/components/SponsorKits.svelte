<script lang="ts">
  // Kit store KS-d2 (spec KS-6): sponsors choose a no-fee school's open request and pay for it.
  // The list is public (read signed out through /db/); paying needs a signed-in adult. The
  // order goes to the school's address, which the sponsor never sees; the database prices it.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { learnerHere, rand } from '../store/cart';
  import { cardCheckout, goodPoNumber, type PayMethod } from '../store/order';

  interface Request {
    id: string;
    school: string;
    province: string | null;
    quintile: number | null;
    kit_name: string;
    qty: number;
    each_cents: number;
    reason: string;
  }
  interface Props {
    labels: Record<string, string>;
    language: string;
  }
  let { labels, language }: Props = $props();
  const t = (key: string, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce(
      (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );
  const money = (c: number) => rand(c, language);
  const base = language === 'en' ? '' : `/${language}`;

  let state = $state<'loading' | 'learner' | 'offline' | 'ready'>('loading');
  let requests = $state<Request[]>([]);
  let province = $state('');
  let signedIn = $state(false);
  let chosen = $state<string | null>(null);
  let method = $state<PayMethod>('card');
  let po = $state('');
  let anonymous = $state(false);
  let sending = $state(false);
  let error = $state('');
  const provinces = $derived(
    [...new Set(requests.map((r) => r.province).filter((p): p is string => !!p))].sort()
  );
  const shown = $derived(province ? requests.filter((r) => r.province === province) : requests);

  async function load() {
    state = 'loading';
    try {
      const res = await fetch('/db/rest/v1/rpc/open_kit_requests', {
        method: 'POST',
        credentials: 'omit',
        headers: { 'content-type': 'application/json' },
        body: '{}'
      });
      if (!res.ok) throw new Error(String(res.status));
      requests = (await res.json()) as Request[];
      state = 'ready';
    } catch {
      state = 'offline';
    }
  }

  onMount(async () => {
    let tab: Storage | null;
    try {
      tab = window.sessionStorage;
    } catch {
      tab = null;
    }
    if (learnerHere(tab)) {
      state = 'learner';
      return;
    }
    void load();
    signedIn =
      (await browserClient()
        .session()
        .catch(() => null)) !== null;
  });

  async function pay(r: Request) {
    error = '';
    if (method === 'po' && !goodPoNumber(po)) {
      error = t('checkout_fix_po');
      return;
    }
    sending = true;
    const client = browserClient();
    let reference: string;
    try {
      reference = await client.rpc<string>('create_sponsor_order', {
        p_request: r.id,
        p_method: method,
        p_po_number: method === 'po' ? po.trim() : null,
        p_anonymous: anonymous
      });
    } catch (err) {
      error =
        err instanceof AccountError && err.status < 500
          ? t('checkout_refused', { reason: err.message })
          : t('checkout_failed');
      sending = false;
      return;
    }
    if (method === 'card') {
      try {
        const session = await client.session();
        window.location.assign(await cardCheckout(fetch, session?.accessToken ?? '', reference));
        return;
      } catch {
        // The order is made; it can be paid from its page.
      }
    }
    window.location.assign(`${base}/store/order/#${reference}`);
  }
</script>

{#if state === 'loading'}
  <p>{t('sponsor_loading')}</p>
{:else if state === 'learner'}
  <p class="note">{t('store_learner')}</p>
{:else if state === 'offline'}
  <p role="alert">{t('sponsor_offline')}</p>
  <button type="button" class="button" onclick={load}>{t('store_try_again')}</button>
{:else}
  {#if provinces.length > 1}
    <label class="province">
      {t('checkout_province')}
      <select bind:value={province}>
        <option value="">{t('sponsor_all_provinces')}</option>
        {#each provinces as p (p)}<option value={p}>{p}</option>{/each}
      </select>
    </label>
  {/if}
  {#if shown.length === 0}
    <p>{t('sponsor_none')}</p>
  {/if}
  <ul class="requests">
    {#each shown as r (r.id)}
      <li>
        <h2>{r.school}</h2>
        <p class="muted">
          {[r.province, r.quintile ? t('sponsor_quintile', { q: r.quintile }) : '']
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p><strong>{r.qty} × {r.kit_name}</strong> · {money(r.each_cents * r.qty)}</p>
        <blockquote>{r.reason}</blockquote>
        {#if chosen !== r.id}
          {#if signedIn}
            <button type="button" class="button" onclick={() => (chosen = r.id)}>
              {t('sponsor_choose')}
            </button>
          {:else}
            <p><a href={`${base}/account/`}>{t('sponsor_sign_in')}</a></p>
          {/if}
        {:else}
          <fieldset>
            <legend>{t('checkout_how')}</legend>
            <label class="choice">
              <input type="radio" bind:group={method} value="card" />
              {t('checkout_card')}
            </label>
            <label class="choice">
              <input type="radio" bind:group={method} value="eft" />
              {t('checkout_eft')}
            </label>
            <label class="choice">
              <input type="radio" bind:group={method} value="po" />
              {t('checkout_po')}
            </label>
            {#if method === 'po'}
              <label>
                {t('checkout_po_number')}
                <input bind:value={po} maxlength="40" />
              </label>
            {/if}
            <label class="choice">
              <input type="checkbox" bind:checked={anonymous} />
              {t('sponsor_anonymous')}
            </label>
            <p class="muted">{t('sponsor_delivery_note')}</p>
            {#if error}<p role="alert">{error}</p>{/if}
            <button type="button" class="button" disabled={sending} onclick={() => pay(r)}>
              {method === 'card' ? t('checkout_place_card') : t('checkout_place')}
            </button>
          </fieldset>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  .note {
    background: var(--color-surface-2);
    padding: 0.5rem 0.75rem;
    border-radius: 0.5rem;
  }

  .province {
    display: grid;
    gap: 0.25rem;
    max-width: 20rem;
    margin-bottom: 1rem;
  }

  .province select {
    min-height: 2.75rem;
  }

  .requests {
    list-style: none;
    padding: 0;
    display: grid;
    gap: 1rem;
  }

  .requests > li {
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    padding: 0.75rem 1rem;
  }

  h2 {
    margin: 0 0 0.25rem;
    font-size: 1.15rem;
  }

  blockquote {
    margin: 0.5rem 0;
    padding-left: 0.75rem;
    border-left: 3px solid var(--color-border);
  }

  fieldset {
    display: grid;
    gap: 0.5rem;
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    padding: 0.75rem 1rem;
  }

  fieldset label {
    display: grid;
    gap: 0.25rem;
  }

  label.choice {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    min-height: 2.75rem;
  }

  fieldset input:not([type='radio']):not([type='checkbox']) {
    min-height: 2.75rem;
    max-width: 20rem;
  }
</style>
