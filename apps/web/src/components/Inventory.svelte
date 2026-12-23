<script lang="ts">
  // Inventory (docs/specs/inventory.md IN-1, IN-3, IN-4, IN-10, IN-11; IN-a2): an organisation's
  // kits, parts and consumables for its admins, teachers and coaches, and a family group's parents.
  // The last list opens offline; counts made offline wait on the phone and are sent when a
  // connection returns. Adding and changing items needs a connection. The server checks who may
  // do what, refuses learners, and refuses everything while the inventory module is off.
  import { onMount } from 'svelte';
  import { browserClient } from '../account/client';
  import InventoryBoards from './InventoryBoards.svelte';
  import InventoryTool from './InventoryTool.svelte';
  import InventoryReorder from './InventoryReorder.svelte';
  import {
    BROKEN_REASONS,
    CARE_STATES,
    CARE_THINGS,
    type CareForm,
    careChanged,
    careFrom,
    carePayload,
    needsCare,
    CONDITIONS,
    KINDS,
    SOURCES,
    cacheListing,
    cachedListing,
    ORGS_KEY,
    emptyForm,
    formFrom,
    formProblems,
    grouped,
    isLow,
    itemName,
    missingParts,
    pendingCounts,
    queueCount,
    sendCounts,
    toPayload,
    withPending,
    atCentre,
    centreTotals,
    ALL_CENTRES,
    NO_CENTRE,
    type Item,
    type ItemForm,
    type Listing
  } from '../inventory/inventory';

  interface Props {
    labels: Record<string, string>;
    /** Catalogue part ids and their names, for the part picker and item names. */
    partNames: Record<string, string>;
    /** Catalogue part ids and the rand range for one (IN-b3 shopping list). */
    prices?: Record<string, [number, number]>;
    /** The kit store page is built on this site (IN-b3 reorder). */
    storeOn?: boolean;
  }
  let { labels, partNames, prices = {}, storeOn = false }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const partName = (id: string) => partNames[id] ?? id;
  const partIds = $derived(
    Object.keys(partNames).sort((a, b) => partName(a).localeCompare(partName(b)))
  );

  interface Org {
    id: string;
    name: string;
  }
  interface Cls {
    id: string;
    name: string;
    organisation_id: string;
  }

  const client = browserClient();
  const store = (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })();

  type Phase = 'loading' | 'signin' | 'none' | 'ready' | 'off' | 'problem';
  let phase = $state<Phase>('loading');
  let user = '';
  let orgs = $state<Org[]>([]);
  let org = $state('');
  let classes = $state<Cls[]>([]);
  let base = $state<Listing | null>(null);
  let savedAt = $state('');
  let offline = $state(false);
  let waiting = $state(0);
  let note = $state('');
  let busy = $state(false);

  // `waiting` is read so the list updates as counts are queued and sent.
  const shown = $derived.by(() => {
    void waiting;
    return base ? withPending(base, pendingCounts(store, user, org)) : null;
  });
  const admin = $derived(shown?.admin ?? false);
  const orgClasses = $derived(classes.filter((c) => c.organisation_id === org));
  const className = (id: string | null) =>
    id ? (classes.find((c) => c.id === id)?.name ?? '') : t('inventory_shared');
  // Centres (IN-4a): a foundation's admins see each centre's inventory and totals.
  const centres = $derived(shown?.centres ?? []);
  let centreFilter = $state(ALL_CENTRES);
  const visible = $derived(atCentre(shown?.items ?? [], centreFilter));
  const totals = $derived(
    admin && centres.length > 0
      ? centreTotals(shown?.items ?? [], centres, t('inventory_centre_none'))
      : []
  );
  const centreName = (id: string | null | undefined) =>
    centres.find((c) => c.id === id)?.name ?? t('inventory_centre_none');
  const lowItems = $derived(visible.filter(isLow));
  const alertFor = (itemId: string) => shown?.alerts.find((a) => a.item_id === itemId);
  // Tools (IN-5): offered only while the tools sub-switch is on (lists from before say nothing).
  const kinds = $derived(KINDS.filter((k) => k !== 'tool' || shown?.tools === true));
  const overdue = $derived(shown?.tools ? (shown.overdue ?? []) : []);
  const itemById = (id: string) => shown?.items.find((i) => i.id === id);
  let staff = $state<{ user_id: string; display_name: string }[]>([]);
  async function loadStaff(id: string) {
    try {
      staff = await client.rpc('organisation_staff_list', { p_org: id });
    } catch {
      staff = [];
    }
  }
  $effect(() => {
    if (org && shown?.tools && !offline) void loadStaff(org);
  });
  async function toolChanged(done: string) {
    note = t(done);
    await load();
  }

  // --- Loading and sending ----------------------------------------------------------------------

  function refreshWaiting() {
    waiting = pendingCounts(store, user).length;
  }

  async function send() {
    if (!user || pendingCounts(store, user).length === 0) return;
    const r = await sendCounts(store, user, (fn, args) => client.rpc(fn, args));
    refreshWaiting();
    if (r.flagged > 0) note = t('inventory_flagged_note');
    if (r.dropped > 0) note = t('inventory_dropped_note');
  }

  async function load() {
    if (!org) return;
    const hit = cachedListing(store, user, org);
    if (hit) {
      base = hit.listing;
      savedAt = hit.at;
    }
    try {
      await send();
      const fresh = await client.rpc<Listing>('inventory_list', { p_org: org });
      const at = new Date().toISOString();
      cacheListing(store, user, org, fresh, at);
      base = fresh;
      savedAt = at;
      offline = false;
      phase = 'ready';
    } catch (err) {
      const status = (err as { status?: unknown }).status;
      const message = err instanceof Error ? err.message : '';
      if (/switched off/.test(message)) {
        phase = 'off';
      } else if (typeof status === 'number') {
        phase = base ? 'ready' : 'problem';
        note = t('inventory_problem');
      } else {
        offline = true;
        phase = base ? 'ready' : 'problem';
        note = t('inventory_offline');
      }
    }
    refreshWaiting();
  }

  onMount(() => {
    void (async () => {
      const s = await client.session().catch(() => null);
      if (!s) {
        phase = 'signin';
        return;
      }
      user = s.userId;
      refreshWaiting();
      try {
        const [o, k] = await Promise.all([
          client.select<{ organisations: Org | null }>(
            'organisation_staff',
            'organisations(id,name)'
          ),
          client.select<Cls>('classes', 'id,name,organisation_id', 'order=name')
        ]);
        orgs = o.flatMap((x) => (x.organisations ? [x.organisations] : []));
        classes = k;
        cacheOrgs();
      } catch {
        // Offline: the organisations seen last time on this phone.
        const kept = keptOrgs();
        orgs = kept.orgs;
        classes = kept.classes;
        offline = true;
      }
      if (orgs.length === 0) {
        phase = offline ? 'problem' : 'none';
        if (offline) note = t('inventory_offline');
        return;
      }
      org = orgs[0]?.id ?? '';
      await load();
    })();
    const online = () => void load();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  });

  function cacheOrgs() {
    try {
      store?.setItem(ORGS_KEY, JSON.stringify({ user, orgs, classes }));
    } catch {
      // Not kept: the page needs a connection next time.
    }
  }
  function keptOrgs(): { orgs: Org[]; classes: Cls[] } {
    try {
      const k = JSON.parse(store?.getItem(ORGS_KEY) ?? '{}') as {
        user?: string;
        orgs?: Org[];
        classes?: Cls[];
      };
      return k.user === user
        ? { orgs: k.orgs ?? [], classes: k.classes ?? [] }
        : { orgs: [], classes: [] };
    } catch {
      return { orgs: [], classes: [] };
    }
  }

  // --- Adding and changing ------------------------------------------------------------------------

  let editing = $state<string | null>(null);
  let form = $state<ItemForm>(emptyForm());
  let problems = $state<string[]>([]);
  let removing = $state<string | null>(null);

  function startAdd() {
    const centre = centreFilter !== ALL_CENTRES && centreFilter !== NO_CENTRE ? centreFilter : '';
    form = emptyForm(admin ? '' : (orgClasses[0]?.id ?? ''), centre);
    problems = [];
    editing = 'new';
  }
  function startEdit(i: Item) {
    form = formFrom(i);
    problems = [];
    editing = i.id;
  }
  function addKitPart() {
    form.kit_parts = [...form.kit_parts, { part: partIds[0] ?? '', expected: '1', missing: '0' }];
  }
  function dropKitPart(n: number) {
    form.kit_parts = form.kit_parts.filter((_, i) => i !== n);
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    problems = formProblems(form, admin);
    if (problems.length || busy) return;
    busy = true;
    try {
      await client.rpc('inventory_save', {
        p_org: org,
        p_id: editing === 'new' ? null : editing,
        p_item: toPayload(form, centres.length > 0)
      });
      editing = null;
      note = t('inventory_saved');
      await load();
    } catch (err) {
      note = t(
        typeof (err as { status?: unknown }).status === 'number'
          ? 'inventory_save_failed'
          : 'inventory_need_connection'
      );
    } finally {
      busy = false;
    }
  }

  async function act(fn: string, args: Record<string, unknown>, done: string) {
    if (busy) return;
    busy = true;
    try {
      await client.rpc(fn, args);
      note = t(done);
      await load();
    } catch (err) {
      note = t(
        typeof (err as { status?: unknown }).status === 'number'
          ? 'inventory_save_failed'
          : 'inventory_need_connection'
      );
    } finally {
      busy = false;
      removing = null;
    }
  }

  // --- Counting and stock take --------------------------------------------------------------------

  let counting = $state<string | null>(null);
  let countValue = $state('');
  let stock = $state<{ id: string | null; items: Item[]; at: number } | null>(null);
  /** The stock take's care check for the item on screen (board care BC-7). */
  let care = $state<CareForm | null>(null);
  const stepCare = (i: Item | undefined) => {
    care = i ? careFrom(i) : null;
  };

  /** The care check goes straight to the server; offline, it waits for the next stock take. */
  async function recordCare(i: Item, stocktake: string | null) {
    if (!care || !careChanged(i, care)) return;
    try {
      await client.rpc('inventory_care', {
        p_item: i.id,
        p_care: carePayload(care, needsCare(i)),
        p_stocktake: stocktake
      });
    } catch {
      note = t('inventory_care_waiting');
    }
  }
  let stockClass = $state('');

  function startCount(i: Item) {
    counting = i.id;
    countValue = String(i.quantity);
  }

  async function record(i: Item, value: string, stocktake: string | null) {
    const n = Number(value.trim());
    if (!/^\d+$/.test(value.trim()) || n > 100000) {
      note = t('inventory_bad_quantity');
      return false;
    }
    const seenItem = base?.items.find((x) => x.id === i.id) ?? i;
    queueCount(store, user, org, seenItem, n, stocktake);
    refreshWaiting();
    try {
      await send();
    } catch {
      // Waits on the phone.
    }
    if (pendingCounts(store, user, org).length > 0) note = t('inventory_waiting_note');
    return true;
  }

  async function saveCount(e: SubmitEvent, i: Item) {
    e.preventDefault();
    if (await record(i, countValue, null)) {
      counting = null;
      await load();
    }
  }

  async function startStock() {
    if (!shown) return;
    const cls = admin ? null : stockClass || orgClasses[0]?.id || null;
    if (!admin && !cls) return;
    let id: string | null = null;
    try {
      id = await client.rpc<string>('inventory_stocktake_start', { p_org: org, p_class: cls });
    } catch (err) {
      if (typeof (err as { status?: unknown }).status === 'number') {
        note = t('inventory_save_failed');
        return;
      }
      // Offline: the counts still wait and are sent later, without a dated stock take.
    }
    const items = visible.filter((i) => admin || i.class_id === cls);
    stock = { id, items, at: 0 };
    countValue = String(items[0]?.quantity ?? 0);
    stepCare(items[0]);
  }

  async function stockNext(e: SubmitEvent) {
    e.preventDefault();
    if (!stock) return;
    const i = stock.items[stock.at];
    if (i && !(await record(i, countValue, stock.id))) return;
    if (i && !offline) await recordCare(i, stock.id);
    if (stock.at + 1 < stock.items.length) {
      stock.at += 1;
      countValue = String(stock.items[stock.at]?.quantity ?? 0);
      stepCare(stock.items[stock.at]);
      return;
    }
    await finishStock();
  }

  async function finishStock() {
    if (!stock) return;
    const id = stock.id;
    stock = null;
    if (id && pendingCounts(store, user, org).length === 0) {
      try {
        const n = await client.rpc<number>('inventory_stocktake_finish', { p_id: id });
        note = `${t('inventory_stock_done')} ${n}`;
      } catch {
        note = t('inventory_waiting_note');
      }
    } else {
      note = t('inventory_waiting_note');
    }
    await load();
  }

  const when = (iso: string) => (iso ? iso.slice(0, 16).replace('T', ' ') : '');
