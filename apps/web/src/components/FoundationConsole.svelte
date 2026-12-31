<script lang="ts">
  // The Foundation console (foundations FO-a2; spec FO-1 to FO-5): register a foundation, sign in
  // with an authenticator app, then centres, classes per centre, staff invitations, branding and
  // the audit log. Every rule is checked again by the database (migration 0161); the page only
  // explains. Shown once the owner switches "foundations" on; the server needs the legal switch.
  import { onMount } from 'svelte';
  import { AccountError, browserClient, type Enrolment } from '../account/client';
  import { GRADE_BANDS, inviteLink, PROVINCES } from '../account/classes';
  import { AREAS } from '../account/who';
  import { logoProblem, logoUrl } from '../competitions/branding';
  import FoundationLessons from './FoundationLessons.svelte';
  import FoundationImpact from './FoundationImpact.svelte';
  import FoundationCompetitions from './FoundationCompetitions.svelte';
  import FoundationExport from './FoundationExport.svelte';
  import FoundationLeavers from './FoundationLeavers.svelte';
  import FoundationMonthly from './FoundationMonthly.svelte';
  import FoundationPerformance from './FoundationPerformance.svelte';
  import FoundationReports from './FoundationReports.svelte';
  import FoundationProgrammes from './FoundationProgrammes.svelte';
  import OrgLimits from './OrgLimits.svelte';
  import OrgModules from './OrgModules.svelte';
  import PartnerRegister from './PartnerRegister.svelte';
  import PayAccount from './PayAccount.svelte';
  import { registerOpen, setRegister, tickText } from '../partners/register';
  import {
    auditKey,
    colourProblems,
    INVITABLE,
    type MyFoundation,
    stageOf
  } from '../foundation/console';
  // Examples shown in the empty colour boxes.
  const EXAMPLES = ['#005f73', '#9b2226']; // real colour

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();
  /** Six digits from the authenticator app, a space allowed in the middle. */
  const CODE_PATTERN = '[0-9 ]{6,7}';

  interface Centre {
    id: string;
    name: string;
    province: string | null;
    area: string | null;
    city: string | null;
    suburb: string | null;
  }
  interface ClassRow {
    id: string;
    name: string;
    grade_band: string;
    centre_id: string | null;
  }
  interface Staff {
    user_id: string;
    display_name: string | null;
    role: string;
  }
  interface AuditRow {
    at: string;
    action: string;
    by_name: string | null;
  }

  let signedIn = $state<boolean | null>(null);
  let list = $state<MyFoundation[]>([]);
  let chosen = $state('');
  let message = $state('');
  let busy = $state(false);

  const current = $derived(list.find((f) => f.id === chosen) ?? null);
  const stage = $derived(current ? stageOf(current) : null);

  // Register (FO-1)
  let regName = $state('');
  let regProvince = $state('');
  let regNumber = $state('');
  // FR-b3a: the optional partners register tick (FR-16a).
  let partnerOpen = $state(false);
  let partnerTick = $state(false);

  // Authenticator app (FO-3: admins, editors and checkers)
  let factorId = $state('');
  let enrolment = $state<Enrolment | null>(null);
  let code = $state('');

  // Work
  let centres = $state<Centre[]>([]);
  let classes = $state<ClassRow[]>([]);
  let staff = $state<Staff[]>([]);
  let audit = $state<AuditRow[]>([]);
  let centreName = $state('');
  let centreProvince = $state('');
  let centreArea = $state('');
  let centreCity = $state<Record<string, string>>({});
  let centreSuburb = $state<Record<string, string>>({});
  let className = $state<Record<string, string>>({});
  let classBand = $state<Record<string, string>>({});
  let inviteRole = $state('facilitator');
  let invite = $state('');
  let colour = $state('');
  let colour2 = $state('');
  let logo = $state<string | null>(null);
  const colourIssues = $derived(colourProblems([colour, colour2]));

  const explain = (err: unknown) =>
    err instanceof AccountError && err.status < 500 && err.message
      ? err.message
      : t('account_error');

  async function run(work: () => Promise<void>, done = '') {
    busy = true;
    message = '';
    try {
      await work();
      message = done;
    } catch (err) {
      message = explain(err);
    } finally {
      busy = false;
    }
  }

  async function loadList() {
    list = await client.rpc<MyFoundation[]>('my_foundations');
    if (!list.some((f) => f.id === chosen)) chosen = list[0]?.id ?? '';
    await loadChosen();
  }

  async function loadChosen() {
    const f = current;
    enrolment = null;
    factorId = '';
    if (!f) return;
    const s = stageOf(f);
    if (s === 'mfa') {
      const factors = await client.mfa.factors();
      const ready = factors.find((x) => x.status === 'verified');
      if (ready) factorId = ready.id;
      return;
    }
    if (s === 'unverified') return;
    centres = await client.select<Centre>(
      'foundation_centres',
      'id,name,province,area,city,suburb',
      `organisation_id=eq.${f.id}&order=name`
    );
    classes = await client.select<ClassRow>(
      'classes',
      'id,name,grade_band,centre_id',
      `organisation_id=eq.${f.id}&order=name`
    );
    if (s === 'admin') {
      staff = await client.rpc<Staff[]>('organisation_staff_list', { p_org: f.id });
      audit = await client.rpc<AuditRow[]>('foundation_audit', { p_org: f.id, p_limit: 100 });
      const brand = await client.rpc<
        { logo: string | null; colour: string | null; colour_2: string | null }[]
      >('foundation_brand', { p_org: f.id });
      colour = brand[0]?.colour ?? '';
      colour2 = brand[0]?.colour_2 ?? '';
      logo = brand[0]?.logo ?? null;
    }
  }

  onMount(() => {
    void (async () => {
      signedIn = (await client.session().catch(() => null)) !== null;
      if (signedIn) partnerOpen = await registerOpen(client);
      if (signedIn) await run(loadList);
    })();
  });

  const register = () =>
    run(async () => {
      const id = await client.rpc<string>('register_organisation', {
        p_kind: 'foundation',
        p_name: regName.trim(),
        p_province: regProvince || null,
        p_emis: null,
        p_register_no: regNumber.trim() || null,
        p_registered: true
      });
      // Signed up already: a refused tick can be ticked again later in the settings.
      if (id && partnerOpen && partnerTick) await setRegister(client, id, true).catch(() => {});
      regName = '';
      regNumber = '';
      partnerTick = false;
      await loadList();
    }, t('foundation_registered'));

  const startApp = () =>
    run(async () => {
      for (const f of await client.mfa.factors())
        if (f.status !== 'verified') await client.mfa.remove(f.id);
      enrolment = await client.mfa.enrol('Robots For All');
      factorId = enrolment.id;
    });

  const checkCode = () =>
    run(async () => {
      await client.mfa.verify(factorId, code);
      code = '';
      enrolment = null;
      await loadList();
    }, t('foundation_mfa_done'));

  const saveCentre = () =>
    run(async () => {
      await client.rpc('save_foundation_centre', {
        p_org: chosen,
        p_id: null,
        p_name: centreName.trim(),
        p_province: centreProvince || null,
        p_area: centreArea || null
      });
      centreName = '';
      await loadList();
    }, t('foundation_saved'));

  /** IR-7b2b2b1: the centre's city and suburb (never a street), for counts by suburb. */
  const saveCentrePlace = (c: Centre) =>
    run(async () => {
      await client.rpc('set_foundation_centre_place', {
        p_org: chosen,
        p_centre: c.id,
        p_city: (centreCity[c.id] ?? c.city ?? '').trim() || null,
        p_suburb: (centreSuburb[c.id] ?? c.suburb ?? '').trim() || null
      });
      await loadList();
    }, t('foundation_saved'));

  const removeCentre = (id: string) =>
    run(async () => {
      if (!confirm(t('foundation_centre_remove_confirm'))) return;
      await client.rpc('remove_foundation_centre', { p_org: chosen, p_id: id });
      await loadList();
    });

  const makeClass = (centre: string) =>
    run(async () => {
      await client.rpc('create_centre_class', {
        p_centre: centre,
        p_name: (className[centre] ?? '').trim(),
        p_grade_band: classBand[centre] ?? 'mixed',
        p_language: document.documentElement.lang || 'en'
      });
      className[centre] = '';
      await loadList();
    }, t('foundation_saved'));

  const makeInvite = () =>
    run(async () => {
      const token = await client.rpc<string>('create_staff_invitation', {
        p_org: chosen,
        p_role: inviteRole
      });
      // Only the audit log changes; reloading everything would reset fields being typed.
      audit = await client.rpc<AuditRow[]>('foundation_audit', { p_org: chosen, p_limit: 100 });
      invite = inviteLink(location.origin, token);
    });

  const removeStaff = (user: string) =>
    run(async () => {
      if (!confirm(t('foundation_staff_remove_confirm'))) return;
      await client.rpc('remove_staff', { p_org: chosen, p_user: user });
      await loadList();
    });

  async function pickLogo(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    const problem = logoProblem(file);
    if (problem) {
      message = t(`foundation_logo_${problem}`);
      return;
    }
    logo = await logoUrl(file);
  }

  const saveBranding = () =>
    run(async () => {
      await client.rpc('set_foundation_branding', {
        p_org: chosen,
        p_logo: logo,
        p_colour: colour.trim() || null,
        p_colour_2: colour2.trim() || null
      });
      await loadChosen();
    }, t('foundation_saved'));

  const day = (iso: string) => iso.slice(0, 16).replace('T', ' ');
  const roleLabel = (role: string) => t(`foundation_role_${role}`);
  const centreClasses = (id: string) => classes.filter((c) => c.centre_id === id);
