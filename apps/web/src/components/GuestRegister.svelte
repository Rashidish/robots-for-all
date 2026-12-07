<script lang="ts">
  // Event builder EV-c (spec EV-10 to EV-12): a coach registers a guest team for an event from
  // the organiser's link, /events/register/#<code>. The coach signs in (an adult account), ticks
  // that they are 18 or over, and gives exactly the fields the event asks; names go to the
  // certificate service, which encrypts them, and are never kept in this browser. Then the coach
  // records each member's consents (a parent's for children) and can withdraw the team.
  // Everything waits behind the guest_teams legal switch, which the server checks.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient, browserClient } from '../account/client';
  import { acceptShown, type EventTerms as Terms, loadTerms } from '../competitions/terms';
  import EventTerms from './EventTerms.svelte';
  import {
    type AskedRegistration,
    cleanCode,
    consentsMissing,
    emptyTeam,
    type GuestMember,
    PROVINCES,
    teamBody,
    type TeamForm,
    teamProblems
  } from '../competitions/guests';

  interface Props {
    labels: Record<string, string>;
    language: string;
  }
  let { labels, language }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface GuestEvent {
    id: string;
    name: string;
    closes_at: string;
    event_year: number;
    settings: {
      registration?: AskedRegistration & { max_teams: number; deadline_days: number };
      categories?: { by: string; ranges: { id: string; from: number; to: number }[] };
      consents?: { kinds: string[]; wording_version: number };
    };
    teams: number;
    max_teams: number | null;
  }
  interface MyTeam {
    id: string;
    competition: string;
    name: string;
    category: string | null;
    status: string;
    refused_reason: string | null;
    members: number;
    consents_missing: number;
    delete_after: string;
  }

  let client: AccountClient | undefined;
  type Step = 'loading' | 'email' | 'code' | 'event' | 'form' | 'closed';
  let step = $state<Step>('loading');
  let email = $state('');
  let otp = $state('');
  let code = $state('');
  let event = $state<GuestEvent | null>(null);
  // Event terms (EV-f part 3d): shown and accepted before the team is sent.
  let terms = $state<Terms | null>(null);
  let agreed = $state(false);
  let form = $state<TeamForm>(emptyTeam(1));
  let mine = $state<MyTeam[]>([]);
  let members = $state<Record<string, GuestMember[]>>({});
  let busy = $state(false);
  let error = $state('');
  let message = $state('');
  const asked = $derived(event?.settings.registration ?? null);
  const has = (f: string) => asked?.fields.includes(f) ?? false;
  const problems = $derived(asked && event ? teamProblems(form, asked, event.event_year) : []);
  const full = $derived(
    event !== null && event.max_teams !== null && event.teams >= event.max_teams
  );

  const when = (iso: string) =>
    new Date(iso).toLocaleDateString(`${language}-ZA`, {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  const fail = (err: unknown) =>
    err instanceof AccountError && err.message ? err.message : t('guest_error');

  async function loadMine() {
    mine = (await client?.rpc<MyTeam[]>('my_guest_teams').catch(() => [])) ?? [];
  }
  async function open() {
    const c = cleanCode(code);
    if (!c) {
      step = 'event';
      return;
    }
    try {
      const [e] = (await client?.rpc<GuestEvent[]>('guest_event', { p_code: c })) ?? [];
      if (!e?.settings.registration) {
        step = 'closed';
        return;
      }
      event = e;
      code = c;
      terms = client ? await loadTerms(client, e.id) : null;
      form = emptyTeam(e.settings.registration.team_min);
      step = 'form';
    } catch (err) {
      error = fail(err);
      step = 'closed';
    }
  }

  onMount(async () => {
    code = /^#([A-Za-z2-9-]{10,11})$/.exec(location.hash)?.[1] ?? '';
    client = browserClient();
    const s = await client.session().catch(() => null);
    if (!s) {
      step = 'email';
      return;
    }
    await loadMine();
    await open();
  });

  async function run(work: () => Promise<void>) {
    busy = true;
    error = '';
    message = '';
    try {
      await work();
    } catch (err) {
      error = fail(err);
    } finally {
      busy = false;
    }
  }
  const sendCode = (e: SubmitEvent) => {
    e.preventDefault();
    void run(async () => {
      await client?.requestCode(email);
      step = 'code';
    });
  };
  const signIn = (e: SubmitEvent) => {
    e.preventDefault();
    void run(async () => {
      await client?.verifyCode(email, otp);
      await loadMine();
      await open();
    });
  };
  const lookUp = (e: SubmitEvent) => {
    e.preventDefault();
    if (!cleanCode(code)) {
      error = t('guest_code_bad');
      return;
    }
    void run(open);
  };
  const resize = (n: number) => {
    const next = form.members.slice(0, n);
    while (next.length < n) next.push({ name: '', birthYear: '', gender: '' });
    form.members = next;
  };
  const register = (e: SubmitEvent) => {
    e.preventDefault();
    if (!asked || problems.length > 0) return;
    const body = teamBody(code, form, asked);
    void run(async () => {
      if (client && event) await acceptShown(client, event.id, terms);
      await client?.cert('guest-team', body);
      // Names leave the page as soon as they are sent.
      form = emptyTeam(asked.team_min);
      message = t('guest_registered');
      await loadMine();
      await open();
    });
  };
  async function showMembers(team: MyTeam) {
    await run(async () => {
      members[team.id] =
        (await client?.rpc<GuestMember[]>('guest_team_members', { p_team: team.id })) ?? [];
    });
  }
  const consent = (team: MyTeam, m: GuestMember, kind: string) =>
    run(async () => {
      await client?.rpc('record_guest_consent', {
        p_member: m.id,
        p_kind: kind,
        p_given_by: m.child ? 'parent' : 'participant'
      });
      await loadMine();
      members[team.id] =
        (await client?.rpc<GuestMember[]>('guest_team_members', { p_team: team.id })) ?? [];
    });
  const withdraw = (team: MyTeam) =>
    run(async () => {
      await client?.rpc('decide_guest_team', {
        p_team: team.id,
        p_status: 'withdrawn',
        p_reason: null
      });
      await loadMine();
    });
</script>

{#if step === 'loading'}
  <p>{t('guest_loading')}</p>
{:else if step === 'email'}
  <p>{t('guest_sign_in_first')}</p>
  <form onsubmit={sendCode}>
    <label for="guest-email">{t('account_email')}</label>
    <input id="guest-email" type="email" autocomplete="email" required bind:value={email} />
    <button class="button" type="submit" disabled={busy}>{t('account_send_code')}</button>
  </form>
{:else if step === 'code'}
  <form onsubmit={signIn}>
    <label for="guest-otp">{t('account_code')}</label>
    <input
      id="guest-otp"
      inputmode="numeric"
      autocomplete="one-time-code"
      required
      bind:value={otp}
    />
    <button class="button" type="submit" disabled={busy}>{t('account_sign_in')}</button>
  </form>
{:else if step === 'event' || step === 'closed'}
  {#if step === 'closed'}<p class="error">{t('guest_closed')}</p>{/if}
  <form onsubmit={lookUp}>
    <label for="guest-code">{t('guest_code')}</label>
    <input id="guest-code" autocomplete="off" maxlength="12" required bind:value={code} />
    <button class="button" type="submit" disabled={busy}>{t('guest_find')}</button>
  </form>
{:else if step === 'form' && event && asked}
  <h2>{event.name}</h2>
  <p>{t('guest_closes')} {when(event.closes_at)}</p>
  {#if event.settings.categories}
    <p class="muted">{t('guest_oldest_decides')}</p>
    <ul>
      {#each event.settings.categories.ranges as r (r.id)}
        <li>
          {t(`guest_category_${r.id}`)}: {r.from}–{r.to}
          {event.settings.categories.by === 'age' ? t('guest_by_age') : t('guest_by_birth_year')}
        </li>
      {/each}
    </ul>
  {/if}
  {#if full}
    <p class="error">{t('guest_full')}</p>
  {:else}
    <form onsubmit={register}>
      <section class="notice" aria-labelledby="guest-notice">
        <h3 id="guest-notice">{t('guest_notice_title')}</h3>
        <ul>
          <li>{t('guest_notice_what')}</li>
          <li>{t('guest_notice_who')}</li>
          <li>{t('guest_notice_delete')}</li>
        </ul>
      </section>
      <label for="guest-team">{t('guest_field_team_name')}</label>
      <input id="guest-team" required maxlength="30" bind:value={form.name} />
      {#if has('school')}
        <label for="guest-school">{t('guest_field_school')}</label>
        <input id="guest-school" required maxlength="80" bind:value={form.school} />
      {/if}
      {#if has('province')}
        <label for="guest-province">{t('guest_field_province')}</label>
        <select id="guest-province" required bind:value={form.province}>
          <option value="" disabled>—</option>
          {#each PROVINCES as p (p)}<option value={p}>{p}</option>{/each}
        </select>
      {/if}
      {#if has('robot_name')}
        <label for="guest-robot">{t('guest_field_robot_name')}</label>
        <input id="guest-robot" required maxlength="30" bind:value={form.robotName} />
      {/if}
      {#if has('coach_name')}
        <label for="guest-coach">{t('guest_field_coach_name')}</label>
        <input id="guest-coach" required maxlength="80" bind:value={form.coachName} />
      {/if}
      <label for="guest-size">{t('guest_how_many')}</label>
      <select
        id="guest-size"
        value={form.members.length}
        onchange={(e) => resize(Number(e.currentTarget.value))}
      >
        {#each Array.from({ length: asked.team_max - asked.team_min + 1 }, (_, i) => asked.team_min + i) as n (n)}
          <option value={n}>{n}</option>
        {/each}
      </select>
      {#if form.members.length > 0}
        {#each form.members as m, i (i)}
          <fieldset>
            <legend>{t('guest_member')} {i + 1}</legend>
            {#if has('member_names')}
              <label for={`gm-name-${i}`}>{t('guest_field_member_names')}</label>
              <input id={`gm-name-${i}`} required maxlength="80" bind:value={m.name} />
            {/if}
            {#if has('birth_year')}
              <label for={`gm-year-${i}`}>{t('guest_field_birth_year')}</label>
              <input
                id={`gm-year-${i}`}
                inputmode="numeric"
                required
                maxlength="4"
                bind:value={m.birthYear}
              />
            {/if}
            <fieldset class="gender">
              <legend>{t('guest_field_gender')}</legend>
              <label class="check">
                <input
                  type="radio"
                  name={`gm-gender-${i}`}
                  value="female"
                  required
                  bind:group={m.gender}
                />
                {t('guest_gender_female')}
              </label>
              <label class="check">
                <input type="radio" name={`gm-gender-${i}`} value="male" bind:group={m.gender} />
                {t('guest_gender_male')}
              </label>
            </fieldset>
          </fieldset>
        {/each}
      {/if}
      <label class="check">
        <input type="checkbox" required bind:checked={form.adult} />
        {t('guest_coach_adult')}
      </label>
      <EventTerms {terms} {t} id="guest-terms" bind:agreed />
      {#each problems.filter((p) => p !== 'guest_coach_adult') as p (p)}
        <p class="muted">{t(p)}</p>
      {/each}
      <button class="button" type="submit" disabled={busy || problems.length > 0}>
        {t('guest_register')}
      </button>
    </form>
  {/if}
{/if}

{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if message}<p role="status">{message}</p>{/if}

{#if mine.length > 0}
  <h2>{t('guest_my_teams')}</h2>
  {#each mine as g (g.id)}
    <section class="card">
      <h3>{g.name}</h3>
      <p>
        {g.competition} · {t(`guest_status_${g.status}`)}
        {#if g.category}· {t(`guest_category_${g.category}`)}{/if}
      </p>
      {#if g.refused_reason}<p class="error">{g.refused_reason}</p>{/if}
      {#if g.consents_missing > 0}
        <p class="error">{t('guest_consents_missing')} {g.consents_missing}</p>
      {/if}
      <p class="muted">{t('guest_deleted_on')} {g.delete_after}</p>
      {#if g.status !== 'withdrawn' && g.status !== 'refused'}
        <div class="actions">
          <button type="button" disabled={busy} onclick={() => showMembers(g)}>
            {t('guest_record_consents')}
          </button>
          <button type="button" disabled={busy} onclick={() => withdraw(g)}>
            {t('guest_withdraw')}
          </button>
        </div>
      {/if}
      {#if members[g.id]}
        <p class="muted">{t('guest_consent_how')}</p>
        <ul role="list">
          {#each members[g.id] ?? [] as m (m.id)}
            <li>
              <strong>{t('guest_member')} {m.seat}</strong>
              {m.birth_year ? `(${m.birth_year})` : ''} ·
              {m.child ? t('guest_from_parent') : t('guest_from_participant')}
              {#each consentsMissing(m) as k (k)}
                <button type="button" disabled={busy} onclick={() => consent(g, m, k)}>
                  {t(`guest_consent_${k}`)}
                </button>
              {:else}
                · {t('guest_consents_done')}
              {/each}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/each}
{/if}
