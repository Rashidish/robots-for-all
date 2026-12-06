<script lang="ts">
  // Event builder EV-c (spec EV-10 to EV-12): the organiser's guest teams. While the event is a
  // draft they choose who may register, the fields asked, categories and consents (stored with
  // set_event_settings; guest teams need the guest_teams legal switch, which the server checks).
  // Once it is open they share the registration link, approve or refuse teams, see the names
  // (through the certificate service, with a recent sign-in; never stored here) and may keep the
  // teams another 12 months, once.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import {
    CATEGORY_IDS,
    CONSENT_KINDS,
    GUEST_FIELDS,
    type GuestSetup,
    registerLink,
    setupFrom,
    setupProblems,
    setupSettings
  } from '../competitions/guests';

  interface Props {
    id: string;
    status: string;
    labels: Record<string, string>;
    client: AccountClient;
  }
  let { id, status, labels, client }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Setup {
    template_id: string | null;
    status: string;
    settings: Record<string, unknown>;
    event_year: number | null;
    guest_code: string | null;
  }
  interface Team {
    id: string;
    name: string;
    category: string | null;
    school: string | null;
    province: string | null;
    robot_name: string | null;
    status: string;
    needs_check: boolean;
    members: number;
    birth_years: (number | null)[] | null;
    consents_missing: number;
    delete_after: string;
    renewed: boolean;
  }

  let setup = $state<Setup | null>(null);
  let form = $state<GuestSetup | null>(null);
  let teams = $state<Team[]>([]);
  let names = $state<Record<string, string[]>>({});
  let coaches = $state<Record<string, string>>({});
  let reasons = $state<Record<string, string>>({});
  let busy = $state(false);
  let error = $state('');
  let message = $state('');
  const problems = $derived(form ? setupProblems(form) : []);
  const link = $derived(setup?.guest_code ? registerLink(location.origin, setup.guest_code) : '');

  async function load() {
    const [s] = await client.rpc<Setup[]>('event_setup', { p_id: id }).catch(() => []);
    setup = s ?? null;
    if (!setup?.template_id) return;
    form = setupFrom(setup.settings, setup.event_year, new Date().getFullYear());
    if (setup.guest_code && status !== 'draft')
      teams = await client.rpc<Team[]>('guest_teams_for', { p_competition: id }).catch(() => []);
  }
  onMount(() => void load());

  async function run(work: () => Promise<unknown>, done = '') {
    busy = true;
    error = '';
    message = '';
    try {
      await work();
      message = done;
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  function save(e: SubmitEvent) {
    e.preventDefault();
    if (!form || problems.length > 0) return;
    const f = form;
    void run(
      () =>
        client.rpc('set_event_settings', {
          p_id: id,
          p_settings: setupSettings(f),
          p_year: f.year
        }),
      t('comp_saved')
    );
  }
  const toggle = (list: string[], v: string, on: boolean) =>
    on ? [...list.filter((x) => x !== v), v] : list.filter((x) => x !== v);
  function addRange() {
    if (!form) return;
    const free = CATEGORY_IDS.find((c) => !form?.ranges.some((r) => r.id === c)) ?? 'open';
    const age = form.by === 'age';
    form.ranges = [
      ...form.ranges,
      { id: free, from: age ? 8 : form.year - 12, to: age ? 12 : form.year - 8 }
    ];
  }

  const decide = (team: string, s: 'approved' | 'refused') =>
    run(
      () =>
        client.rpc('decide_guest_team', {
          p_team: team,
          p_status: s,
          p_reason: s === 'refused' ? (reasons[team] ?? '') : null
        }),
      t('comp_saved')
    );
  const renew = () =>
    run(() => client.rpc('renew_guest_teams', { p_competition: id }), t('guest_renewed'));
  async function showNames() {
    busy = true;
    error = '';
    try {
      const r = await client.cert<{
        names: { team: string; seat: number; name: string | null }[];
        coaches: { team: string; name: string | null }[];
      }>('guest-names', { competition: id });
      const byTeam: Record<string, string[]> = {};
      for (const n of r.names) (byTeam[n.team] ??= [])[n.seat - 1] = n.name ?? '—';
      names = byTeam;
      coaches = Object.fromEntries(r.coaches.map((c) => [c.team, c.name ?? '—']));
    } catch (err) {
      error =
        err instanceof AccountError && err.status === 401
          ? t('guest_sign_in_again')
          : err instanceof AccountError && err.message
            ? err.message
            : t('comp_error');
    } finally {
      busy = false;
    }
  }
</script>

{#if setup?.template_id && form}
  <details class="guest-teams">
    <summary>{t('guest_title')}{teams.length > 0 ? ` (${teams.length})` : ''}</summary>
    <p class="muted">{t('guest_intro')}</p>

    {#if status === 'draft'}
      <form onsubmit={save}>
        <fieldset>
          <legend>{t('guest_who')}</legend>
          <label>
            <input type="checkbox" bind:checked={form.guestTeams} />
            {t('guest_who_guests')}
          </label>
          <label>
            <input type="checkbox" bind:checked={form.platformTeams} />
            {t('guest_who_platform')}
          </label>
        </fieldset>
        <label for={`gy-${id}`}>{t('guest_year')}</label>
        <input id={`gy-${id}`} type="number" min="2020" max="2100" bind:value={form.year} />
        <label for={`gmin-${id}`}>{t('guest_team_min')}</label>
        <input id={`gmin-${id}`} type="number" min="1" max="8" bind:value={form.teamMin} />
        <label for={`gmax-${id}`}>{t('guest_team_max')}</label>
        <input id={`gmax-${id}`} type="number" min="1" max="8" bind:value={form.teamMax} />
        <label for={`gcap-${id}`}>{t('guest_max_teams')}</label>
        <input id={`gcap-${id}`} type="number" min="2" max="500" bind:value={form.maxTeams} />
        <label for={`gdl-${id}`}>{t('guest_deadline_days')}</label>
        <input id={`gdl-${id}`} type="number" min="0" max="60" bind:value={form.deadlineDays} />
        <label><input type="checkbox" bind:checked={form.approval} /> {t('guest_approval')}</label>

        <fieldset>
          <legend>{t('guest_fields')}</legend>
          {#each GUEST_FIELDS as f (f)}
            <label>
              <input
                type="checkbox"
                checked={form.fields.includes(f)}
                onchange={(e) =>
                  form && (form.fields = toggle(form.fields, f, e.currentTarget.checked))}
              />
              {t(`guest_field_${f}`)}
            </label>
          {/each}
        </fieldset>

        <fieldset>
          <legend>{t('guest_categories')}</legend>
          <label for={`gby-${id}`}>{t('guest_categories_by')}</label>
          <select id={`gby-${id}`} bind:value={form.by}>
            <option value="none">{t('guest_by_none')}</option>
            <option value="birth_year">{t('guest_by_birth_year')}</option>
            <option value="age">{t('guest_by_age')}</option>
          </select>
          {#if form.by !== 'none'}
            {#each form.ranges as r, i (i)}
              <div class="range">
                <select aria-label={t('guest_category')} bind:value={r.id}>
                  {#each CATEGORY_IDS as c (c)}
                    <option value={c}>{t(`guest_category_${c}`)}</option>
                  {/each}
                </select>
                <input type="number" aria-label={t('guest_from')} bind:value={r.from} />
                <input type="number" aria-label={t('guest_to')} bind:value={r.to} />
                <button
                  type="button"
                  onclick={() => form && (form.ranges = form.ranges.filter((_, j) => j !== i))}
                >
                  {t('guest_remove')}
                </button>
              </div>
            {/each}
            <button type="button" onclick={addRange}>{t('guest_add_category')}</button>
            <p class="muted">{t('guest_oldest_decides')}</p>
          {/if}
        </fieldset>

        <fieldset>
          <legend>{t('guest_consents')}</legend>
          {#each CONSENT_KINDS as k (k)}
            <label>
              <input
                type="checkbox"
                checked={form.consents.includes(k)}
                disabled={k === 'take_part'}
                onchange={(e) =>
                  form && (form.consents = toggle(form.consents, k, e.currentTarget.checked))}
              />
              {t(`guest_consent_${k}`)}
            </label>
          {/each}
          <label for={`gwv-${id}`}>{t('guest_wording')}</label>
          <input id={`gwv-${id}`} type="number" min="1" max="999" bind:value={form.wording} />
        </fieldset>

        {#each problems as p (p)}<p class="error">{t(p)}</p>{/each}
        <button type="submit" disabled={busy || problems.length > 0}>{t('guest_save')}</button>
      </form>
    {/if}

    {#if link}
      <p>{t('guest_link')} <a href={link}>{link}</a></p>
      <p class="muted">{t('guest_link_share')}</p>
    {/if}

    {#if teams.length > 0}
      <div class="actions">
        <button type="button" disabled={busy} onclick={showNames}>{t('guest_show_names')}</button>
        <button type="button" disabled={busy} onclick={renew}>{t('guest_renew')}</button>
      </div>
      <ul role="list">
        {#each teams as g (g.id)}
          <li class="team">
            <strong>{g.name}</strong>
            {#if g.category}· {t(`guest_category_${g.category}`)}{/if}
            · {t(`guest_status_${g.status}`)} · {g.members}
            {t('guest_members')}
            {#if g.school}<br /><small>{g.school}{g.province ? ` (${g.province})` : ''}</small>{/if}
            {#if g.robot_name}<br /><small>{g.robot_name}</small>{/if}
            {#if g.consents_missing > 0}
              <br /><small class="error">{t('guest_consents_missing')} {g.consents_missing}</small>
            {/if}
            {#if g.needs_check}<br /><small class="muted">{t('comp_needs_check')}</small>{/if}
            {#if names[g.id]}
              <br /><small>{t('guest_coach')} {coaches[g.id] ?? '—'}</small>
              <ol>
                {#each names[g.id] ?? [] as n, i (i)}
                  <li>{n}{g.birth_years?.[i] ? ` (${g.birth_years[i]})` : ''}</li>
                {/each}
              </ol>
            {/if}
            <br /><small class="muted">{t('guest_deleted_on')} {g.delete_after}</small>
            {#if g.status === 'waiting'}
              <div class="actions">
                <button
                  type="button"
                  disabled={busy || g.needs_check}
                  onclick={() => decide(g.id, 'approved')}
                >
                  {t('guest_approve')}
                </button>
                <input
                  aria-label={t('guest_refuse_reason')}
                  placeholder={t('guest_refuse_reason')}
                  maxlength="200"
                  bind:value={reasons[g.id]}
                />
                <button
                  type="button"
                  disabled={busy || (reasons[g.id] ?? '').trim().length < 3}
                  onclick={() => decide(g.id, 'refused')}
                >
                  {t('guest_refuse')}
                </button>
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if message}<p role="status">{message}</p>{/if}
  </details>
{/if}

<style>
  .range {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
  }
  .range input {
    width: 6rem;
  }
  .team {
    margin-block: 0.75rem;
  }
</style>