</script>

{#snippet careFields(c: CareForm, things: boolean)}
  <label class="field">
    {t('inventory_condition')}
    <select bind:value={c.condition}>
      {#each CONDITIONS as v (v)}
        <option value={v}>{t(`inventory_condition_${v}`)}</option>
      {/each}
    </select>
  </label>
  {#if c.condition === 'broken'}
    <label class="field">
      {t('inventory_broken_reason')}
      <select bind:value={c.broken_reason}>
        <option value="">{t('inventory_broken_choose')}</option>
        {#each BROKEN_REASONS as r (r)}
          <option value={r}>{t(`inventory_broken_${r}`)}</option>
        {/each}
      </select>
    </label>
  {/if}
  {#if things}
    <fieldset class="care" data-testid="inventory-care">
      <legend>{t('inventory_care_title')}</legend>
      {#each CARE_THINGS as thing (thing)}
        <label class="field">
          {t(`inventory_${thing}`)}
          <select bind:value={c[thing]}>
            <option value="">{t('inventory_care_none')}</option>
            {#each CARE_STATES as v (v)}
              <option value={v}>{t(`inventory_care_${v}`)}</option>
            {/each}
          </select>
        </label>
      {/each}
    </fieldset>
  {/if}
{/snippet}

<section class="inventory" aria-live="polite">
  {#if phase === 'loading'}
    <p>{t('inventory_loading')}</p>
  {:else if phase === 'signin'}
    <p>{t('inventory_signin')}</p>
    <p><a href="/me/">{t('inventory_signin_link')}</a></p>
  {:else if phase === 'none'}
    <p>{t('inventory_none')}</p>
  {:else if phase === 'off'}
    <p>{t('inventory_off')}</p>
  {:else if phase === 'problem'}
    <p>{note || t('inventory_problem')}</p>
  {:else if shown}
    {#if orgs.length > 1}
      <label class="field">
        {t('inventory_organisation')}
        <select
          bind:value={org}
          onchange={() => {
            centreFilter = ALL_CENTRES;
            void load();
          }}
        >
          {#each orgs as o (o.id)}
            <option value={o.id}>{o.name}</option>
          {/each}
        </select>
      </label>
    {/if}

    {#if offline}
      <p class="notice">{t('inventory_offline')} {t('inventory_saved_at')} {when(savedAt)}</p>
    {/if}
    {#if waiting > 0}
      <p class="notice">
        {t('inventory_waiting')}
        {waiting}
        <button type="button" onclick={() => void load()}>{t('inventory_sync')}</button>
      </p>
    {/if}
    {#if note}<p class="note">{note}</p>{/if}

    {#if lowItems.length > 0}
      <section class="low">
        <h2>{t('inventory_low_title')}</h2>
        <ul>
          {#each lowItems as i (i.id)}
            {@const a = alertFor(i.id)}
            <li>
              {itemName(i, partName)}: {i.quantity} ({t('inventory_reorder_at')}
              {i.reorder_level})
              {#if a && admin}
                <button
                  type="button"
                  onclick={() =>
                    void act('inventory_alert_seen', { p_alert: a.id }, 'inventory_alert_done')}
                >
                  {t('inventory_alert_seen')}
                </button>
              {/if}
            </li>
          {/each}
        </ul>
        <InventoryReorder
          {client}
          {labels}
          {org}
          items={shown.items}
          {partName}
          {prices}
          {storeOn}
          {offline}
        />
      </section>
    {/if}

    {#if stock}
      <section class="stock">
        <h2>{t('inventory_stock_title')}</h2>
        {#if stock.items.length === 0}
          <p>{t('inventory_empty')}</p>
          <button type="button" onclick={() => void finishStock()}>
            {t('inventory_stock_finish')}
          </button>
        {:else}
          {@const i = stock.items[stock.at]}
          {#if i}
            <p class="muted">{stock.at + 1} / {stock.items.length}</p>
            <form onsubmit={stockNext}>
              <p class="name">{itemName(i, partName)}</p>
              {#if i.place}<p class="muted">{i.place}</p>{/if}
              <label class="field">
                {t('inventory_count_now')}
                <input type="text" inputmode="numeric" pattern="[0-9]*" bind:value={countValue} />
              </label>
              {#if care && !offline}
                {@render careFields(care, needsCare(i))}
              {/if}
              <div class="row">
                <button type="submit">{t('inventory_stock_next')}</button>
                <button type="button" onclick={() => void finishStock()}>
                  {t('inventory_stock_finish')}
                </button>
              </div>
            </form>
          {/if}
        {/if}
      </section>
    {:else if editing}
      <form class="edit" onsubmit={save}>
        <h2>{t(editing === 'new' ? 'inventory_add_title' : 'inventory_change_title')}</h2>
        <fieldset>
          <legend>{t('inventory_kind')}</legend>
          {#each kinds as k (k)}
            <label class="choice">
              <input type="radio" bind:group={form.kind} value={k} />
              {t(`inventory_kind_${k}`)}
            </label>
          {/each}
        </fieldset>
        <label class="field">
          {t('inventory_part')}
          <select bind:value={form.part}>
            <option value="">{t('inventory_part_none')}</option>
            {#each partIds as p (p)}
              <option value={p}>{partName(p)}</option>
            {/each}
          </select>
        </label>
        {#if !form.part}
          <label class="field">
            {t('inventory_name')}
            <input type="text" maxlength="60" bind:value={form.name} />
          </label>
        {/if}
        <label class="field">
          {t('inventory_quantity')}
          <input type="text" inputmode="numeric" pattern="[0-9]*" bind:value={form.quantity} />
        </label>
        <label class="field">
          {t('inventory_place')}
          <input type="text" maxlength="40" bind:value={form.place} />
        </label>
        {@render careFields(form, needsCare({ kind: form.kind, part: form.part || null }))}
        <label class="field">
          {t('inventory_source')}
          <select bind:value={form.source}>
            <option value="">{t('inventory_source_none')}</option>
            {#each SOURCES as s (s)}
              <option value={s}>{t(`inventory_source_${s}`)}</option>
            {/each}
          </select>
        </label>
        {#if form.kind === 'tool'}
          <label class="choice">
            <input type="checkbox" bind:checked={form.adult_only} />
            {t('inventory_tool_adult_only')}
          </label>
        {/if}
        {#if form.kind === 'consumable'}
          <label class="field">
            {t('inventory_reorder')}
            <input
              type="text"
              inputmode="numeric"
              pattern="[0-9]*"
              bind:value={form.reorder_level}
            />
          </label>
        {/if}
        <label class="field">
          {t('inventory_class')}
          <select bind:value={form.class_id}>
            {#if admin}<option value="">{t('inventory_shared')}</option>{/if}
            {#each orgClasses as c (c.id)}
              <option value={c.id}>{c.name}</option>
            {/each}
          </select>
        </label>
        {#if centres.length > 0}
          {#if form.class_id}
            <p class="muted">{t('inventory_centre_from_class')}</p>
          {:else}
            <label class="field">
              {t('inventory_centre')}
              <select bind:value={form.centre_id} data-testid="inventory-centre">
                <option value="">{t('inventory_centre_none')}</option>
                {#each centres as c (c.id)}
                  <option value={c.id}>{c.name}</option>
                {/each}
              </select>
            </label>
          {/if}
        {/if}
        {#if form.kind === 'kit'}
          <fieldset>
            <legend>{t('inventory_kit_parts')}</legend>
            {#each form.kit_parts as p, n (n)}
              <div class="kitpart">
                <label class="field">
                  {t('inventory_part')}
                  <select bind:value={p.part}>
                    {#each partIds as id (id)}
                      <option value={id}>{partName(id)}</option>
                    {/each}
                  </select>
                </label>
                <label class="field small">
                  {t('inventory_kit_expected')}
                  <input type="text" inputmode="numeric" pattern="[0-9]*" bind:value={p.expected} />
                </label>
                <label class="field small">
                  {t('inventory_kit_missing')}
                  <input type="text" inputmode="numeric" pattern="[0-9]*" bind:value={p.missing} />
                </label>
                <button type="button" onclick={() => dropKitPart(n)}>
                  {t('inventory_kit_drop')}
                </button>
              </div>
            {/each}
            <button type="button" onclick={addKitPart}>{t('inventory_kit_add')}</button>
          </fieldset>
        {/if}
        {#if problems.length}
          <ul class="problems">
            {#each problems as p (p)}<li>{t(p)}</li>{/each}
          </ul>
        {/if}
        <div class="row">
          <button type="submit" disabled={busy}>{t('inventory_save')}</button>
          <button type="button" onclick={() => (editing = null)}>{t('inventory_cancel')}</button>
        </div>
      </form>
    {:else}
      {#if centres.length > 0}
        <label class="field">
          {t('inventory_centre')}
          <select bind:value={centreFilter} data-testid="inventory-centre-filter">
            <option value={ALL_CENTRES}>{t('inventory_centre_all')}</option>
            {#each centres as c (c.id)}
              <option value={c.id}>{c.name}</option>
            {/each}
            <option value={NO_CENTRE}>{t('inventory_centre_none')}</option>
          </select>
        </label>
      {/if}
      {#if totals.length > 0 && centreFilter === ALL_CENTRES}
        <section class="group" data-testid="inventory-centre-totals">
          <h2>{t('inventory_centres_title')}</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">{t('inventory_centre')}</th>
                <th scope="col">{t('inventory_centres_items')}</th>
                <th scope="col">{t('inventory_centres_low')}</th>
              </tr>
            </thead>
            <tbody>
              {#each totals as row (row.centre)}
                <tr>
                  <th scope="row">
                    <button type="button" class="link" onclick={() => (centreFilter = row.centre)}>
                      {row.name}
                    </button>
                  </th>
                  <td>{row.items}</td>
                  <td>{row.low}</td>
                </tr>
              {/each}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{t('inventory_centres_total')}</th>
                <td>{totals.reduce((n, r) => n + r.items, 0)}</td>
                <td>{totals.reduce((n, r) => n + r.low, 0)}</td>
              </tr>
            </tfoot>
          </table>
        </section>
      {/if}
      <div class="row">
        <button
          type="button"
          onclick={startAdd}
          disabled={offline || (!admin && orgClasses.length === 0)}
        >
          {t('inventory_add')}
        </button>
        {#if !admin && orgClasses.length > 1}
          <label class="field inline">
            {t('inventory_class')}
            <select bind:value={stockClass}>
              {#each orgClasses as c (c.id)}
                <option value={c.id}>{c.name}</option>
              {/each}
            </select>
          </label>
        {/if}
        <button
          type="button"
          onclick={() => void startStock()}
          disabled={!admin && orgClasses.length === 0}
        >
          {t('inventory_stock_start')}
        </button>
      </div>
      {#if shown.stocktake?.finished_at}
        <p class="muted">
          {t('inventory_last_stock')}
          {when(shown.stocktake.finished_at)} ({shown.stocktake.counted})
        </p>
      {/if}

      {#if visible.length === 0}
        <p>{t('inventory_empty')}</p>
      {/if}
      {#if overdue.length > 0}
        <section class="low" data-testid="inventory-overdue">
          <h2>{t('inventory_overdue_title')}</h2>
          <ul>
            {#each overdue as o (o.id)}
              {@const tool = itemById(o.item_id)}
              <li>
                {tool ? itemName(tool, partName) : ''}: {o.out_to} ({t('inventory_overdue_due')}
                {o.due_on})
              </li>
            {/each}
          </ul>
        </section>
      {/if}
      <InventoryBoards {client} {labels} {org} {offline} />
      {#each grouped(visible, partName) as g (g.kind)}
        <section class="group">
          <h2>{t(`inventory_group_${g.kind}`)}</h2>
          <ul class="items">
            {#each g.items as i (i.id)}
              <li class:low={isLow(i)}>
                <div class="top">
                  <span class="name">{itemName(i, partName)}</span>
                  <span class="qty">{i.quantity}</span>
                </div>
                <p class="muted">
                  {className(i.class_id)}{#if centres.length > 0}
                    · {centreName(i.centre_id)}{/if}{#if i.place}
                    · {i.place}{/if} · {t(`inventory_condition_${i.condition}`)}{#if i.source}
                    · {t(`inventory_source_${i.source}`)}{/if}
                </p>
                {#if i.kind === 'tool'}
                  <InventoryTool
                    {client}
                    {labels}
                    item={i}
                    {staff}
                    classes={orgClasses}
                    {offline}
                    onchange={toolChanged}
                  />
                {/if}
                {#if missingParts(i).length > 0}
                  <p>
                    {t('inventory_kit_missing_list')}
                    {missingParts(i)
                      .map((p) => `${partName(p.part)} × ${p.missing}`)
                      .join(', ')}
                  </p>
                {/if}
                {#if i.flagged}
                  <p class="flag">
                    {t('inventory_flagged')}
                    {#if i.may_change}
                      <button
                        type="button"
                        onclick={() =>
                          void act(
                            'inventory_clear_flag',
                            { p_item: i.id },
                            'inventory_flag_cleared'
                          )}
                      >
                        {t('inventory_flag_ok')}
                      </button>
                    {/if}
                  </p>
                {/if}
                {#if counting === i.id}
                  <form class="row" onsubmit={(e) => void saveCount(e, i)}>
                    <label class="field inline">
                      {t('inventory_count_now')}
                      <input
                        type="text"
                        inputmode="numeric"
                        pattern="[0-9]*"
                        bind:value={countValue}
                      />
                    </label>
                    <button type="submit">{t('inventory_save')}</button>
                    <button type="button" onclick={() => (counting = null)}>
                      {t('inventory_cancel')}
                    </button>
                  </form>
                {:else}
                  <div class="row">
                    <button type="button" onclick={() => startCount(i)}>
                      {t('inventory_count')}
                    </button>
                    {#if i.may_change && !offline}
                      <button type="button" onclick={() => startEdit(i)}>
                        {t('inventory_change')}
                      </button>
                    {/if}
                    {#if admin && !offline}
                      {#if removing === i.id}
                        <button
                          type="button"
                          onclick={() =>
                            void act('inventory_remove', { p_item: i.id }, 'inventory_removed')}
                        >
                          {t('inventory_remove_sure')}
                        </button>
                      {:else}
                        <button type="button" onclick={() => (removing = i.id)}>
                          {t('inventory_remove')}
                        </button>
                      {/if}
                    {/if}
                  </div>
                {/if}
              </li>
            {/each}
          </ul>
        </section>
      {/each}
    {/if}
  {/if}
</section>

<style>
  .inventory {
    max-width: 40rem;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin: 0.5rem 0;
  }
  .field.inline {
    flex-direction: row;
    align-items: center;
    flex-wrap: wrap;
  }
  .field.small input {
    max-width: 6rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
    margin: 0.5rem 0;
  }
  .items {
    list-style: none;
    padding: 0;
  }
  .items li {
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    padding: 0.5rem 0.75rem;
    margin: 0.5rem 0;
    background: var(--color-surface);
  }
  .items li.low {
    border-color: var(--color-error);
  }
  .top {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .name {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .qty {
    font-weight: 700;
  }
  .muted {
    color: var(--color-muted);
  }
  .notice,
  .flag {
    background: var(--color-soft);
    color: var(--color-on-soft);
    padding: 0.5rem;
    border-radius: 0.5rem;
  }
  .problems {
    color: var(--color-error);
  }
  .kitpart {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: flex-end;
    border-bottom: 1px solid var(--color-border);
    padding-bottom: 0.5rem;
  }
  .choice {
    display: inline-flex;
    gap: 0.25rem;
    margin-right: 1rem;
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    margin: 0.5rem 0;
    min-width: 0;
  }
  select,
  input {
    max-width: 100%;
  }
  table {
    border-collapse: collapse;
    width: 100%;
  }
  th,
  td {
    text-align: left;
    padding: 0.25rem 0.5rem;
    border-bottom: 1px solid var(--color-border);
  }
  .link {
    background: none;
    border: none;
    padding: 0;
    color: var(--color-link);
    text-decoration: underline;
    font: inherit;
    cursor: pointer;
    min-height: 2.75rem;
  }
</style>
