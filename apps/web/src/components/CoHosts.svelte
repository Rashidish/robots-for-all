<script lang="ts">
  // Event builder EV-62 (EV-l2a; migration 0305): co-hosted events on /competitions/cohosts/.
  // With ?c=<id>: the lead host makes one-time co-host codes, removes co-hosts and chooses whose
  // branding leads; each host sees only its own teams. Without: join an event with a code, and the
  // events your organisations co-host. The database checks every step. EV-PAY-c3 (migration 0479):
  // a co-host's organiser sees its own ticket dashboard and payout statement here. EV-PAY-c4
  // (migration 0480): and orders the event services it adds, billed to its own organisation.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import CohostServices from './CohostServices.svelte';
  import TicketMoney from './TicketMoney.svelte';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  interface Cohost {
    id: string;
    organisation: string | null;
    name: string | null;
    status: 'invited' | 'joined';
    code: string | null;
  }
  interface Hosts {
    can_edit: boolean;
    lead: string;
    brand_lead: string | null;
    mine: string[];
    cohosts: Cohost[];
  }
  interface Report {
    organisation: string;
    teams: { name: string; members: number; entries: number }[];
  }
  interface Cohosted {
    id: string;
    name: string;
    organisation: string;
    as: string;
    lead: string;
  }
  interface Org {
    organisations: { id: string; name: string; kind: string } | null;
  }

  let id = $state('');
  let signedIn = $state(false);
  let hosts = $state<Hosts | null>(null);
  let reports = $state<Report[]>([]);
  let events = $state<Cohosted[]>([]);
  let orgs = $state<{ id: string; name: string }[]>([]);
  let code = $state('');
  let joinOrg = $state('');
  let brand = $state('');
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let leadOrg = $state('');

  const joined = $derived(hosts?.cohosts.filter((h) => h.status === 'joined') ?? []);

  async function loadEvent() {
    hosts = await client.rpc<Hosts | null>('event_cohosts', { p_comp: id });
    if (!hosts) {
      error = t('comp_host_not_yours');
      return;
    }
    brand = hosts.brand_lead ?? '';
    const asked = hosts.can_edit ? [leadOrg].filter(Boolean) : hosts.mine;
    reports = await Promise.all(
      asked.map((o) => client.rpc<Report>('cohost_report', { p_comp: id, p_org: o }))
    );
  }

  async function loadMine() {
    const [o, e] = await Promise.all([
      client.select<Org>('organisation_staff', 'organisations(id,name,kind)'),
      client.rpc<Cohosted[] | null>('my_cohosted_events')
    ]);
    orgs = o
      .filter((x) => x.organisations && x.organisations.kind !== 'family')
      .map((x) => ({ id: x.organisations?.id ?? '', name: x.organisations?.name ?? '' }));
    if (!joinOrg && orgs[0]) joinOrg = orgs[0].id;
    events = e ?? [];
  }

  async function run(fn: () => Promise<unknown>, done: string) {
    busy = true;
    error = '';
    message = '';
    try {
      await fn();
      message = done;
      if (id) await loadEvent();
      else await loadMine();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  const invite = () =>
    run(() => client.rpc<string>('invite_cohost', { p_comp: id }), t('comp_host_code_made'));
  const remove = (h: Cohost) =>
    run(() => client.rpc('remove_cohost', { p_comp: id, p_id: h.id }), t('comp_host_removed'));
  const leave = (o: string) =>
    run(() => client.rpc('leave_cohost', { p_comp: id, p_org: o }), t('comp_host_left'));

  function saveBrand(e: SubmitEvent) {
    e.preventDefault();
    void run(
      () => client.rpc('set_brand_lead', { p_comp: id, p_org: brand || null }),
      t('comp_host_brand_saved')
    );
  }

  function join(e: SubmitEvent) {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (!/^[A-Z0-9]+$/.test(c) || c.length !== 8 || !joinOrg) {
      error = t('comp_host_code_bad');
      return;
    }
    void run(
      () => client.rpc<string>('join_as_cohost', { p_code: c, p_org: joinOrg }),
      t('comp_host_joined')
    ).then(() => {
      if (!error) code = '';
    });
  }

  onMount(async () => {
    id = new URLSearchParams(location.search).get('c') ?? '';
    const session = await client.session().catch(() => null);
    signedIn = session !== null;
    if (!signedIn) return;
    try {
      if (id) {
        const mine = await client.rpc<{ id: string; organisation_id: string }[]>('my_competitions');
        leadOrg = mine.find((c) => c.id === id)?.organisation_id ?? '';
        await loadEvent();
      } else await loadMine();
    } catch {
      error = t('comp_event_need_connection');
    }
  });
</script>

{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if message}<p class="notice" role="status">{message}</p>{/if}

{#if !signedIn}
  <p>{t('comp_host_sign_in')}</p>
{:else if id && hosts}
  <section class="card" aria-labelledby="host-list">
    <h2 id="host-list">{t('comp_host_hosts')}</h2>
    <p>{t('comp_host_lead')} <strong>{hosts.lead}</strong></p>
    {#if hosts.cohosts.length}
      <ul class="plain" data-testid="cohosts">
        {#each hosts.cohosts as h (h.id)}
          <li>
            {#if h.status === 'joined'}
              <strong>{h.name}</strong>
            {:else}
              {t('comp_host_waiting')} <strong class="code">{h.code}</strong>
            {/if}
            {#if hosts.can_edit}
              <button type="button" class="secondary" disabled={busy} onclick={() => remove(h)}>
                {h.status === 'joined' ? t('comp_host_remove') : t('comp_host_cancel')}
              </button>
            {:else if h.organisation && hosts.mine.includes(h.organisation)}
              <button
                type="button"
                class="secondary"
                disabled={busy}
                onclick={() => h.organisation && leave(h.organisation)}
              >
                {t('comp_host_leave')}
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">{t('comp_host_none')}</p>
    {/if}
    {#if hosts.can_edit}
      <p>{t('comp_host_invite_intro')}</p>
      <button type="button" disabled={busy} onclick={invite}>{t('comp_host_invite')}</button>
    {/if}
  </section>

  {#if hosts.can_edit}
    <section class="card" aria-labelledby="host-brand">
      <h2 id="host-brand">{t('comp_host_brand')}</h2>
      <p>{t('comp_host_brand_intro')}</p>
      <form onsubmit={saveBrand}>
        <label>
          {t('comp_host_brand_lead')}
          <select bind:value={brand}>
            <option value="">{hosts.lead}</option>
            {#each joined as h (h.id)}
              {#if h.organisation}<option value={h.organisation}>{h.name}</option>{/if}
            {/each}
          </select>
        </label>
        <button type="submit" disabled={busy}>{t('comp_host_brand_save')}</button>
      </form>
    </section>
  {/if}

  {#each reports as r (r.organisation)}
    <section class="card" aria-label={r.organisation} data-testid="host-report">
      <h2>{t('comp_host_report')} {r.organisation}</h2>
      <p class="muted">{t('comp_host_report_intro')}</p>
      {#if r.teams.length}
        <table>
          <thead>
            <tr>
              <th scope="col">{t('comp_host_team')}</th>
              <th scope="col">{t('comp_host_members')}</th>
              <th scope="col">{t('comp_host_entries')}</th>
            </tr>
          </thead>
          <tbody>
            {#each r.teams as x (x.name)}
              <tr><td>{x.name}</td><td>{x.members}</td><td>{x.entries}</td></tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <p class="muted">{t('comp_host_no_teams')}</p>
      {/if}
    </section>
  {/each}

  {#if !hosts.can_edit}
    {#each hosts.mine as o (o)}
      <section class="card" aria-label={t('comp_host_sales')} data-testid="host-sales">
        <h2>
          {t('comp_host_sales')}
          {hosts.cohosts.find((h) => h.organisation === o)?.name ?? ''}
        </h2>
        <p class="muted">{t('comp_host_sales_intro')}</p>
        <TicketMoney {id} host={o} {labels} />
      </section>
      <section class="card" aria-label={t('comp_host_services')}>
        <h2>
          {t('comp_host_services')}
          {hosts.cohosts.find((h) => h.organisation === o)?.name ?? ''}
        </h2>
        <CohostServices {id} host={o} {labels} />
      </section>
    {/each}
  {/if}
{:else if !id}
  <section class="card" aria-labelledby="host-join">
    <h2 id="host-join">{t('comp_host_join')}</h2>
    <p>{t('comp_host_join_intro')}</p>
    {#if orgs.length}
      <form onsubmit={join}>
        <label>
          {t('comp_host_code')}
          <input type="text" maxlength="8" autocomplete="off" bind:value={code} />
        </label>
        <label>
          {t('comp_host_as')}
          <select bind:value={joinOrg}>
            {#each orgs as o (o.id)}<option value={o.id}>{o.name}</option>{/each}
          </select>
        </label>
        <button type="submit" disabled={busy}>{t('comp_host_join_button')}</button>
      </form>
    {:else}
      <p class="muted">{t('comp_host_no_orgs')}</p>
    {/if}
  </section>
  <section class="card" aria-labelledby="host-events">
    <h2 id="host-events">{t('comp_host_events')}</h2>
    {#if events.length}
      <ul class="plain" data-testid="cohosted">
        {#each events as e (e.id + e.organisation)}
          <li>
            <a href={`?c=${e.id}`}>{e.name}</a> · {t('comp_host_lead')}
            {e.lead} · {t('comp_host_as')}
            {e.as}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">{t('comp_host_events_none')}</p>
    {/if}
  </section>
{/if}
<p><a href="../">{t('comp_svc_back_link')}</a></p>

<style>
  .code {
    letter-spacing: 0.1em;
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th,
  td {
    text-align: start;
    padding: 0.25rem;
  }
</style>
