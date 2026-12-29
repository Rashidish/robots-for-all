<script lang="ts">
  // Schools, clubs and classes (M5 step 3c): register a school or club (verified once by the
  // back office), make classes, and share each class's enrolment link and QR code with parents.
  // Every rule (staff only, one trial class, 40 learners) is checked by the database.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import ClassProgress from './ClassProgress.svelte';
  import ClassRooms from './ClassRooms.svelte';
  import GuideHelp from './GuideHelp.svelte';
  import type { ToolHelp } from '../guides/page';
  import ClassJuniorLanding from './ClassJuniorLanding.svelte';
  import ClassPath from './ClassPath.svelte';
  import ClassMove from './ClassMove.svelte';
  import ClassHandIns from './ClassHandIns.svelte';
  import ClassIds from './ClassIds.svelte';
  import ClassTasks from './ClassTasks.svelte';
  import GenderField from './GenderField.svelte';
  import { AREAS, type Gender } from '../account/who';
  import ClassSignIn from './ClassSignIn.svelte';
  import StorySets from './StorySets.svelte';
  import ClassChallenges from './ClassChallenges.svelte';
  import ClassNuggets from './ClassNuggets.svelte';
  import ClassNuggetBoard from './ClassNuggetBoard.svelte';
  import ClassNuggetBuilder from './ClassNuggetBuilder.svelte';
  import ClassHomeWeek from './ClassHomeWeek.svelte';
  import FormalEnrolment from './FormalEnrolment.svelte';
  import ProgrammePanel from './ProgrammePanel.svelte';
  import SignOffs from './SignOffs.svelte';
  import OrgLimits from './OrgLimits.svelte';
  import OrgBoards from './OrgBoards.svelte';
  import OrgModules from './OrgModules.svelte';
  import ClassModules from './ClassModules.svelte';
  import AllowanceRefusal from './AllowanceRefusal.svelte';
  import { allowanceRefusal, type Refusal } from '../account/allowance';
  import PartnerRegister from './PartnerRegister.svelte';
  import PayAccount from './PayAccount.svelte';
  import { registerOpen, setRegister, tickText } from '../partners/register';
  import { badgeSwitchOn } from '../account/badge-switches';
  import { nuggetsBuilderShown, nuggetsShown, nuggetsWallShown } from '../site';
  import {
    enrolLink,
    GRADE_BANDS,
    inviteLink,
    type OrganisationForm,
    organisationProblems,
    placeArgs,
    PROVINCES,
    registerArgs,
    spacedCode,
    whatsappShare
  } from '../account/classes';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    languages: { code: string; native: string }[];
    helper?: boolean;
    /** Formal assessment enrolment (ASM-3a), shown when the formal_assessment switch is on. */
    formal?: boolean;
    /** Event organisers (event builder EV-30), shown when the guest_teams switch is on. */
    guests?: boolean;
    /** How do I…? for the class tools (guides GD-d4a); null when the Guides switch is off. */
    classHelp?: ToolHelp | null;
    /** This week's Nugget (NG-16), for the Nugget board's Fastest this week (NG-e3b2). */
    weekly?: string | null;
  }
  let {
    client,
    labels,
    languages,
    helper = false,
    formal = false,
    guests = false,
    classHelp = null,
    weekly = null
  }: Props = $props();
  // Each class's section, the scope its Help points into (GD-d4a).
  let classEls = $state<Record<string, HTMLElement | undefined>>({});
  const t = (key: string) => labels[key] ?? key;
  // Collect mode is a sub-switch of submissions (MOD-g4l, site switch collect).
  const collectOn = badgeSwitchOn('collect');
  // Where my class is stuck (nuggets NG-d2) while Nuggets are on the site.
  const nuggetsOn = nuggetsShown();
  const wallOn = nuggetsWallShown();
  // The Nugget builder (NG-h1): for schools', clubs' and foundations' classes, not family groups.
  const builderOn = nuggetsBuilderShown();
  // Teachers creating learner accounts is a sub-switch of accounts (MOD-g4ag, site switch
  // teacher_learners); off, the form goes and requests already sent stay listed.
  const teacherLearnersOn = badgeSwitchOn('teacher-learners');

  interface Org {
    role: 'admin' | 'teacher' | 'coach' | 'principal' | 'dh';
    organisations: {
      id: string;
      name: string;
      kind: 'school' | 'club' | 'family';
      verified_at: string | null;
      province: string | null;
      quintile: number | null;
      area: string | null;
      home_questions_off?: boolean;
      parent_notices_ok?: boolean;
      build_together_off?: boolean;
      children_voice_off?: boolean;
    } | null;
  }
  interface ClassRow {
    id: string;
    organisation_id: string;
    name: string;
    grade_band: string;
    /** The ages a club group is for (LW-19); school classes keep grade bands. */
    age_from?: number | null;
    age_to?: number | null;
    language: string;
    class_code: string;
    enrol_token: string;
  }

  interface OrgView {
    id: string;
    name: string;
    kind: 'school' | 'club' | 'organiser';
    verified: boolean;
    role: Org['role'];
    /** The "make a class" form for this organisation. */
    form: { name: string; band: string; language: string; ageFrom: number; ageTo: number };
    /** Where it is (impact reporting §4.1): province, quintile (schools) and area; '' = not given. */
    place: { province: string; quintile: string; area: string };
    /** The weekly question for parents, for every class (PE-6). */
    homeOn: boolean;
    /** Robots For All may send notices to this school's parents (PE-16). */
    noticesOk: boolean;
    /** Build together for the organisation's classes and staff (build together BT-5, BT-22). */
    togetherOn: boolean;
    /** BT-28: children's voice in Build together for the organisation's classes. */
    childVoiceOn: boolean;
  }
  let orgs = $state<OrgView[]>([]);
  /** The `children_voice` legal switch: the school's voice off switch shows only while it's on. */
  let childVoice = $state(false);
  /** This adult's Staff ID (assessment §4.6), shown once they belong to a school or club. */
  let staffCode = $state('');
  let classes = $state<ClassRow[]>([]);
  let learners = $state<Record<string, number>>({});
  let waiting = $state<Record<string, number>>({});
  let qr = $state<Record<string, string>>({});
  let loading = $state(true);
  let busy = $state(false);
  // FR-b3a: the optional partners register tick for an outside organiser (FR-16a).
  let partnerOpen = $state(false);
  let partnerTick = $state(false);
  let message = $state('');
  let error = $state('');
  let copied = $state('');
  // Allowances AL-c: a refusal past the allowance, shown under the form that met it (a make a
  // class form is keyed by its organisation, an enrolment form by its class).
  let refusal = $state<{ at: string; org: string; admin: boolean; why: Refusal } | null>(null);

  // Staff of each organisation (step 3d), loaded when its Staff section is opened.
  interface StaffRow {
    user_id: string;
    display_name: string;
    role: Org['role'];
  }
  let staff = $state<Record<string, StaffRow[]>>({});
  let inviteRole = $state<Record<string, Org['role']>>({});
  let invites = $state<Record<string, string>>({});

  async function loadStaff(org: string) {
    staff[org] = await client.rpc<StaffRow[]>('organisation_staff_list', { p_org: org });
  }

  const invite = (e: SubmitEvent, org: string) => {
    e.preventDefault();
    return run(async () => {
      const token = await client.rpc<string>('create_staff_invitation', {
        p_org: org,
        p_role: inviteRole[org] ?? 'teacher'
      });
      invites[org] = inviteLink(location.origin, token);
    });
  };

  const removeStaff = (org: string, user: string) => {
    if (!confirm(t('account_staff_remove_confirm'))) return;
    return run(async () => {
      await client.rpc('remove_staff', { p_org: org, p_user: user });
      await loadStaff(org);
    });
  };

  async function copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      copied = key;
    } catch {
      copied = '';
    }
  }

  let form = $state<OrganisationForm>({
    kind: 'school',
    name: '',
    province: '',
    emis: '',
    registered: true,
    registerNo: '',
    quintile: '',
    area: ''
  });

  const count = (rows: { class_id: string }[]) =>
    rows.reduce<Record<string, number>>(
      (m, r) => ({ ...m, [r.class_id]: (m[r.class_id] ?? 0) + 1 }),
      {}
    );

  // A school or club enrols learners for their parents to confirm (step 4b, FR-5a). The
  // names and emails typed here go only to the certificate service, which locks them and
  // emails each parent; they stay in this page's memory only until sent.
  interface PendingRow {
    id: string;
    class_id: string;
    grade: number;
    requested_at: string;
    expires_at: string;
  }
  interface EnrolRow {
    name: string;
    grade: number;
    email: string;
    // Required on every row (impact reporting §5.2).
    gender: Gender | null;
  }
  let pending = $state<PendingRow[]>([]);
  let enrolRows = $state<Record<string, EnrolRow[]>>({});
  const blankRow = (): EnrolRow => ({ name: '', grade: 4, email: '', gender: null });
  const rowsFor = (id: string) => enrolRows[id] ?? [blankRow()];
  const addRow = (id: string) => (enrolRows[id] = [...rowsFor(id), blankRow()]);
  const removeRow = (id: string, i: number) =>
    (enrolRows[id] = rowsFor(id).filter((_, j) => j !== i));
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

  const classPlace = (c: ClassRow): Place => ({
    at: c.id,
    org: c.organisation_id,
    admin: orgs.some((o) => o.id === c.organisation_id && o.role === 'admin')
  });
  const sendEnrolment = (e: SubmitEvent, c: ClassRow) => {
    e.preventDefault();
    const rows = rowsFor(c.id);
    return run(async () => {
      let r: { sent: number; failed: number[]; stopped?: string };
      try {
        r = await client.cert('enrol', {
          class: c.id,
          learners: rows.map((x) => ({
            name: x.name,
            grade: Number(x.grade),
            email: x.email,
            gender: x.gender
          }))
        });
      } catch (err) {
        if (err instanceof AccountError && err.status === 503) {
          throw new Error(t('account_enrol_email_off'), { cause: err });
        }
        if (err instanceof AccountError && err.status === 422) {
          throw new Error(t('account_enrol_check_rows'), { cause: err });
        }
        throw err;
      }
      // Sent rows are forgotten at once; rows that failed stay for another try.
      const kept = r.failed.flatMap((i) => (rows[i] ? [rows[i]] : []));
      enrolRows[c.id] = kept.length ? kept : [blankRow()];
      message =
        `${t('account_enrol_sent')} ${r.sent}.` +
        (kept.length ? ` ${t('account_enrol_failed')}` : '');
      // The rest stopped at the allowance (AL-c): say which, with the buttons.
      if (r.stopped) refuse(classPlace(c), r.stopped);
    }, classPlace(c));
  };

  const cancelPending = (id: string) =>
    run(async () => {
      await client.rpc('cancel_pending_enrolment', { p_id: id });
    });

  /** A school's admin switches the weekly question for parents on or off (PE-6). */
  async function setHome(org: OrgView, on: boolean) {
    try {
      await client.rpc('set_home_questions', { p_org: org.id, p_on: on });
      org.homeOn = on;
    } catch {
      error = t('account_error');
    }
  }

  /** A school's admin agrees to notices from Robots For All for its parents (PE-16). */
  async function setNotices(org: OrgView, ok: boolean) {
    try {
      await client.rpc('set_parent_notices', { p_org: org.id, p_ok: ok });
      org.noticesOk = ok;
    } catch {
      error = t('account_error');
    }
  }

  /** An organisation's admin switches Build together off (or back on) for everyone in it. */
  async function setTogether(org: OrgView, on: boolean) {
    try {
      await client.rpc('set_build_together_off', {
        p_kind: 'organisation',
        p_id: org.id,
        p_off: !on
      });
      org.togetherOn = on;
    } catch {
      error = t('account_error');
    }
  }

  /** BT-28: the admin switches children's voice off (or back on) for the organisation's classes. */
  async function setChildVoice(org: OrgView, on: boolean) {
    try {
      await client.rpc('set_children_voice_off', { p_org: org.id, p_off: !on });
      org.childVoiceOn = on;
    } catch {
      error = t('account_error');
    }
  }

  async function load() {
    const [o, c, l, w] = await Promise.all([
      client.select<Org>(
        'organisation_staff',
        'role,organisations(id,name,kind,verified_at,province,quintile,area,home_questions_off,parent_notices_ok,build_together_off,children_voice_off)'
      ),
      client.select<ClassRow>(
        'classes',
        'id,organisation_id,name,grade_band,age_from,age_to,language,class_code,enrol_token',
        'order=created_at'
      ),
      client.select<{ class_id: string }>('class_learners', 'class_id'),
      client.select<PendingRow>('pending_enrolments', 'id,class_id,grade,requested_at,expires_at')
    ]);
    childVoice =
      (await client
        .rpc<boolean | null>('legal_switch_on', { p_key: 'children_voice' })
        .catch(() => null)) === true;
    if (o.some((x) => x.organisations && x.organisations.kind !== 'family') && !staffCode)
      staffCode = (await client.rpc<string | null>('my_staff_code', {}).catch(() => null)) ?? '';
    const before = new Map(orgs.map((x) => [x.id, x.form]));
    // Family groups are shown in their own section (Family.svelte), not as schools or clubs.
    orgs = o.flatMap((x) =>
      x.organisations && x.organisations.kind !== 'family'
        ? [
            {
              id: x.organisations.id,
              name: x.organisations.name,
              kind: x.organisations.kind as OrgView['kind'],
              verified: x.organisations.verified_at !== null,
              role: x.role,
              homeOn: !x.organisations.home_questions_off,
              noticesOk: Boolean(x.organisations.parent_notices_ok),
              togetherOn: !x.organisations.build_together_off,
              childVoiceOn: !x.organisations.children_voice_off,
              place: {
                province: x.organisations.province ?? '',
                quintile: x.organisations.quintile ? String(x.organisations.quintile) : '',
                area: x.organisations.area ?? ''
              },
              form: before.get(x.organisations.id) ?? {
                name: '',
                band: '3-4',
                language: languages[0]?.code ?? 'en',
                ageFrom: 9,
                ageTo: 12
              }
            }
          ]
        : []
    );
    classes = c;
    // Each class starts with one empty learner row (kept if a teacher is half-way through one).
    enrolRows = Object.fromEntries(c.map((x) => [x.id, enrolRows[x.id] ?? [blankRow()]]));
    learners = count(l);
    waiting = count(w);
    pending = w;
  }

  onMount(async () => {
    void registerOpen(client).then((open) => (partnerOpen = open));
    try {
      await load();
    } catch {
      error = t('account_error');
    } finally {
      loading = false;
    }
  });

  const savePlace = (e: SubmitEvent, org: OrgView) => {
    e.preventDefault();
    return run(async () => {
      await client.rpc(
        'set_organisation_place',
        placeArgs(org.id, { kind: org.kind, ...org.place })
      );
      message = t('who_saved');
    });
  };

  /** Where an allowance refusal is shown, and for which organisation (AL-c). */
  interface Place {
    at: string;
    org: string;
    admin: boolean;
  }
  /** An allowance refusal shown at its place; anything else is the page's error. */
  function refuse(place: Place, text: string): boolean {
    const why = allowanceRefusal(text);
    if (why) refusal = { ...place, why };
    return why !== null;
  }

  async function run(work: () => Promise<void>, place?: Place) {
    busy = true;
    error = '';
    message = '';
    refusal = null;
    try {
      await work();
      await load();
    } catch (err) {
      // The database explains what's wrong in plain words (e.g. the trial limits).
      const text = err instanceof Error && err.message ? err.message : '';
      if (!(place && refuse(place, text))) error = text || t('account_error');
    } finally {
      busy = false;
    }
  }

  const register = (e: SubmitEvent) => {
    e.preventDefault();
    const problems = organisationProblems(form);
    if (problems.length) {
      error = problems.map(t).join(' ');
      return;
    }
    return run(async () => {
      const id = await client.rpc<string>('register_organisation', registerArgs(form));
      if (id && (form.province || form.quintile || form.area)) {
        await client.rpc('set_organisation_place', placeArgs(id, form));
      }
      message = t('account_org_registered_ok');
      if (id && form.kind === 'organiser' && partnerOpen && partnerTick) {
        // Signed up already: a refused tick only says so (it can be ticked later in settings).
        await setRegister(client, id, true).catch(() => {
          message = `${message} ${t('account_partner_register_error')}`;
        });
      }
      partnerTick = false;
      form = { ...form, name: '', emis: '', registerNo: '', quintile: '', area: '' };
      await load();
    });
  };

  const makeClass = (e: SubmitEvent, org: OrgView) => {
    e.preventDefault();
    return run(
      async () => {
        // Clubs say the ages a group is for, not a grade (LW-19).
        const club = org.kind !== 'school';
        const id = await client.rpc<string>('create_class', {
          p_org: org.id,
          p_name: org.form.name.trim(),
          p_grade_band: club ? 'mixed' : org.form.band,
          p_language: org.form.language
        });
        if (club && id)
          await client.rpc('set_class_ages', {
            p_class: id,
            p_from: org.form.ageFrom,
            p_to: Math.max(org.form.ageFrom, org.form.ageTo)
          });
        org.form.name = '';
      },
      { at: org.id, org: org.id, admin: org.role === 'admin' }
    );
  };

  const endClass = (id: string) => {
    if (!confirm(t('account_class_end_confirm'))) return;
    return run(async () => {
      await client.rpc('end_class', { p_class: id });
    });
  };

  // Show names (FR-22a): a toggle between nicknames and first name + initial, which the
  // certificate service works out from the encrypted name. They live in memory, never in storage,
  // and go when the teacher switches back, leaves the page, or after 30 minutes as a safety net.
  const NAMES_SHOWN_FOR = 30 * 60 * 1000;
  let names = $state<Record<string, { nickname: string; name: string }[]>>({});
  // Timers only, not shown: a plain object, so no reactivity is needed.
  const hideTimers: Record<string, ReturnType<typeof setTimeout> | undefined> = {};
  function hideNames(id?: string) {
    for (const key of id ? [id] : Object.keys(names)) {
      clearTimeout(hideTimers[key]);
      hideTimers[key] = undefined;
    }
    names = id ? Object.fromEntries(Object.entries(names).filter(([k]) => k !== id)) : {};
  }
  onMount(() => {
    const hideAll = () => hideNames();
    const onVisibility = () => document.visibilityState === 'hidden' && hideNames();
    addEventListener('pagehide', hideAll);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      hideNames();
      removeEventListener('pagehide', hideAll);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  });
  const showNames = (c: ClassRow) =>
    run(async () => {
      let shown: { names: { learner: string; name: string }[] };
      try {
        shown = await client.cert('show-names', { class: c.id });
      } catch (err) {
        if (err instanceof AccountError && err.message === 'recent sign-in needed') {
          throw new Error(t('account_names_recent'), { cause: err });
        }
        throw err;
      }
      const roster = await client.select<{
        learner_id: string;
        learners: { nickname: string } | null;
      }>('class_learners', 'learner_id,learners(nickname)', `class_id=eq.${c.id}`);
      const byLearner = new Map(shown.names.map((n) => [n.learner, n.name]));
      names[c.id] = roster
        .map((r) => ({
          nickname: r.learners?.nickname ?? '',
          name: byLearner.get(r.learner_id) ?? ''
        }))
        .sort((a, b) => a.nickname.localeCompare(b.nickname));
      clearTimeout(hideTimers[c.id]);
      hideTimers[c.id] = setTimeout(() => hideNames(c.id), NAMES_SHOWN_FOR);
    });

  async function showQr(c: ClassRow) {
    if (qr[c.id]) return;
    // The QR code library loads only here, when a teacher opens a class.
    const { default: qrcode } = await import('qrcode-generator');
    const code = qrcode(0, 'M');
    code.addData(enrolLink(location.origin, c.enrol_token));
    code.make();
    qr[c.id] = code.createDataURL(6, 8);
  }

  async function copy(c: ClassRow) {
    try {
      await navigator.clipboard.writeText(enrolLink(location.origin, c.enrol_token));
      copied = c.id;
    } catch {
      copied = '';
    }
  }
