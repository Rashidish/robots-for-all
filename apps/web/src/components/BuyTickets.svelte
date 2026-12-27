<script lang="ts">
  // Event builder EV-39, EV-41 (migration 0284): tickets on the public event card. Adults buy them
  // signed in, or with a name and email address only after saying they are 18 or older; a learner
  // signed in on this phone sees no tickets. Free tickets are made at once; a card payment opens the
  // payment provider's page (no card details reach us); a school books seats by invoice; anyone can
  // sponsor seats for learners who can't pay; a sold-out ticket has a waiting list that offers
  // freed seats in turn. The order's link is kept on this phone; the shop service and the database
  // check everything again. A Follow ticket (EV-FO-b3c) is marked as for following from home; the
  // Follow page shows only those (followOnly).
  import { onMount } from 'svelte';
  import { browserClient } from '../account/client';
  import { learnerHere } from '../store/cart';
  import TicketSeller from './TicketSeller.svelte';
  import {
    dbCall,
    keepLink,
    keepPlace,
    keptPlaces,
    rand,
    shopCall,
    TicketError,
    type TicketType,
    type WaitPlace
  } from '../competitions/tickets';

  interface Props {
    id: string;
    labels: Record<string, string>;
    /** Only the event's Follow tickets (the Follow page). */
    followOnly?: boolean;
  }
  let { id, labels, followOnly = false }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let types = $state<TicketType[] | null>(null);
  let learner = $state(false);
  let token = $state<string | null>(null);
  let chosen = $state<TicketType | null>(null);
  let waitlist = $state(false);
  let seats = $state('1');
  let name = $state('');
  let email = $state('');
  let adult = $state(false);
  let method = $state<'free' | 'card' | 'invoice'>('card');
  let sponsor = $state(false);
  let busy = $state(false);
  let error = $state('');
  let message = $state('');
  let places = $state<{ id: string; token: string; place: WaitPlace }[]>([]);

  const priceOf = (x: TicketType) =>
    x.kind === 'free'
      ? t('comp_tkt_kind_free')
      : `${rand(x.price_now + x.fee_now)}${x.fee_now ? ` ${t('comp_tkt_incl_fee')}` : ''}`;
  const total = $derived(
    chosen && chosen.kind === 'paid' ? (chosen.price_now + chosen.fee_now) * Number(seats || 0) : 0
  );

  async function loadPlaces() {
    const mine = keptPlaces().filter((p) => (types ?? []).some((x) => x.id === p.type));
    const out: typeof places = [];
    for (const p of mine) {
      try {
        const place = await dbCall<WaitPlace | null>('my_waitlist_place', {
          p_id: p.id,
          p_token: p.token
        });
        if (!place || place.done) keepPlace(null, p.id);
        else out.push({ id: p.id, token: p.token, place });
      } catch {
        // Offline: shown again next time.
      }
    }
    places = out;
  }

  async function load() {
    try {
      const all = (await dbCall<TicketType[]>('event_tickets', { p_comp: id })) ?? [];
      types = followOnly ? all.filter((x) => x.follow) : all;
      await loadPlaces();
    } catch {
      types = [];
    }
  }

  function choose(x: TicketType, wait: boolean) {
    chosen = x;
    waitlist = wait;
    seats = '1';
    sponsor = false;
    method = x.kind === 'free' ? 'free' : 'card';
    error = '';
    message = '';
  }

  const failed = (err: unknown) =>
    err instanceof TicketError && err.status !== 502 && err.message !== 'error'
      ? err.message
      : t('comp_event_need_connection');

  async function buy(e: SubmitEvent, offer: { id: string; token: string } | null = null) {
    e.preventDefault();
    if (!chosen) return;
    busy = true;
    error = '';
    try {
      if (waitlist && !offer) {
        const w = await shopCall<{ id: string; token: string }>(
          '/shop/tickets/waitlist',
          { type: chosen.id, seats: Number(seats), name, email, adult },
          token
        );
        keepPlace({ id: w.id, token: w.token, type: chosen.id });
        message = t('comp_tkt_waitlist_joined');
        chosen = null;
        await loadPlaces();
        return;
      }
      const o = await shopCall<{ reference: string; token: string; url?: string }>(
        '/shop/tickets',
        {
          type: chosen.id,
          seats: Number(seats),
          name,
          email,
          adult,
          method,
          sponsor,
          ...(offer ? { waitlist: offer.id, waitlist_token: offer.token } : {})
        },
        token
      );
      keepLink({ reference: o.reference, token: o.token });
      if (offer) keepPlace(null, offer.id);
      window.location.href = o.url ?? `ticket/#${o.reference}.${o.token}`;
    } catch (err) {
      error = failed(err);
    } finally {
      busy = false;
    }
  }

  onMount(async () => {
    try {
      learner = learnerHere(window.sessionStorage);
    } catch {
      learner = false;
    }
    if (learner) return;
    token =
      (
        await browserClient()
          .session()
          .catch(() => null)
      )?.accessToken ?? null;
    await load();
  });
</script>

