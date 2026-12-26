<script lang="ts">
  // Event builder EV-47 (migrations 0288 to 0290): the organiser's event services on
  // /competitions/services/?c=<id>, or #S-… when coming back from the card checkout. The
  // organiser chooses the items and a package, sees the total, and orders by invoice or by card
  // (the shop service). While services are priced, the event opens only once they are paid.
  // EV-53 to EV-55, EV-61: a starter fills the cart; what a choice needs is added with a note,
  // clashes and a second scoring block must be resolved, and blocks that touch children's data
  // show their fixed rules. EV-56: a preview of event day (steps, each role's screens and a dry
  // run with made-up teams); EV-59: the cart saved as one of the organisation's own templates.
  // EV-74 (migration 0482): with &host=<organisation>, a co-host's organiser orders the services
  // it adds, on its own bill; an item another host has switched on is shown as taken.
  import { onDestroy, onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { rand } from '../competitions/tickets';
  import { cartReady, checkCart } from '../../../../packages/events/src/cart';
  import { preview, previewTemplate, type Sample } from '../../../../packages/events/src/preview';
  import type { DryRun } from '../../../../packages/events/src/dryrun';
  import {
    currentQuote,
    itemKey,
    referenceFromHash,
    servicesCheckout,
    type MenuItem,
    type ServicesMenu,
    type StarterCard
  } from '../competitions/services';

  interface Props {
    labels: Record<string, string>;
    starters?: StarterCard[];
    samples?: Record<string, Sample>;
  }
  interface MyTemplate {
    id: string;
    name: string;
    items: string[];
  }
  // EV-60: an offer of one of our templates to other organisers, and a listed one from others.
  interface MyOffer {
    id: string;
    template: string | null;
    name: string;
    status: 'in_review' | 'listed' | 'declined' | 'taken_down';
    note: string | null;
    uses: number;
  }
  interface Listed {
    id: string;
    name: string;
    about: string;
    items: string[];
    by: string;
    uses: number;
  }
  let { labels, starters = [], samples = {} }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let id = $state('');
  /** A co-host ordering for itself (EV-74); empty for the lead host. */
  let host = $state('');
  let menu = $state<ServicesMenu | null>(null);
  let chosen = $state<string[]>([]);
  let pkg = $state('');
  let participants = $state('0');
  let tickets = $state('0');
  let method = $state<'invoice' | 'card' | 'monthly'>('invoice');
  let changing = $state(false);
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let starter = $state('');
  let dry = $state<DryRun | null>(null);
  let dryFor = $state('');
  let mine = $state<MyTemplate[] | null>(null);
  let mineName = $state('');
  const STATUS_KEY: Record<MyOffer['status'], string> = {
    in_review: 'comp_svc_shared_status_in_review',
    listed: 'comp_svc_shared_status_listed',
    declined: 'comp_svc_shared_status_declined',
    taken_down: 'comp_svc_shared_status_taken_down'
  };
  let offers = $state<MyOffer[]>([]);
  let listed = $state<Listed[]>([]);
  let offerFor = $state('');
  let offerAbout = $state('');
  const liveOffer = (templateId: string) =>
    offers.find(
      (o) => o.template === templateId && (o.status === 'in_review' || o.status === 'listed')
    );

  const count = (v: string) => Math.max(0, Math.min(100000, Math.floor(Number(v) || 0)));
  const cart = $derived(checkCart(chosen));
  // EV-74: what another host has switched on is on the event already, so it is never ordered
  // again (a block it needs, say, is added by the cart and dropped here).
  const ordered = $derived(
    cart.items.filter((x) => !(menu?.items.some((i) => i.id === x && i.taken) ?? false))
  );
  const blocked = $derived(
    ordered.filter((x) => menu?.items.some((i) => i.id === x && !i.allowed) ?? false)
  );
  const ready = $derived(cartReady(cart) && blocked.length === 0);
  const q = $derived(
    menu ? currentQuote(menu, ordered, pkg || null, count(participants), count(tickets)) : null
  );
  // EV-79: an order by invoice must fit in the host's credit left; otherwise pay by card.
  const overLimit = $derived(
    menu?.invoice_left_cents != null && q !== null && q.to_pay_cents > menu.invoice_left_cents
  );
  $effect(() => {
    if (overLimit && method === 'invoice') method = 'card';
  });
  const name = (x: string) => t(itemKey(x));
  const day = $derived(preview(cart.items));
  const playable = $derived(previewTemplate(cart.items, samples));
  // A dry run belongs to the cart it played; a change to the cart clears it.
  const dryShown = $derived(dry && dryFor === cart.items.join(',') ? dry : null);

  async function tryDryRun() {
    if (!playable.template) return;
    const { dryRun } = await import('../../../../packages/events/src/dryrun');
    dry = dryRun(playable.template, { seed: 7, teams: 12 });
    dryFor = cart.items.join(',');
  }

  async function loadMine() {
    try {
      mine = await client.rpc<MyTemplate[]>('my_event_templates', { p_comp: id });
    } catch {
      // An event with no organisation keeps no templates: the section stays hidden.
      mine = null;
    }
    try {
      offers = (await client.rpc<MyOffer[] | null>('my_shared_templates', { p_comp: id })) ?? [];
    } catch {
      offers = [];
    }
    try {
      listed = (await client.rpc<Listed[] | null>('listed_event_templates', { p_comp: id })) ?? [];
    } catch {
      listed = [];
    }
  }

  async function offerMine(e: SubmitEvent) {
    e.preventDefault();
    const about = offerAbout.trim();
    if (about.length < 10 || about.length > 300) {
      error = t('comp_svc_shared_about_short');
      return;
    }
    busy = true;
    error = '';
    try {
      await client.rpc('offer_event_template', {
        p_comp: id,
        p_template: offerFor,
        p_about: about
      });
      message = t('comp_svc_shared_offered');
      offerFor = '';
      offerAbout = '';
      await loadMine();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  async function takeDownOffer(offerId: string) {
    busy = true;
    error = '';
    try {
      await client.rpc('take_down_my_shared_template', { p_comp: id, p_id: offerId });
      message = t('comp_svc_shared_taken_down');
      await loadMine();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  async function useListed(x: Listed) {
    chosen = [...x.items];
    message = t('comp_svc_shared_used');
    try {
      await client.rpc('count_shared_template_use', { p_comp: id, p_id: x.id });
    } catch {
      // The count is only the credit: the cart is filled either way.
    }
  }

  async function saveMine(e: SubmitEvent) {
    e.preventDefault();
    const n = mineName.trim();
    if (n.length < 2 || n.length > 80) {
      error = t('comp_svc_mine_name_short');
      return;
    }
    busy = true;
    error = '';
    try {
      await client.rpc('save_my_event_template', {
        p_comp: id,
        p_name: n,
        p_items: cart.items
      });
      message = t('comp_svc_mine_saved');
      mineName = '';
      await loadMine();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  async function deleteMine(templateId: string) {
    busy = true;
    error = '';
    try {
      await client.rpc('delete_my_event_template', { p_comp: id, p_id: templateId });
      message = t('comp_svc_mine_deleted');
      await loadMine();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  function useStarter() {
    const s = starters.find((x) => x.id === starter);
    if (s) chosen = [...s.items];
  }
  const inPackage = (itemId: string) =>
    menu?.packages.find((k) => k.id === pkg)?.items.includes(itemId) ?? false;
  const order = $derived(menu?.order ?? null);
  const showForm = $derived(!order || (order.status === 'awaiting_payment' && changing));

  function priceText(i: MenuItem) {
    if (!menu?.priced || i.price_cents === null || i.basis === 'free') return t('comp_svc_free');
    return `${rand(i.price_cents)} ${t(`comp_svc_basis_${i.basis}`)}`;
  }

  async function load() {
    try {
      menu = host
        ? await client.rpc<ServicesMenu>('cohost_services_menu', { p_comp: id, p_org: host })
        : await client.rpc<ServicesMenu>('event_services_menu', { p_comp: id });
      const o = menu.order;
      if (o) {
        chosen = o.lines.map((l) => l.id);
        pkg = o.package ?? '';
        participants = String(o.participants);
        tickets = String(o.tickets);
      }
      error = '';
    } catch (err) {
      error =
        err instanceof AccountError && err.status === 401
          ? t('comp_pass_sign_in')
          : err instanceof AccountError && err.status === 403
            ? t('comp_tkt_not_organiser')
            : t('comp_event_need_connection');
    }
  }

  function toggle(itemId: string, on: boolean) {
    chosen = on
      ? [...chosen.filter((x) => x !== itemId), itemId]
      : chosen.filter((x) => x !== itemId);
  }

  async function payByCard(reference: string) {
    const session = await client.session().catch(() => null);
    if (!session) {
      error = t('comp_pass_sign_in');
      return;
    }
    try {
      window.location.assign(await servicesCheckout(session.accessToken, reference));
    } catch (err) {
      error =
        err instanceof Error && err.message === 'card payments are not set up'
          ? t('comp_svc_card_off')
          : t('comp_error');
    }
  }

  async function place(e: SubmitEvent) {
    e.preventDefault();
    if (ordered.length === 0) {
      error = t('comp_svc_choose_one');
      return;
    }
    if (!ready) return;
    busy = true;
    error = '';
    message = '';
    try {
      const args = {
        p_comp: id,
        p: {
          items: ordered,
          package: pkg || null,
          participants: count(participants),
          tickets: count(tickets)
        },
        p_method: method
      };
      const placed = await client.rpc<{ reference: string; status: string; method: string }>(
        host ? 'place_cohost_services_order' : 'place_event_services_order',
        host ? { ...args, p_org: host } : args
      );
      changing = false;
      message = t('comp_svc_ordered');
      await load();
      if (placed.status === 'awaiting_payment' && placed.method === 'card')
        await payByCard(placed.reference);
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  async function cancel() {
    busy = true;
    error = '';
    try {
      if (host) await client.rpc('cancel_cohost_services_order', { p_comp: id, p_org: host });
      else await client.rpc('cancel_event_services_order', { p_comp: id });
      message = t('comp_svc_cancelled');
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  async function fromHash() {
    const ref = referenceFromHash(window.location.hash);
    if (!ref) return;
    try {
      const place = await client.rpc<{ competition: string; host: string | null } | null>(
        'event_services_order_place',
        { p_reference: ref }
      );
      if (place) {
        id = place.competition;
        host = place.host ?? '';
      }
    } catch {
      // Signed out or offline: the message below says so once the menu fails to load.
    }
  }

  onMount(async () => {
    const params = new URLSearchParams(window.location.search);
    id = params.get('c') ?? '';
    host = params.get('host') ?? '';
    if (!id) await fromHash();
    if (!id) {
      error = t('comp_tkt_not_organiser');
      return;
    }
    await load();
    if (menu && !host) await loadMine();
    window.addEventListener('hashchange', load);
  });
  onDestroy(() => {
    if (typeof window !== 'undefined') window.removeEventListener('hashchange', load);
  });
</script>

{#if error}
  <p class="error" role="alert">{error}</p>
{/if}
{#if message}
  <p class="notice" role="status">{message}</p>
{/if}
{#if menu && q}
  {#if menu.host}
    <p data-testid="services-host">
      {t('comp_svc_host_intro')} <strong>{menu.host.name}</strong>
    </p>
  {/if}
  {#if !menu.priced}
    <p>{t('comp_svc_not_priced')}</p>
  {/if}
  {#if menu.sponsor}
    <p>{t('comp_svc_sponsor')} <strong>{menu.sponsor}</strong></p>
  {/if}

  {#if order}
    <section class="card" aria-labelledby="svc-order">
      <h2 id="svc-order">{t('comp_svc_your_order')}</h2>
      <p>
        {t('comp_svc_reference')}: <strong>{order.reference}</strong> ·
        {t(`comp_svc_status_${order.status}`)} · {t('comp_svc_total')}: {rand(order.total_cents)}
      </p>
      <ul>
        {#each order.lines as l (l.id)}
          <li>
            {t(itemKey(l.id))}: {l.included ? t('comp_svc_in_package') : rand(l.cents)}
          </li>
        {/each}
      </ul>
      {#if order.status === 'paid'}
        <p>{t('comp_svc_paid_note')}</p>
      {:else}
        {#if order.method === 'invoice'}
          <p>{t('comp_svc_invoice_note')}</p>
          {#if order.invoice}
            <p>
              {t('comp_svc_invoice_number')}: <strong>{order.invoice.number}</strong> ·
              {t('comp_svc_invoice_due')}: {order.invoice.due_on}
              {#if order.invoice.overdue}
                · <strong>{t('comp_svc_invoice_overdue')}</strong>
              {/if}
            </p>
          {/if}
        {:else if order.method === 'monthly'}
          <p>{t('comp_svc_monthly_note')}</p>
        {:else if order.method === 'card'}
          <p>
            <button type="button" disabled={busy} onclick={() => payByCard(order.reference)}>
              {t('comp_svc_pay_now')}
            </button>
          </p>
        {/if}
        <p>
          <button type="button" class="secondary" disabled={busy} onclick={() => (changing = true)}>
            {t('comp_svc_change')}
          </button>
          <button type="button" class="secondary" disabled={busy} onclick={cancel}>
            {t('comp_svc_cancel')}
          </button>
        </p>
      {/if}
    </section>
  {/if}

  {#if showForm}
    {#if starters.length && !host}
      <h2 id="svc-starter">{t('comp_svc_starter')}</h2>
      <div class="row">
        <label>
          {t('comp_svc_starter_pick')}
          <select bind:value={starter}>
            <option value="">{t('comp_svc_starter_none')}</option>
            {#each starters as s (s.id)}
              <option value={s.id}>{s.title}</option>
            {/each}
          </select>
        </label>
        <button type="button" class="secondary" disabled={!starter} onclick={useStarter}>
          {t('comp_svc_starter_use')}
        </button>
      </div>
      {#if starter}
        <p class="muted">{starters.find((s) => s.id === starter)?.about}</p>
      {/if}
    {/if}
    <h2 id="svc-items">{t('comp_svc_items')}</h2>
    <form onsubmit={place}>
      <fieldset aria-labelledby="svc-items">
        {#each [['service', 'comp_svc_services'], ['block', 'comp_svc_blocks']] as [kind, heading] (kind)}
          <h3>{t(heading)}</h3>
          <ul class="plain">
            {#each menu.items.filter((i) => i.kind === kind && i.licence !== 'none') as i (i.id)}
              <li>
                <label>
                  <input
                    type="checkbox"
                    disabled={!i.allowed}
                    checked={cart.items.includes(i.id)}
                    onchange={(e) => toggle(i.id, e.currentTarget.checked)}
                  />
                  {t(itemKey(i.id))}
                </label>
                <span class="muted">
                  · {i.taken
                    ? t('comp_svc_taken')
                    : !i.allowed
                      ? t('comp_svc_not_included')
                      : inPackage(i.id)
                        ? t('comp_svc_in_package')
                        : i.licence === 'included'
                          ? t('comp_svc_in_licence')
                          : priceText(i)}
                </span>
              </li>
            {/each}
          </ul>
        {/each}
      </fieldset>
      <div data-testid="cart-checks" aria-live="polite">
        {#if cart.added.length}
          <p>{t('comp_svc_added')}</p>
          <ul>
            {#each cart.added as a (a.id)}
              <li>{name(a.id)} ({t('comp_svc_needed_by')} {name(a.for)})</li>
            {/each}
          </ul>
        {/if}
        {#if blocked.length}
          <p class="error">{t('comp_svc_needs_missing')} {blocked.map(name).join(', ')}</p>
        {/if}
        {#if cart.clashes.length}
          <p class="error">{t('comp_svc_clash')}</p>
          <ul>
            {#each cart.clashes as [a, b] (`${a}-${b}`)}
              <li>{name(a)} · {name(b)}</li>
            {/each}
          </ul>
        {/if}
        {#if cart.scoring.length > 1}
          <p class="error">{t('comp_svc_scoring_many')} {cart.scoring.map(name).join(', ')}</p>
        {/if}
        {#if cart.childData.length}
          <h3>{t('comp_svc_child_title')}</h3>
          <p>{t('comp_svc_child_intro')}</p>
          <ul>
            {#each cart.childData as c (c)}
              <li><strong>{name(c)}</strong>: {t(`comp_svc_child_${c}`)}</li>
            {/each}
          </ul>
        {/if}
      </div>
      {#if menu.packages.length}
        <label>
          {t('comp_svc_package')}
          <select bind:value={pkg}>
            <option value="">{t('comp_svc_no_package')}</option>
            {#each menu.packages as k (k.id)}
              <option value={k.id}>
                {k.name}{menu.priced && k.price_cents !== null ? ` (${rand(k.price_cents)})` : ''}
              </option>
            {/each}
          </select>
        </label>
      {/if}
      <label>
        {t('comp_svc_participants')}
        <input type="number" min="0" max="100000" inputmode="numeric" bind:value={participants} />
      </label>
      <label>
        {t('comp_svc_tickets')}
        <input type="number" min="0" max="100000" inputmode="numeric" bind:value={tickets} />
      </label>
      <dl>
        <dt>{t('comp_svc_subtotal')}</dt>
        <dd>{rand(q.subtotal_cents)}</dd>
        {#if q.discount_cents}
          <dt>{t('comp_svc_discount')}</dt>
          <dd>−{rand(q.discount_cents)}</dd>
        {/if}
        <dt>{t('comp_svc_to_pay')}</dt>
        <dd><strong>{rand(q.to_pay_cents)}</strong></dd>
      </dl>
      {#if q.to_pay_cents > 0}
        <fieldset>
          <legend>{t('comp_svc_pay_how')}</legend>
          <label>
            <input
              type="radio"
              name="svc-method"
              value="invoice"
              bind:group={method}
              disabled={overLimit}
            />
            {t('comp_svc_pay_invoice')}
          </label>
          {#if overLimit}
            <p>{t('comp_svc_invoice_over_limit')}</p>
          {/if}
          <label>
            <input type="radio" name="svc-method" value="card" bind:group={method} />
            {t('comp_svc_pay_card')}
          </label>
          {#if menu.monthly}
            <label>
              <input type="radio" name="svc-method" value="monthly" bind:group={method} />
              {t('comp_svc_pay_monthly')}
            </label>
          {/if}
        </fieldset>
      {/if}
      <button type="submit" disabled={busy || !ready}>{t('comp_svc_order')}</button>
    </form>
  {/if}

  {#if cart.items.length}
    <section class="card" aria-labelledby="svc-preview" data-testid="day-preview">
      <h2 id="svc-preview">{t('comp_svc_preview')}</h2>
      <p>{t('comp_svc_preview_intro')}</p>
      <ol>
        {#each day.steps as s (s.step)}
          <li>
            <strong>{t(`comp_svc_step_${s.step}`)}</strong>: {s.items.map(name).join(', ')}
          </li>
        {/each}
      </ol>
      <h3>{t('comp_svc_screens')}</h3>
      <ul>
        {#each day.roles as r (r.role)}
          <li><strong>{t(`comp_svc_role_${r.role}`)}</strong>: {r.items.map(name).join(', ')}</li>
        {/each}
      </ul>
      <h3>{t('comp_svc_dry_run')}</h3>
      {#if playable.missing.length}
        <p>{t('comp_svc_dry_missing')} {playable.missing.map(name).join(', ')}</p>
      {/if}
      {#if playable.none === 'no_scoring'}
        <p>{t('comp_svc_dry_no_scoring')}</p>
      {:else if playable.none === 'no_blocks'}
        <p>{t('comp_svc_dry_no_blocks')}</p>
      {:else}
        <p>{t('comp_svc_dry_run_intro')}</p>
        <p>
          <button type="button" class="secondary" onclick={tryDryRun}>
            {t('comp_svc_dry_run')}
          </button>
        </p>
        {#if dryShown}
          <div aria-live="polite" data-testid="dry-run">
            {#if dryShown.problems.length}
              <p class="error">{t('comp_svc_dry_problems')}</p>
              <ul>
                {#each dryShown.problems as p, i (i)}
                  <li>{p}</li>
                {/each}
              </ul>
            {:else}
              <p class="notice">{t('comp_svc_dry_ok')}</p>
            {/if}
            <dl>
              <dt>{t('comp_svc_dry_teams')}</dt>
              <dd>{dryShown.teams.length}</dd>
              <dt>{t('comp_svc_dry_ranked')}</dt>
              <dd>{dryShown.ranking.length}</dd>
              {#if dryShown.matches.length}
                <dt>{t('comp_svc_dry_matches')}</dt>
                <dd>{dryShown.matches.length}</dd>
              {/if}
              <dt>{t('comp_svc_dry_awards')}</dt>
              <dd>{dryShown.awards.length}</dd>
              <dt>{t('comp_svc_dry_certificates')}</dt>
              <dd>{dryShown.certificates}</dd>
            </dl>
          </div>
        {/if}
      {/if}
    </section>
  {/if}

  {#if mine}
    <section class="card" aria-labelledby="svc-mine" data-testid="my-templates">
      <h2 id="svc-mine">{t('comp_svc_mine')}</h2>
      <p>{t('comp_svc_mine_intro')}</p>
      {#if mine.length}
        <ul class="plain">
          {#each mine as m (m.id)}
            <li>
              <strong>{m.name}</strong> · {m.items.map(name).join(', ')}
              <span class="row">
                {#if showForm}
                  <button
                    type="button"
                    class="secondary"
                    disabled={busy}
                    onclick={() => (chosen = [...m.items])}
                  >
                    {t('comp_svc_mine_use')}
                  </button>
                {/if}
                <button
                  type="button"
                  class="secondary"
                  disabled={busy}
                  onclick={() => deleteMine(m.id)}
                >
                  {t('comp_svc_mine_delete')}
                </button>
                {#if !liveOffer(m.id)}
                  <button
                    type="button"
                    class="secondary"
                    disabled={busy}
                    onclick={() => {
                      offerFor = m.id;
                      offerAbout = '';
                    }}
                  >
                    {t('comp_svc_shared_offer')}
                  </button>
                {/if}
              </span>
              {#if offerFor === m.id}
                <form onsubmit={offerMine}>
                  <label>
                    {t('comp_svc_shared_about')}
                    <textarea maxlength="300" rows="3" bind:value={offerAbout}></textarea>
                  </label>
                  <p class="muted">{t('comp_svc_shared_offer_note')}</p>
                  <span class="row">
                    <button type="submit" disabled={busy}>{t('comp_svc_shared_send')}</button>
                    <button type="button" class="secondary" onclick={() => (offerFor = '')}>
                      {t('comp_svc_shared_cancel')}
                    </button>
                  </span>
                </form>
              {/if}
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted">{t('comp_svc_mine_none')}</p>
      {/if}
      {#if cart.items.length}
        <form onsubmit={saveMine}>
          <label>
            {t('comp_svc_mine_name')}
            <input type="text" maxlength="80" bind:value={mineName} />
          </label>
          <button type="submit" disabled={busy}>{t('comp_svc_mine_save')}</button>
        </form>
      {/if}
      {#if offers.length}
        <h3>{t('comp_svc_shared_mine')}</h3>
        <ul class="plain" data-testid="my-offers">
          {#each offers as o (o.id)}
            <li>
              <strong>{o.name}</strong> · {t(STATUS_KEY[o.status])}
              {#if o.status === 'listed'}· {t('comp_svc_shared_uses')} {o.uses}{/if}
              {#if o.note}<br /><span class="muted">{o.note}</span>{/if}
              {#if o.status === 'in_review' || o.status === 'listed'}
                <span class="row">
                  <button
                    type="button"
                    class="secondary"
                    disabled={busy}
                    onclick={() => takeDownOffer(o.id)}
                  >
                    {t('comp_svc_shared_take_down')}
                  </button>
                </span>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}

  {#if listed.length && showForm}
    <section class="card" aria-labelledby="svc-shared" data-testid="shared-templates">
      <h2 id="svc-shared">{t('comp_svc_shared')}</h2>
      <p>{t('comp_svc_shared_intro')}</p>
      <ul class="plain">
        {#each listed as x (x.id)}
          <li>
            <strong>{x.name}</strong> · {t('comp_svc_shared_by')}
            {x.by}
            <br />{x.about}
            <br /><span class="muted">{x.items.map(name).join(', ')}</span>
            <span class="row">
              <button type="button" class="secondary" disabled={busy} onclick={() => useListed(x)}>
                {t('comp_svc_shared_use')}
              </button>
            </span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
  <p><a href="../">{t('comp_svc_back_link')}</a></p>
{/if}
