<script lang="ts">
  // Kit store KS-d1 (spec KS-6): an admin of a verified no-fee school (quintile 1 to 3) asks for
  // kits for sponsors to pay for, with a short reason (shown to sponsors once a shop manager has
  // reviewed it) and the school's delivery address (never shown). Shown on the store page only
  // to adults the database lists such schools for. KS-d3: once sponsored kits arrive, the admin
  // confirms delivery with the number of learners who will use them; the sponsor is emailed.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import type { StoreKit } from '../store/cart';
  import { addressProblems, cleanAddress, emptyAddress, PROVINCES } from '../store/order';

  interface Request {
    id: string;
    kit_name: string;
    qty: number;
    reason: string;
    status: string;
    created_at: string;
    review_note: string | null;
    learners?: number | null;
  }
  interface School {
    organisation_id: string;
    name: string;
    quintile: number;
    requests: Request[];
  }
  interface Props {
    t: (key: string, vars?: Record<string, string | number>) => string;
    kits: StoreKit[];
    language: string;
    /** Sponsor a kit is a sub-switch (modules MOD-g4z): off, no new request; deliveries stay. */
    asking: boolean;
  }
  let { t, kits, language, asking }: Props = $props();

  let schools = $state<School[]>([]);
  let school = $state('');
  let kit = $state('');
  let qty = $state(1);
  let reason = $state('');
  let address = $state(emptyAddress());
  let problems = $state<string[]>([]);
  let error = $state('');
  let notice = $state('');
  let sending = $state(false);
  let learners = $state<Record<string, number>>({});
  const available = $derived(kits.filter((k) => k.status === 'available'));

  async function load() {
    try {
      schools = await browserClient().rpc<School[]>('my_kit_request_schools');
      if (!school && schools[0]) school = schools[0].organisation_id;
    } catch {
      schools = [];
    }
  }
  onMount(load);

  async function send(event: SubmitEvent) {
    event.preventDefault();
    problems = addressProblems(address);
    if (!kit) problems = [...problems, 'kitreq_fix_kit'];
    if (reason.trim().length < 10 || reason.trim().length > 300)
      problems = [...problems, 'kitreq_fix_reason'];
    if (problems.length > 0) return;
    sending = true;
    error = '';
    notice = '';
    try {
      await browserClient().rpc('request_kits', {
        p_org: school,
        p_kit: kit,
        p_qty: qty,
        p_reason: reason.trim(),
        p_ship_to: cleanAddress(address)
      });
      notice = t('kitreq_sent');
      reason = '';
      await load();
    } catch (err) {
      error =
        err instanceof AccountError && err.status < 500
          ? t('checkout_refused', { reason: err.message })
          : t('kitreq_failed');
    }
    sending = false;
  }

  async function withdraw(id: string) {
    error = '';
    try {
      await browserClient().rpc('withdraw_kit_request', { p_id: id });
      await load();
    } catch {
      error = t('kitreq_failed');
    }
  }
  async function confirm(id: string) {
    error = '';
    notice = '';
    const n = learners[id] ?? 0;
    if (!Number.isInteger(n) || n < 1 || n > 5000) {
      error = t('kitreq_fix_learners');
      return;
    }
    try {
      await browserClient().rpc('confirm_kit_delivery', { p_id: id, p_learners: n });
      notice = t('kitreq_thanks');
      await load();
    } catch {
      error = t('kitreq_failed');
    }
  }
  const date = (iso: string) => new Date(iso).toLocaleDateString(`${language}-ZA`);
</script>