{#if learner}
  <p class="muted">{t('comp_tkt_learner')}</p>
{:else if types && types.length > 0}
  <section class="buy" aria-labelledby={`tkt-${id}`} data-testid="buy-tickets">
    <h4 id={`tkt-${id}`}>{t('comp_tkt_buy_title')}</h4>
    {#if message}<p role="status">{message}</p>{/if}
    {#each places as p (p.id)}
      <p class="notice" data-testid="waitlist-place">
        {p.place.ticket}:
        {#if p.place.offer_until}
          {t('comp_tkt_offer_held')}
          {new Date(p.place.offer_until).toLocaleString('en-ZA', {
            dateStyle: 'medium',
            timeStyle: 'short'
          })}
          <button
            type="button"
            onclick={() => {
              const x = (types ?? []).find((y) => y.id === p.place.type);
              if (x) choose(x, false);
              seats = String(p.place.seats);
            }}
          >
            {t('comp_tkt_offer_take')}
          </button>
        {:else}
          {t('comp_tkt_waitlist_ahead')}: {p.place.ahead}
        {/if}
      </p>
    {/each}
    <ul class="types" role="list">
      {#each types as x (x.id)}
        <li>
          <strong>{x.name}</strong> · {priceOf(x)}
          {#if x.follow}<small data-testid="follow-ticket-note">
              ({t('comp_tkt_follow_note')})
            </small>{/if}
          {#if x.early_until && x.price_now < x.price_cents}
            <small>
              ({t('comp_tkt_early_note')}
              {new Date(x.early_until).toLocaleDateString('en-ZA', { dateStyle: 'medium' })})
            </small>
          {/if}
          {#if x.seller}<TicketSeller seller={x.seller} {labels} />{/if}
          <br />
          {#if !x.on_sale}
            <em>{t('comp_tkt_sales_closed')}</em>
          {:else if x.left > 0}
            <small>{t('comp_tkt_left')}: {x.left}</small>
            <button type="button" onclick={() => choose(x, false)}>{t('comp_tkt_get')}</button>
          {:else}
            <em>{t('comp_tkt_sold_out')}</em>
            <button type="button" onclick={() => choose(x, true)}>
              {t('comp_tkt_waitlist_join')}
            </button>
          {/if}
          {#if x.sponsorable && x.on_sale}
            <button
              type="button"
              onclick={() => {
                choose(x, false);
                sponsor = true;
              }}
            >
              {t('comp_tkt_sponsor')}
            </button>
          {/if}
        </li>
      {/each}
    </ul>

    {#if chosen}
      {@const offer = places.find((p) => p.place.type === chosen?.id && p.place.offer_until)}
      <form
        class="card"
        onsubmit={(e) => buy(e, offer && !waitlist ? { id: offer.id, token: offer.token } : null)}
        aria-label={chosen.name}
      >
        <p>
          <strong>{chosen.name}</strong>
          {#if sponsor}· {t('comp_tkt_sponsor_about')}{/if}
          {#if waitlist}· {t('comp_tkt_waitlist_about')}{/if}
        </p>
        <label class="field">
          {t('comp_tkt_seats')}
          <input
            type="number"
            min="1"
            max={chosen.max_per_order}
            bind:value={seats}
            required
            disabled={Boolean(offer) && !waitlist}
          />
        </label>
        <label class="field">
          {t('comp_tkt_your_name')}
          <input bind:value={name} maxlength="80" required autocomplete="name" />
        </label>
        {#if !token}
          <label class="field">
            {t('comp_tkt_email')}
            <input type="email" bind:value={email} required autocomplete="email" />
          </label>
          <p class="muted">{t('comp_tkt_email_about')}</p>
        {/if}
        {#if chosen.kind === 'paid' && !waitlist}
          <fieldset>
            <legend>{t('comp_tkt_pay_how')}</legend>
            <label class="check">
              <input type="radio" bind:group={method} value="card" />
              {t('comp_tkt_pay_card')}
            </label>
            {#if chosen.allow_invoice}
              <label class="check">
                <input type="radio" bind:group={method} value="invoice" disabled={!token} />
                {t('comp_tkt_pay_invoice')}
              </label>
              {#if !token}<p class="muted">{t('comp_tkt_invoice_sign_in')}</p>{/if}
            {/if}
          </fieldset>
          <p>{t('comp_tkt_total')}: <strong>{rand(total)}</strong></p>
        {/if}
        <label class="check">
          <input type="checkbox" bind:checked={adult} required />
          {t('comp_tkt_adult')}
        </label>
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        <div class="actions">
          <button type="submit" disabled={busy || !adult}>
            {waitlist
              ? t('comp_tkt_waitlist_join')
              : chosen.kind === 'free'
                ? t('comp_tkt_get_free')
                : method === 'invoice'
                  ? t('comp_tkt_book_invoice')
                  : t('comp_tkt_pay')}
          </button>
          <button type="button" onclick={() => (chosen = null)}>{t('comp_tkt_cancel_edit')}</button>
        </div>
        <p class="muted">{t('comp_tkt_privacy')}</p>
      </form>
    {/if}
  </section>
{/if}

<style>
  .buy {
    border-top: 1px solid var(--color-border);
    margin-top: var(--space-2);
    padding-top: var(--space-2);
  }
  .types {
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .types button {
    margin-top: 0.25rem;
  }
  .field {
    display: grid;
    gap: 0.25rem;
    margin-block: var(--space-2);
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  input:not([type='checkbox']):not([type='radio']) {
    min-height: 44px;
    width: 100%;
    max-width: 100%;
    box-sizing: border-box;
  }
  input[type='checkbox'],
  input[type='radio'] {
    min-height: 24px;
    min-width: 24px;
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    margin: 0;
  }
</style>