</script>

<div class="console">
  {#if signedIn === null}
    <p>{t('foundation_loading')}</p>
  {:else if !signedIn}
    <p>{t('foundation_sign_in')} <a href="/account/">{t('foundation_sign_in_link')}</a></p>
  {:else}
    {#if list.length > 1}
      <label for="fo-pick">{t('foundation_pick')}</label>
      <select id="fo-pick" bind:value={chosen} onchange={() => run(loadChosen)}>
        {#each list as f (f.id)}<option value={f.id}>{f.name}</option>{/each}
      </select>
    {/if}

    {#if current}
      <h2>{current.name}</h2>
      <p>{roleLabel(current.role)}</p>
    {/if}

    {#if stage === 'mfa'}
      <section aria-labelledby="fo-mfa">
        <h2 id="fo-mfa">{t('foundation_mfa_title')}</h2>
        <p>{t('foundation_mfa_why')}</p>
        {#if enrolment}
          <p>{t('foundation_mfa_scan')}</p>
          <img
            class="qr"
            src={enrolment.qr}
            alt={t('foundation_mfa_qr')}
            width="200"
            height="200"
          />
          <p class="link">{t('foundation_mfa_key')} <code>{enrolment.secret}</code></p>
        {:else if !factorId}
          <button type="button" class="button" disabled={busy} onclick={startApp}>
            {t('foundation_mfa_start')}
          </button>
        {/if}
        {#if factorId}
          <form
            onsubmit={(e) => {
              e.preventDefault();
              void checkCode();
            }}
          >
            <label for="fo-code">{t('foundation_mfa_code')}</label>
            <input
              id="fo-code"
              inputmode="numeric"
              autocomplete="one-time-code"
              pattern={CODE_PATTERN}
              required
              bind:value={code}
            />
            <button type="submit" class="button" disabled={busy}>
              {t('foundation_mfa_check')}
            </button>
          </form>
        {/if}
      </section>
    {:else if stage === 'unverified'}
      <p>{t('foundation_unverified')}</p>
    {:else if stage === 'staff'}
      {#if current && (current.role === 'content_editor' || current.role === 'content_checker')}
        {#key chosen}
          <FoundationLessons
            {client}
            {labels}
            org={chosen}
            foundation={current.name}
            role={current.role}
          />
        {/key}
      {:else}
        <p>{t('foundation_staff_later')}</p>
      {/if}
    {:else if stage === 'admin' || stage === 'facilitator'}
      <section aria-labelledby="fo-centres">
        <h2 id="fo-centres">{t('foundation_centres')}</h2>
        {#if centres.length === 0}<p>{t('foundation_centres_none')}</p>{/if}
        {#each centres as c (c.id)}
          <article class="card">
            <h3>{c.name}</h3>
            <p>
              {[c.province, c.area ? t(`who_area_${c.area}`) : null].filter(Boolean).join(' · ')}
            </p>
            <ul>
              {#each centreClasses(c.id) as k (k.id)}
                <li>{k.name} ({k.grade_band})</li>
              {:else}
                <li>{t('foundation_classes_none')}</li>
              {/each}
            </ul>
            <form
              onsubmit={(e) => {
                e.preventDefault();
                void makeClass(c.id);
              }}
            >
              <label for={`fo-class-${c.id}`}>{t('foundation_class_name')}</label>
              <input
                id={`fo-class-${c.id}`}
                maxlength="60"
                required
                value={className[c.id] ?? ''}
                oninput={(e) => (className[c.id] = e.currentTarget.value)}
              />
              <label for={`fo-band-${c.id}`}>{t('foundation_class_band')}</label>
              <select
                id={`fo-band-${c.id}`}
                value={classBand[c.id] ?? 'mixed'}
                onchange={(e) => (classBand[c.id] = e.currentTarget.value)}
              >
                {#each GRADE_BANDS as b (b)}<option value={b}>{b}</option>{/each}
              </select>
              <button type="submit" class="button" disabled={busy}>
                {t('foundation_class_make')}
              </button>
            </form>
            {#if stage === 'admin'}
              <details class="centre-place">
                <summary>
                  {t('foundation_centre_place')}{c.suburb ? `: ${c.suburb}, ${c.city}` : ''}
                </summary>
                <p class="hint">{t('foundation_centre_place_why')}</p>
                <form
                  onsubmit={(e) => {
                    e.preventDefault();
                    void saveCentrePlace(c);
                  }}
                >
                  <label for={`fo-city-${c.id}`}>{t('foundation_centre_city')}</label>
                  <input
                    id={`fo-city-${c.id}`}
                    maxlength="60"
                    pattern="[^0-9]*"
                    value={centreCity[c.id] ?? c.city ?? ''}
                    oninput={(e) => (centreCity[c.id] = e.currentTarget.value)}
                  />
                  <label for={`fo-suburb-${c.id}`}>{t('foundation_centre_suburb')}</label>
                  <input
                    id={`fo-suburb-${c.id}`}
                    maxlength="60"
                    pattern="[^0-9]*"
                    value={centreSuburb[c.id] ?? c.suburb ?? ''}
                    oninput={(e) => (centreSuburb[c.id] = e.currentTarget.value)}
                  />
                  <button type="submit" class="button" disabled={busy}>
                    {t('foundation_centre_place_save')}
                  </button>
                </form>
              </details>
              <button
                type="button"
                class="plain danger"
                disabled={busy}
                onclick={() => removeCentre(c.id)}
              >
                {t('foundation_centre_remove')}
              </button>
            {/if}
          </article>
        {/each}
        {#if stage === 'admin'}
          <form
            onsubmit={(e) => {
              e.preventDefault();
              void saveCentre();
            }}
          >
            <h3>{t('foundation_centre_add')}</h3>
            <label for="fo-centre-name">{t('foundation_centre_name')}</label>
            <input
              id="fo-centre-name"
              minlength="2"
              maxlength="80"
              required
              bind:value={centreName}
            />
            <label for="fo-centre-province">{t('foundation_province')}</label>
            <select id="fo-centre-province" bind:value={centreProvince}>
              <option value="">{t('foundation_not_given')}</option>
              {#each PROVINCES as p (p)}<option value={p}>{p}</option>{/each}
            </select>
            <label for="fo-centre-area">{t('foundation_area')}</label>
            <select id="fo-centre-area" bind:value={centreArea}>
              <option value="">{t('foundation_not_given')}</option>
              {#each AREAS as a (a)}<option value={a}>{t(`who_area_${a}`)}</option>{/each}
            </select>
            <button type="submit" class="button" disabled={busy}>
              {t('foundation_centre_save')}
            </button>
          </form>
        {/if}
      </section>

      {#key chosen}
        <FoundationProgrammes
          {client}
          {labels}
          org={chosen}
          admin={stage === 'admin'}
          {centres}
          {classes}
        />
        {#if stage === 'admin' && current}
          <FoundationLessons
            {client}
            {labels}
            org={chosen}
            foundation={current.name}
            role="admin"
          />
          <FoundationReports {client} {labels} org={chosen} />
          <FoundationImpact {client} {labels} org={chosen} foundation={current.name} />
          <FoundationPerformance {client} {labels} org={chosen} foundation={current.name} />
          <FoundationMonthly {client} {labels} org={chosen} foundation={current.name} />
          <FoundationCompetitions {client} {labels} org={chosen} />
          <FoundationExport {client} {labels} org={chosen} foundation={current.name} />
          <FoundationLeavers {client} {labels} org={chosen} />
          <OrgModules {client} {labels} orgId={chosen} />
          <OrgLimits {client} {labels} orgId={chosen} />
          <PartnerRegister {client} {labels} orgId={chosen} name={current.name} />
          <PayAccount {client} {labels} orgId={chosen} />
        {/if}
      {/key}

      {#if stage === 'admin'}
        <section aria-labelledby="fo-staff">
          <h2 id="fo-staff">{t('foundation_staff')}</h2>
          <ul>
            {#each staff as s (s.user_id)}
              <li>
                {s.display_name ?? t('foundation_no_name')} · {roleLabel(s.role)}
                <button
                  type="button"
                  class="plain danger"
                  disabled={busy}
                  onclick={() => removeStaff(s.user_id)}
                >
                  {t('foundation_staff_remove')}
                </button>
              </li>
            {/each}
          </ul>
          <label for="fo-invite-role">{t('foundation_invite_role')}</label>
          <select id="fo-invite-role" bind:value={inviteRole}>
            {#each INVITABLE as r (r)}<option value={r}>{roleLabel(r)}</option>{/each}
          </select>
          <button type="button" class="button" disabled={busy} onclick={makeInvite}>
            {t('foundation_invite_make')}
          </button>
          {#if invite}
            <p>{t('foundation_invite_send')}</p>
            <p class="link">{invite}</p>
          {/if}
        </section>

        <section aria-labelledby="fo-brand">
          <h2 id="fo-brand">{t('foundation_branding')}</h2>
          <p>{t('foundation_branding_why')}</p>
          {#if logo}<img
              class="brand-logo"
              src={logo}
              alt={t('foundation_logo_alt')}
              height="64"
            />{/if}
          <label for="fo-logo">{t('foundation_logo')}</label>
          <input id="fo-logo" type="file" accept="image/png,image/svg+xml" onchange={pickLogo} />
          {#if logo}
            <button type="button" class="plain" onclick={() => (logo = null)}>
              {t('foundation_logo_remove')}
            </button>
          {/if}
          <label for="fo-colour">{t('foundation_colour')}</label>
          <input
            id="fo-colour"
            placeholder={EXAMPLES[0]}
            maxlength="7"
            bind:value={colour}
            aria-describedby="fo-colour-note"
          />
          <p id="fo-colour-note">
            {colourIssues[0] ? t(`foundation_colour_${colourIssues[0]}`) : ''}
          </p>
          <label for="fo-colour-2">{t('foundation_colour_second')}</label>
          <input
            id="fo-colour-2"
            placeholder={EXAMPLES[1]}
            maxlength="7"
            bind:value={colour2}
            aria-describedby="fo-colour-2-note"
          />
          <p id="fo-colour-2-note">
            {colourIssues[1] ? t(`foundation_colour_${colourIssues[1]}`) : ''}
          </p>
          <button
            type="button"
            class="button"
            disabled={busy || colourIssues.some(Boolean)}
            onclick={saveBranding}
          >
            {t('foundation_branding_save')}
          </button>
        </section>

        <section aria-labelledby="fo-audit">
          <h2 id="fo-audit">{t('foundation_audit')}</h2>
          {#if audit.length === 0}<p>{t('foundation_audit_none')}</p>{/if}
          <ul>
            {#each audit as a, i (i)}
              <li>
                {day(a.at)} · {t(auditKey(a.action))} · {a.by_name ?? t('foundation_no_name')}
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    {/if}

    <details open={list.length === 0}>
      <summary>{t('foundation_register')}</summary>
      <form
        onsubmit={(e) => {
          e.preventDefault();
          void register();
        }}
      >
        <p>{t('foundation_register_why')}</p>
        <label for="fo-reg-name">{t('foundation_register_name')}</label>
        <input id="fo-reg-name" minlength="2" maxlength="120" required bind:value={regName} />
        <label for="fo-reg-province">{t('foundation_province')}</label>
        <select id="fo-reg-province" bind:value={regProvince}>
          <option value="">{t('foundation_not_given')}</option>
          {#each PROVINCES as p (p)}<option value={p}>{p}</option>{/each}
        </select>
        <label for="fo-reg-number">{t('foundation_register_number')}</label>
        <input id="fo-reg-number" maxlength="40" bind:value={regNumber} />
        {#if partnerOpen}
          <label class="check">
            <input type="checkbox" bind:checked={partnerTick} />
            {tickText(labels, regName)}
          </label>
          <p class="muted">{t('account_partner_register_optional')}</p>
        {/if}
        <button type="submit" class="button" disabled={busy}>
          {t('foundation_register_send')}
        </button>
      </form>
    </details>
  {/if}

  <p role="status">{message}</p>
</div>

<style>
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: flex-start;
  }
  .console form,
  .console section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    max-width: 24rem;
    margin-block: var(--space-4);
  }
  .console input,
  .console select {
    max-width: 100%;
    font: inherit;
    padding: 0.6rem;
    min-height: 44px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  .console button {
    min-height: 44px;
    justify-self: start;
  }
  summary {
    min-height: 44px;
    display: flex;
    align-items: center;
    cursor: pointer;
  }
  .link {
    overflow-wrap: anywhere;
    font-size: 0.875rem;
  }
  .brand-logo {
    max-width: 100%;
    height: 64px;
    width: auto;
  }
</style>