{#if schools.length > 0}
  <section aria-labelledby="kitreq-title" class="kitreq">
    <h2 id="kitreq-title">{t('kitreq_title')}</h2>
    <p>{t('kitreq_intro')}</p>
    {#each schools as s (s.organisation_id)}
      {#if s.requests.length > 0}
        <h3>{s.name}</h3>
        <ul>
          {#each s.requests as r (r.id)}
            <li>
              {r.qty} × {r.kit_name} · {date(r.created_at)} · {t(`kitreq_status_${r.status}`)}
              {#if r.review_note}<br /><small>{r.review_note}</small>{/if}
              {#if r.status === 'in_review' || r.status === 'open'}
                <button type="button" class="link" onclick={() => withdraw(r.id)}>
                  {t('kitreq_withdraw')}
                </button>
              {/if}
              {#if r.status === 'delivered' && r.learners}
                <br /><small>{t('kitreq_delivered_learners', { n: r.learners })}</small>
                <br /><small>{t('kitreq_in_inventory')}</small>
              {/if}
              {#if r.status === 'sponsored'}
                <div class="arrived">
                  <small>{t('kitreq_arrived')}</small>
                  <label>
                    {t('kitreq_learners')}
                    <input
                      type="number"
                      inputmode="numeric"
                      min="1"
                      max="5000"
                      bind:value={learners[r.id]}
                    />
                  </label>
                  <button type="button" class="button" onclick={() => confirm(r.id)}>
                    {t('kitreq_confirm')}
                  </button>
                </div>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    {/each}

    {#if !asking}
      <p>{t('kitreq_off')}</p>
    {:else}
      <form onsubmit={send} novalidate>
        {#if schools.length > 1}
          <label>
            {t('kitreq_school')}
            <select bind:value={school}>
              {#each schools as s (s.organisation_id)}
                <option value={s.organisation_id}>{s.name}</option>
              {/each}
            </select>
          </label>
        {/if}
        <label>
          {t('kitreq_kit')}
          <select bind:value={kit} required>
            <option value="">{t('checkout_choose')}</option>
            {#each available as k (k.id)}<option value={k.id}>{k.name}</option>{/each}
          </select>
        </label>
        <label>
          {t('kitreq_qty')}
          <input type="number" inputmode="numeric" min="1" max="20" bind:value={qty} />
        </label>
        <label>
          {t('kitreq_reason')}
          <textarea bind:value={reason} maxlength="300" rows="3" required></textarea>
        </label>
        <p class="muted">{t('kitreq_reason_note')}</p>
        <fieldset>
          <legend>{t('checkout_address')}</legend>
          <label>
            {t('checkout_name')}
            <input bind:value={address.name} maxlength="120" required />
          </label>
          <label>
            {t('checkout_street')}
            <input bind:value={address.line1} maxlength="120" required />
          </label>
          <label>
            {t('checkout_more')}
            <input bind:value={address.line2} maxlength="120" />
          </label>
          <label>
            {t('checkout_town')}
            <input bind:value={address.town} maxlength="120" required />
          </label>
          <label>
            {t('checkout_province')}
            <select bind:value={address.province} required>
              <option value="">{t('checkout_choose')}</option>
              {#each PROVINCES as p (p)}
                <option value={p}>{t(`checkout_province_${p.toLowerCase()}`)}</option>
              {/each}
            </select>
          </label>
          <label>
            {t('checkout_postal')}
            <input bind:value={address.postal_code} inputmode="numeric" maxlength="4" required />
          </label>
          <label>
            {t('checkout_phone')}
            <input bind:value={address.phone} type="tel" maxlength="20" required />
          </label>
        </fieldset>
        {#if problems.length > 0}
          <ul role="alert">
            {#each problems as p (p)}<li>{t(p)}</li>{/each}
          </ul>
        {/if}
        {#if error}<p role="alert">{error}</p>{/if}
        {#if notice}<p role="status">{notice}</p>{/if}
        <button type="submit" class="button" disabled={sending}>{t('kitreq_send')}</button>
      </form>
    {/if}
  </section>
{/if}

<style>
  .kitreq {
    margin-top: 1.5rem;
  }

  form,
  fieldset {
    display: grid;
    gap: 0.6rem;
  }

  fieldset {
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    padding: 0.75rem 1rem;
  }

  label {
    display: grid;
    gap: 0.25rem;
  }

  input,
  select,
  textarea {
    max-width: 28rem;
  }

  input,
  select {
    min-height: 2.75rem;
  }

  .arrived {
    display: grid;
    gap: 0.4rem;
    margin: 0.5rem 0 0.75rem;
  }

  button.link {
    border: 0;
    background: none;
    padding: 0.5rem 0;
    text-decoration: underline;
    color: inherit;
    cursor: pointer;
  }
</style>