</script>

<section aria-labelledby="orgs-title" class="orgs">
  <h2 id="orgs-title">{t('account_orgs_title')}</h2>
  {#if loading}
    <p>{t('account_loading')}</p>
  {:else}
    {#if orgs.length === 0}<p>{t('account_orgs_none')}</p>{/if}
    {#if staffCode && orgs.length > 0}
      <p class="muted">{t('account_staff_id')} <strong class="staff-id">{staffCode}</strong></p>
    {/if}
    {#each orgs as org (org.id)}
      <article class="org">
        <h3 class="space-head {org.kind === 'school' ? 'schools' : 'families'}">{org.name}</h3>
        <p class="muted">
          {org.kind === 'school'
            ? t('account_org_school')
            : org.kind === 'organiser'
              ? t('account_org_organiser')
              : t('account_org_club')} ·
          {t(`account_role_${org.role}`)} ·
          {org.verified ? t('account_org_verified') : t('account_org_waiting')}
        </p>
        {#if org.role === 'admin'}
          <label class="check">
            <input
              type="checkbox"
              checked={org.homeOn}
              onchange={(e) => setHome(org, (e.currentTarget as HTMLInputElement).checked)}
            />
            {t('parent_week_school')}
          </label>
          <label class="check">
            <input
              type="checkbox"
              checked={org.noticesOk}
              onchange={(e) => setNotices(org, (e.currentTarget as HTMLInputElement).checked)}
            />
            {t('parent_notices_school')}
          </label>
          <label class="check">
            <input
              type="checkbox"
              checked={org.togetherOn}
              onchange={(e) => setTogether(org, (e.currentTarget as HTMLInputElement).checked)}
            />
            {t('account_rooms_org_on')}
          </label>
          {#if childVoice}
            <label class="check">
              <input
                type="checkbox"
                checked={org.childVoiceOn}
                onchange={(e) => setChildVoice(org, (e.currentTarget as HTMLInputElement).checked)}
              />
              {t('account_rooms_org_child_voice')}
            </label>
            <p class="muted">{t('account_rooms_org_child_voice_about')}</p>
          {/if}
          <details class="place">
            <summary>{t('who_place_title')}</summary>
            <p class="muted">{t('who_place_why')}</p>
            <form onsubmit={(e) => savePlace(e, org)}>
              <label for={`pl-province-${org.id}`}>{t('account_org_province')}</label>
              <select id={`pl-province-${org.id}`} bind:value={org.place.province}>
                <option value="">—</option>
                {#each PROVINCES as p (p)}<option value={p}>{p}</option>{/each}
              </select>
              {#if org.kind === 'school'}
                <label for={`pl-quintile-${org.id}`}>{t('who_quintile')}</label>
                <select id={`pl-quintile-${org.id}`} bind:value={org.place.quintile}>
                  <option value="">—</option>
                  {#each [1, 2, 3, 4, 5] as q (q)}<option value={String(q)}>{q}</option>{/each}
                </select>
              {/if}
              <label for={`pl-area-${org.id}`}>{t('who_area')}</label>
              <select id={`pl-area-${org.id}`} bind:value={org.place.area}>
                <option value="">—</option>
                {#each AREAS as a (a)}<option value={a}>{t(`who_area_${a}`)}</option>{/each}
              </select>
              <button class="button" type="submit" disabled={busy}>{t('who_save')}</button>
            </form>
          </details>
        {/if}
        {#each classes.filter((c) => c.organisation_id === org.id) as c (c.id)}
          <details
            class="class"
            bind:this={classEls[c.id]}
            ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && showQr(c)}
          >
            <summary>
              {c.name} · {c.age_from != null
                ? t('account_class_ages_show')
                    .replace('{from}', String(c.age_from))
                    .replace('{to}', String(c.age_to ?? c.age_from))
                : c.grade_band} · {t('account_class_learners')}: {learners[c.id] ?? 0}
              {#if waiting[c.id]}· {t('account_class_waiting')}: {waiting[c.id]}{/if}
            </summary>
            {#if classHelp && classHelp.howTo.length}
              <div class="class-help">
                <GuideHelp
                  tool="class"
                  guides={classHelp.howTo}
                  words={classHelp.howToWords}
                  tour={false}
                  counts={classHelp.counts}
                  scope={classEls[c.id]}
                  voice={classHelp.voice}
                />
              </div>
            {/if}
            <p data-guide="class-code">
              {t('account_class_code')}: <strong class="code">{spacedCode(c.class_code)}</strong>
            </p>
            <div data-guide="class-link">
              <p>{t('account_class_link')}:</p>
              <p class="link">{enrolLink(location.origin, c.enrol_token)}</p>
              <p class="actions">
                <button type="button" class="button" onclick={() => copy(c)}>
                  {copied === c.id ? t('account_class_copied') : t('account_class_copy')}
                </button>
                <a
                  class="plain"
                  href={whatsappShare(
                    `${t('account_class_share_text')} ${c.name}: ${enrolLink(location.origin, c.enrol_token)}`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t('account_class_whatsapp')}
                </a>
              </p>
            </div>
            <div class="names">
              {#if !org.verified}
                <p class="muted">{t('account_names_after_verify')}</p>
              {:else if names[c.id]}
                <table>
                  <caption>{t('account_names_caption')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t('account_names_nickname')}</th><th scope="col">
                        {t('account_names_name')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {#each names[c.id] ?? [] as n (n.nickname)}
                      <tr>
                        <td>{n.nickname}</td><td>{n.name || t('account_names_not_given')}</td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
                <button type="button" class="button" onclick={() => hideNames(c.id)}>
                  {t('account_names_hide')}
                </button>
              {:else}
                <button type="button" class="button" disabled={busy} onclick={() => showNames(c)}>
                  {t('account_names_show')}
                </button>
                <p class="muted">{t('account_names_note')}</p>
              {/if}
            </div>
            {#if qr[c.id]}
              <img class="qr" src={qr[c.id]} alt={t('account_class_qr')} width="200" height="200" />
            {/if}
            <ClassProgress
              {client}
              {labels}
              classId={c.id}
              language={c.language}
              {helper}
              className={c.name}
              byLevel={org.kind !== 'school'}
            />
            <ClassHandIns {client} {labels} classId={c.id} />
            <ClassRooms {client} {labels} classId={c.id} />
            <ClassJuniorLanding {client} {labels} classId={c.id} />
            {#if org.kind !== 'school'}<ClassPath
                {client}
                {labels}
                classId={c.id}
                ages
              />{:else}<ClassMove
                {client}
                {labels}
                classId={c.id}
                band={c.grade_band}
                onmoved={load}
              />{/if}
            <ClassModules {client} {labels} classId={c.id} />
            <p data-guide="class-collect">
              {#if collectOn}
                <a href={`/collect/?class=${c.id}`}>{t('progress_handin_collect')}</a>
              {:else}
                <span class="muted" data-testid="collect-off">{t('progress_collect_off')}</span>
              {/if}
            </p>
            <ClassSignIn {client} {labels} classId={c.id} className={c.name} />
            <ClassIds {client} {labels} classId={c.id} className={c.name} />
            {#if formal}<ClassTasks {client} {labels} classId={c.id} />{/if}
            <StorySets {client} {labels} classId={c.id} />
            <ClassChallenges {client} {labels} classId={c.id} />
            {#if nuggetsOn}<ClassNuggets {client} {labels} classId={c.id} />{/if}
            {#if wallOn && org.kind !== 'family'}
              <ClassNuggetBoard {client} {labels} classId={c.id} {weekly} />
            {/if}
            {#if builderOn && org.kind !== 'family'}
              <ClassNuggetBuilder {client} {labels} classId={c.id} />
            {/if}
            <ClassHomeWeek {client} {labels} classId={c.id} language={c.language} />
            <details class="enrol-for">
              <summary>{t('account_enrol_title')}</summary>
              <p class="muted">{t('account_enrol_about')}</p>
              {#if !teacherLearnersOn}
                <p class="muted" data-testid="teacher-learners-off">
                  {t('account_enrol_off')}
                </p>
              {:else}
                <p class="muted">{t('who_gender_why')}</p>
                <form onsubmit={(e) => sendEnrolment(e, c)}>
                  {#each rowsFor(c.id) as row, i (i)}
                    <fieldset>
                      <legend>{t('account_enrol_learner')} {i + 1}</legend>
                      <label for={`en-name-${c.id}-${i}`}>{t('account_enrol_name')}</label>
                      <input
                        id={`en-name-${c.id}-${i}`}
                        autocomplete="off"
                        required
                        minlength="2"
                        maxlength="80"
                        bind:value={row.name}
                      />
                      <label for={`en-grade-${c.id}-${i}`}>{t('account_enrol_grade')}</label>
                      <select id={`en-grade-${c.id}-${i}`} bind:value={row.grade}>
                        {#each Array.from({ length: 13 }, (_, g) => g) as g (g)}
                          <option value={g}>{g === 0 ? 'R' : g}</option>
                        {/each}
                      </select>
                      <label for={`en-email-${c.id}-${i}`}>{t('account_enrol_email')}</label>
                      <input
                        id={`en-email-${c.id}-${i}`}
                        type="email"
                        autocomplete="off"
                        required
                        bind:value={row.email}
                      />
                      <GenderField
                        {t}
                        bind:value={row.gender}
                        name={`en-gender-${c.id}-${i}`}
                        why={false}
                      />
                      {#if rowsFor(c.id).length > 1}
                        <button type="button" class="plain" onclick={() => removeRow(c.id, i)}>
                          {t('account_enrol_remove_row')}
                        </button>
                      {/if}
                    </fieldset>
                  {/each}
                  <p class="actions">
                    <button type="button" class="plain" onclick={() => addRow(c.id)}>
                      {t('account_enrol_add_row')}
                    </button>
                    <button type="submit" class="button" disabled={busy}>
                      {t('account_enrol_send')}
                    </button>
                  </p>
                </form>
                {#if refusal?.at === c.id}<AllowanceRefusal
                    {client}
                    {labels}
                    orgId={refusal.org}
                    admin={refusal.admin}
                    refusal={refusal.why}
                  />{/if}
              {/if}
              {#if pending.some((p) => p.class_id === c.id)}
                <h4>{t('account_enrol_waiting')}</h4>
                <ul class="waiting">
                  {#each pending.filter((p) => p.class_id === c.id) as p (p.id)}
                    <li>
                      {t('account_enrol_grade')}
                      {p.grade === 0 ? 'R' : p.grade} · {t('account_enrol_asked')}
                      {day(p.requested_at)} ·
                      {t('account_enrol_until')}
                      {day(p.expires_at)}
                      <button
                        type="button"
                        class="plain"
                        disabled={busy}
                        onclick={() => cancelPending(p.id)}
                      >
                        {t('account_enrol_withdraw')}
                      </button>
                    </li>
                  {/each}
                </ul>
              {/if}
            </details>
            <p>
              <button
                type="button"
                class="plain danger"
                disabled={busy}
                onclick={() => endClass(c.id)}
              >
                {t('account_class_end')}
              </button>
            </p>
          </details>
        {/each}
        <details
          class="class"
          ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && loadStaff(org.id)}
        >
          <summary>{t('account_staff_title')}</summary>
          {#if staff[org.id]}
            <ul>
              {#each staff[org.id] ?? [] as p (p.user_id)}
                <li>
                  {p.display_name} · {t(`account_role_${p.role}`)}
                  {#if org.role === 'admin' && p.role !== 'admin'}
                    <button
                      type="button"
                      class="plain danger"
                      disabled={busy}
                      onclick={() => removeStaff(org.id, p.user_id)}
                    >
                      {t('account_staff_remove')}
                    </button>
                  {/if}
                </li>
              {/each}
            </ul>
          {/if}
          {#if org.role === 'admin'}
            <form onsubmit={(e) => invite(e, org.id)}>
              <h4>{t('account_staff_invite')}</h4>
              <label for={`inv-role-${org.id}`}>{t('account_staff_role')}</label>
              <select id={`inv-role-${org.id}`} bind:value={inviteRole[org.id]}>
                <option value="teacher">{t('account_role_teacher')}</option>
                <option value="coach">{t('account_role_coach')}</option>
                <option value="admin">{t('account_role_admin')}</option>
                {#if org.kind === 'school'}
                  <option value="principal">{t('account_role_principal')}</option>
                  <option value="dh">{t('account_role_dh')}</option>
                {/if}
              </select>
              <button class="button" type="submit" disabled={busy}>
                {t('account_staff_make_link')}
              </button>
            </form>
            {#if invites[org.id]}
              {@const link = invites[org.id] ?? ''}
              <p>{t('account_staff_link_note')}</p>
              <p class="link">{link}</p>
              <p class="actions">
                <button
                  type="button"
                  class="button"
                  onclick={() => copyText(link, `inv-${org.id}`)}
                >
                  {copied === `inv-${org.id}` ? t('account_class_copied') : t('account_class_copy')}
                </button>
                <a
                  class="plain"
                  href={whatsappShare(`${t('account_staff_share_text')} ${org.name}: ${link}`)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t('account_class_whatsapp')}
                </a>
              </p>
            {/if}
          {/if}
        </details>
        {#if org.role === 'admin'}
          <OrgModules {client} {labels} orgId={org.id} />
          <OrgLimits {client} {labels} orgId={org.id} />
          <OrgBoards {client} {labels} orgId={org.id} />
          {#if org.kind === 'organiser'}
            <PartnerRegister {client} {labels} orgId={org.id} name={org.name} />
            <PayAccount {client} {labels} orgId={org.id} />
          {/if}
        {/if}
        {#if formal && org.kind === 'school'}
          <FormalEnrolment {client} {labels} orgId={org.id} verified={org.verified} />
          {#if org.verified}
            <ProgrammePanel
              {client}
              {labels}
              orgId={org.id}
              smt={org.role === 'principal' || org.role === 'dh'}
              {languages}
            />
            {#if org.role === 'principal' || org.role === 'dh'}
              <SignOffs {client} {labels} orgId={org.id} />
            {/if}
          {/if}
        {/if}
        {#if org.kind === 'organiser'}
          <p class="muted">
            {org.verified ? t('account_org_organiser_ready') : t('account_org_organiser_wait')}
            <a href="/competitions/">{t('account_org_organiser_events')}</a>
          </p>
        {:else}
          <form onsubmit={(e) => makeClass(e, org)}>
            <h4>{t('account_class_new')}</h4>
            <label for={`cls-name-${org.id}`}>{t('account_class_name')}</label>
            <input
              id={`cls-name-${org.id}`}
              required
              minlength="2"
              maxlength="60"
              bind:value={org.form.name}
            />
            {#if org.kind === 'school'}
              <label for={`cls-band-${org.id}`}>{t('account_class_grades')}</label>
              <select id={`cls-band-${org.id}`} bind:value={org.form.band}>
                {#each GRADE_BANDS as b (b)}<option value={b}>
                    {b === 'mixed' ? t('account_grades_mixed') : b}
                  </option>{/each}
              </select>
            {:else}
              <fieldset class="ages">
                <legend>{t('account_class_ages')}</legend>
                <label for={`cls-from-${org.id}`}>{t('account_class_ages_from')}</label>
                <input
                  id={`cls-from-${org.id}`}
                  type="number"
                  inputmode="numeric"
                  min="5"
                  max="99"
                  required
                  bind:value={org.form.ageFrom}
                />
                <label for={`cls-to-${org.id}`}>{t('account_class_ages_to')}</label>
                <input
                  id={`cls-to-${org.id}`}
                  type="number"
                  inputmode="numeric"
                  min="5"
                  max="99"
                  required
                  bind:value={org.form.ageTo}
                />
              </fieldset>
            {/if}
            <label for={`cls-lang-${org.id}`}>{t('account_class_language')}</label>
            <select id={`cls-lang-${org.id}`} bind:value={org.form.language}>
              {#each languages as l (l.code)}<option value={l.code}>{l.native}</option>{/each}
            </select>
            <button class="button" type="submit" disabled={busy}>
              {t('account_class_create')}
            </button>
          </form>
          {#if refusal?.at === org.id}<AllowanceRefusal
              {client}
              {labels}
              orgId={refusal.org}
              admin={refusal.admin}
              refusal={refusal.why}
            />{/if}
        {/if}
      </article>
    {/each}

    <details class="register">
      <summary>{t('account_org_register_title')}</summary>
      <form onsubmit={register}>
        <fieldset>
          <legend>{t('account_org_kind')}</legend>
          <label class="check">
            <input type="radio" value="school" bind:group={form.kind} />
            {t('account_org_school')}
          </label>
          <label class="check">
            <input type="radio" value="club" bind:group={form.kind} />
            {t('account_org_club')}
          </label>
          {#if guests}
            <label class="check">
              <input type="radio" value="organiser" bind:group={form.kind} />
              {t('account_org_organiser')}
            </label>
          {/if}
        </fieldset>
        {#if form.kind === 'organiser'}<p class="muted">{t('account_org_organiser_about')}</p>{/if}
        <label for="org-name">{t('account_org_name')}</label>
        <input id="org-name" required minlength="2" maxlength="120" bind:value={form.name} />
        <label for="org-province">{t('account_org_province')}</label>
        <select id="org-province" bind:value={form.province}>
          <option value="">—</option>
          {#each PROVINCES as p (p)}<option value={p}>{p}</option>{/each}
        </select>
        {#if form.kind === 'school'}
          <label for="org-quintile">{t('who_quintile')}</label>
          <select id="org-quintile" bind:value={form.quintile}>
            <option value="">—</option>
            {#each [1, 2, 3, 4, 5] as q (q)}<option value={String(q)}>{q}</option>{/each}
          </select>
        {/if}
        <label for="org-area">{t('who_area')}</label>
        <select id="org-area" bind:value={form.area}>
          <option value="">—</option>
          {#each AREAS as a (a)}<option value={a}>{t(`who_area_${a}`)}</option>{/each}
        </select>
        {#if form.kind === 'school'}
          <label for="org-emis">{t('account_org_emis')}</label>
          <input
            id="org-emis"
            inputmode="numeric"
            pattern={'[0-9]{6,12}'}
            required
            bind:value={form.emis}
          />
        {:else if form.kind === 'organiser'}
          <label for="org-reg">{t('account_org_register_no')}</label>
          <input id="org-reg" required maxlength="40" bind:value={form.registerNo} />
          {#if partnerOpen}
            <label class="check">
              <input type="checkbox" bind:checked={partnerTick} />
              {tickText(labels, form.name)}
            </label>
            <p class="muted">{t('account_partner_register_optional')}</p>
          {/if}
        {:else}
          <label class="check">
            <input type="checkbox" bind:checked={form.registered} />
            {t('account_org_registered')}
          </label>
          {#if form.registered}
            <label for="org-reg">{t('account_org_register_no')}</label>
            <input id="org-reg" required maxlength="40" bind:value={form.registerNo} />
          {/if}
        {/if}
        <button class="button" type="submit" disabled={busy}>
          {t('account_org_register_button')}
        </button>
      </form>
    </details>
  {/if}
  {#if message}<p class="message" role="status">{message}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  .class-help {
    display: flex;
    justify-content: flex-end;
  }
  .orgs form {
    display: grid;
    gap: var(--space-2);
    max-width: 24rem;
    margin-block: var(--space-4);
  }
  .orgs input,
  .orgs select {
    font: inherit;
    padding: 0.6rem;
    min-height: 44px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  .org {
    margin-block: var(--space-6);
  }
  .class,
  .register {
    margin-block: var(--space-2);
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  summary {
    min-height: 44px;
    display: flex;
    align-items: center;
    cursor: pointer;
  }
  .code {
    font-size: 1.25rem;
    letter-spacing: 0.1em;
  }
  .link {
    overflow-wrap: anywhere;
    font-size: 0.875rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    align-items: center;
  }
  .orgs button {
    min-height: 44px;
    font: inherit;
    cursor: pointer;
  }
  .orgs .button {
    border: 0;
    justify-content: center;
    font-weight: 600;
  }
  .orgs .plain {
    border: 0;
    background: none;
    color: var(--color-link, inherit);
    text-decoration: underline;
    padding: 0;
    min-height: 44px;
    display: inline-flex;
    align-items: center;
  }
  .danger {
    color: var(--color-error);
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  .enrol-for form {
    display: grid;
    gap: var(--space-2);
  }
  .enrol-for fieldset {
    display: grid;
    gap: var(--space-1, 0.25rem);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  .enrol-for input,
  .enrol-for select {
    font: inherit;
    padding: 0.6rem;
    min-height: 44px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  .enrol-for summary {
    min-height: 44px;
    padding-block: 0.6rem;
    cursor: pointer;
  }
  .waiting li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .names table {
    border-collapse: collapse;
    width: 100%;
    margin-block: var(--space-2);
  }
  .names caption {
    text-align: left;
    font-weight: 600;
  }
  .names th,
  .names td {
    text-align: left;
    padding: 0.4rem;
    border-bottom: 1px solid var(--color-border);
    overflow-wrap: anywhere;
  }
  .staff-id {
    font-family: ui-monospace, monospace;
    letter-spacing: 0.05em;
  }
  .qr {
    display: block;
    image-rendering: pixelated;
    background: #fff; /* real colour: a QR code needs a white edge */
  }
  .error {
    color: var(--color-error);
  }
  .ages {
    display: grid;
    grid-template-columns: auto 5rem;
    gap: var(--space-2);
    align-items: center;
    border: 0;
    padding: 0;
    margin: 0;
  }
  .ages legend {
    grid-column: 1 / -1;
    padding: 0;
    font-weight: 600;
  }
</style>
