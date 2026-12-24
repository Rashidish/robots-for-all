<script lang="ts">
  // Competitions CPT-1 (docs/specs/competitions.md CP-1 to CP-3, §3): the competitions this visitor
  // may see (anyone, signed in or not), and for teachers and coaches: set one up for their school,
  // club or class, open it, share the invitation code, accept another organiser's invitation, and
  // (for a school's lead teacher) choose who may organise. The database checks every rule.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { whoEnters } from '../competitions/entrant';
  import RegisterWays from './RegisterWays.svelte';
  import ClassCompetitions from './ClassCompetitions.svelte';
  import CompetitionJudges from './CompetitionJudges.svelte';
  import CompetitionResults from './CompetitionResults.svelte';
  import CompetitionTeams from './CompetitionTeams.svelte';
  import BuildGallery from './BuildGallery.svelte';
  import BuyTickets from './BuyTickets.svelte';
  import GalleryReview from './GalleryReview.svelte';
  import Leaderboard from './Leaderboard.svelte';
  import type { RoundChoice } from '../competitions/rounds';
  import MatchSetup from './MatchSetup.svelte';
  import JudgingSetup from './JudgingSetup.svelte';
  import PrizeSetup from './PrizeSetup.svelte';
  import BrandSetup from './BrandSetup.svelte';
  import ExtraTerms from './ExtraTerms.svelte';
  import GuestTeams from './GuestTeams.svelte';
  import CompetitionStats from './CompetitionStats.svelte';
  import { countView } from '../competitions/views';
  import GuideHelp from './GuideHelp.svelte';
  import type { ToolHelp } from '../guides/page';
  import {
    choicesFor,
    choiceValue,
    type EventTemplateChoice,
    parseChoice
  } from '../competitions/event-templates';
  import {
    BRACKET_KEY,
    BRACKETS,
    cleanInvite,
    type CompetitionForm,
    emptyForm,
    ENTRY,
    FORMATS,
    hasEventDay,
    formFrom,
    challengeArgs,
    formProblems,
    hasAttempts,
    isRobot,
    isTryIt,
    type ListedCompetition,
    type MyCompetition,
    needsWorld,
    saveArgs,
    sortListed,
    spacedInvite,
    VISIBILITY
  } from '../competitions/forms';

  interface Props {
    labels: Record<string, string>;
    worlds: { id: string; name: string }[];
    seasons: { id: string; name: string }[];
    language: string;
    /** Site switches for sponsors and prizes (CPT-7) and guest teams (event builder EV-c). */
    switches?: { sponsors: boolean; prizes: boolean; guests?: boolean };
    /** Published templates an event can run from (EV-30); the database has the final say. */
    templates?: EventTemplateChoice[];
    /** Try it challenges a round can use (machines TI-c2d2), with their targets. */
    challenges?: RoundChoice[];
    /** How do I…? for organisers (guides GD-d4b); null when the Guides switch is off. */
    eventHelp?: ToolHelp | null;
  }
  let {
    labels,
    worlds,
    seasons,
    language,
    switches = { sponsors: false, prizes: false },
    templates = [],
    challenges = [],
    eventHelp = null
  }: Props = $props();
  // Each event's card and the form: the scopes their Help points into (GD-d4b).
  let eventEls = $state<Record<string, HTMLElement | undefined>>({});
  let formEl = $state<HTMLElement | undefined>();
  const helpFor = (ids: string[]) => eventHelp?.howTo.filter((g) => ids.includes(g.id)) ?? [];
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  interface Org {
    role: 'admin' | 'teacher' | 'coach';
    organisations: { id: string; name: string; kind: string; verified_at: string | null } | null;
  }
  interface Place {
    value: string;
    name: string;
    verified: boolean;
  }

  let signedIn = $state(false);
  // Nobody registered on this phone: neither an adult nor a learner (AP-3, AP-a2c2b).
  let nobody = $state(false);
  let listed = $state<ListedCompetition[]>([]);
  /** Each Try it round's challenge and target (TI-c2d2), for the list and the form. */
  let rounds = $state<Record<string, { challenge_id: string; target: number | string }>>({});
  let mine = $state<MyCompetition[]>([]);
  // Competitions paused by a switch in the back office (CPT-8, CP-39): results stay readable.
  let paused = $state<Record<string, boolean>>({});
  async function loadPaused(ids: string[]) {
    const runs = await Promise.all(
      ids.map((id) =>
        client.rpc<boolean>('competition_running', { p_competition: id }).catch(() => true)
      )
    );
    paused = { ...paused, ...Object.fromEntries(ids.map((id, i) => [id, runs[i] === false])) };
  }
  let places = $state<Place[]>([]);
  let leads = $state<{ id: string; name: string }[]>([]);
  let staff = $state<Record<string, { user_id: string; display_name: string; role: string }[]>>({});
  let organisers = $state<Record<string, string[]>>({});
  let form = $state<CompetitionForm>(emptyForm());
  let showForm = $state(false);
  let invite = $state('');
  let inviteFor = $state('');
  let found = $state<{ id: string; name: string; organiser: string } | null>(null);
  let busy = $state(false);
  let error = $state('');
  let message = $state('');
  let loaded = $state(false);
  // Leaderboards open under their card (CPT-3); ?c=<id> opens one from a shared link.
  let boards = $state<Record<string, boolean>>({});
  // Remote build galleries opened on the page (SUB-4d4b).
  let galleries = $state<Record<string, boolean>>({});
  // Event builder EV-41: the tickets panel loads only when opened (or the event's own link).
  let ticketsOpen = $state<Record<string, boolean>>({});
  // EV-k2a: the events with a programme get a Programme link on their cards.
  let withProgramme = $state<readonly string[]>([]);
  // EV-FO: the events that can be followed remotely get a Follow link on their cards (EV-71).
  let withFollow = $state<readonly string[]>([]);
  // EV-k3a: and the events with stands an Exhibition link.
  let withExhibition = $state<readonly string[]>([]);
  // EV-k3b: and the events whose shifts this adult runs or works a Shifts link.
  let withShifts = $state<readonly string[]>([]);
  // EN-a: organisers may ask to show children's names while that legal switch is on.
  let namesSwitch = $state(false);
  // EV-k3c: and the events whose survey this person can answer (or runs) a Feedback link.
  let withFeedback = $state<readonly string[]>([]);
  // EV-k3d: and the events with a published impact report an Impact link (signed out too).
  let withImpact = $state<readonly string[]>([]);
  // EV-k3e: and the events with a hackathon this adult runs or teaches for a Hackathon link.
  let withHackathon = $state<readonly string[]>([]);
  // EV-k3g: and the events with merchandise or donations open to this adult a Shop link.
  // EV-k3h: and the events whose sponsor packages have sponsors a Sponsors link (signed out too).
  let withSponsors = $state<readonly string[]>([]);
  let withSales = $state<readonly string[]>([]);
  let teacher = $state(false);
  // Real-robot events this adult judges (CPT-4).
  let judging = $state<{ id: string; name: string; opens_at: string; closes_at: string }[]>([]);

  const when = (iso: string) =>
    new Date(iso).toLocaleString(`${language}-ZA`, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    });
  const placeVerified = (value: string) => places.find((p) => p.value === value)?.verified ?? false;
  // The template a new or draft event runs from (EV-30): '' is the format's built-in one.
  let template = $state('');
  const BUILT_IN: Record<string, string> = {
    sim_challenge: 'simulator-challenge',
    season_run: 'season-skills-run',
    maze_day: 'surprise-maze-day',
    robot_timed: 'timed-run',
    robot_showcase: 'showcase',
    robot_match: 'robot-matches',
    robot_missions: 'mission-day'
  };
  const templateChoices = $derived(choicesFor(templates, form.format, BUILT_IN[form.format]));
  const worldChoices = $derived(form.format === 'season_run' ? seasons : worlds);
  const problems = $derived(formProblems(form, placeVerified(form.organiser)));
  const roundChoice = $derived(challenges.find((c) => c.id === form.challenge));
  const challengeName = (id: string) => challenges.find((c) => c.id === id)?.name ?? id;
  const roundLabel = (id: string) => {
    const r = rounds[id];
    if (!r) return '';
    const pc = challenges.find((c) => c.id === r.challenge_id)?.percent ? '%' : '';
    return `${challengeName(r.challenge_id)} (${t('comp_round_target')} ${Number(r.target)}${pc})`;
  };

  /** Asks for the challenge of each Try it round among these competitions. */
  async function loadRounds(ids: string[]) {
    if (ids.length === 0) return;
    try {
      const rows = signedIn
        ? await client.rpc<{ id: string; challenge_id: string; target: number }[]>(
            'tryit_round_challenges',
            { p_ids: ids }
          )
        : await fetch('/db/rest/v1/rpc/tryit_round_challenges', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ p_ids: ids })
          }).then((r) => (r.ok ? r.json() : []));
      for (const r of rows as { id: string; challenge_id: string; target: number }[])
        rounds[r.id] = { challenge_id: r.challenge_id, target: r.target };
    } catch {
      // The list shows the format alone.
    }
  }
  const roundIds = (list: { id: string; format: string }[]) =>
    list.filter((c) => isTryIt(c.format)).map((c) => c.id);

  async function loadList() {
    const s = await client.session().catch(() => null);
    signedIn = s !== null;
    if (signedIn) {
      listed = sortListed(await client.rpc<ListedCompetition[]>('competitions_list'));
      void loadPaused(listed.map((c) => c.id));
      void loadRounds(roundIds(listed));
      void client
        .rpc<string[]>('events_with_programme')
        .then((ids) => (withProgramme = ids ?? []))
        .catch(() => undefined);
      void client
        .rpc<string[]>('events_with_follow')
        .then((ids) => (withFollow = ids ?? []))
        .catch(() => undefined);
      void client
        .rpc<string[]>('events_with_exhibition')
        .then((ids) => (withExhibition = ids ?? []))
        .catch(() => undefined);
      void client
        .rpc<boolean | null>('legal_switch_on', { p_key: 'child_names_at_events' })
        .then((on) => (namesSwitch = on === true))
        .catch(() => undefined);
      void client
        .rpc<string[]>('events_with_shifts')
        .then((ids) => (withShifts = ids ?? []))
        .catch(() => undefined);
      void client
        .rpc<string[]>('events_with_feedback')
        .then((ids) => (withFeedback = ids ?? []))
        .catch(() => undefined);
      void client
        .rpc<string[]>('events_with_impact')
        .then((ids) => (withImpact = ids ?? []))
        .catch(() => undefined);
      void client
        .rpc<string[]>('events_with_hackathon')
        .then((ids) => (withHackathon = ids ?? []))
        .catch(() => undefined);
      void client
        .rpc<string[]>('events_with_sales')
        .then((ids) => (withSales = ids ?? []))
        .catch(() => undefined);
      void client
        .rpc<string[]>('events_with_sponsor_packages')
        .then((ids) => (withSponsors = ids ?? []))
        .catch(() => undefined);
      return;
    }
    // Signed out: public competitions only, without a token.
    const res = await fetch('/db/rest/v1/rpc/competitions_list', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    });
    listed = res.ok ? sortListed((await res.json()) as ListedCompetition[]) : [];
    void loadRounds(roundIds(listed));
    void fetch('/db/rest/v1/rpc/events_with_programme', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    })
      .then(
        async (r) => (withProgramme = r.ok ? (((await r.json()) as string[] | null) ?? []) : [])
      )
      .catch(() => undefined);
    void fetch('/db/rest/v1/rpc/events_with_follow', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    })
      .then(async (r) => (withFollow = r.ok ? (((await r.json()) as string[] | null) ?? []) : []))
      .catch(() => undefined);
    void fetch('/db/rest/v1/rpc/events_with_exhibition', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    })
      .then(
        async (r) => (withExhibition = r.ok ? (((await r.json()) as string[] | null) ?? []) : [])
      )
      .catch(() => undefined);
    void fetch('/db/rest/v1/rpc/events_with_impact', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    })
      .then(async (r) => (withImpact = r.ok ? (((await r.json()) as string[] | null) ?? []) : []))
      .catch(() => undefined);
    void fetch('/db/rest/v1/rpc/events_with_sponsor_packages', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    })
      .then(async (r) => (withSponsors = r.ok ? (((await r.json()) as string[] | null) ?? []) : []))
      .catch(() => undefined);
  }

  async function loadMine() {
    if (!signedIn) return;
    const [o, k, m] = await Promise.all([
      client.select<Org>('organisation_staff', 'role,organisations(id,name,kind,verified_at)'),
      client.select<{ id: string; name: string; organisation_id: string }>(
        'classes',
        'id,name,organisation_id',
        'order=created_at'
      ),
      client.rpc<MyCompetition[]>('my_competitions')
    ]);
    const orgs = o.filter((x) => x.organisations && x.organisations.kind !== 'family');
    const verified = new Map(
      orgs.map((x) => [x.organisations?.id, x.organisations?.verified_at !== null])
    );
    places = [
      ...orgs
        .filter(
          (x) =>
            x.role === 'admin' ||
            x.organisations?.kind === 'club' ||
            x.organisations?.kind === 'organiser'
        )
        .map((x) => ({
          value: `org:${x.organisations?.id}`,
          name: x.organisations?.name ?? '',
          verified: x.organisations?.verified_at !== null
        })),
      ...k.map((c) => ({
        value: `class:${c.id}`,
        name: `${c.name} (${orgs.find((x) => x.organisations?.id === c.organisation_id)?.organisations?.name ?? ''})`,
        verified: verified.get(c.organisation_id) ?? false
      }))
    ];
    leads = orgs
      .filter((x) => x.role === 'admin' && x.organisations?.kind === 'school')
      .map((x) => ({ id: x.organisations?.id ?? '', name: x.organisations?.name ?? '' }));
    mine = m;
    await loadRounds(roundIds(m));
    void loadPaused(m.filter((c) => c.status === 'open').map((c) => c.id));
    for (const l of leads) {
      staff[l.id] = await client.rpc('organisation_staff_list', { p_org: l.id });
      organisers[l.id] = await client
        .rpc<string[]>('competition_organisers_list', { p_org: l.id })
        .catch(() => []);
    }
    teacher = k.length > 0;
    judging = await client.rpc<typeof judging>('competitions_to_judge').catch(() => []);
    if (!form.organiser && places[0]) form.organiser = places[0].value;
  }

  async function run(work: () => Promise<void>, done = '') {
    busy = true;
    error = '';
    message = '';
    try {
      await work();
      message = done;
      await loadList();
      await loadMine();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  const save = (e: SubmitEvent) => {
    e.preventDefault();
    if (problems.length > 0) return;
    void run(async () => {
      const id = await client.rpc<string>('save_competition', saveArgs(form));
      if (hasAttempts(form.format))
        await client.rpc('set_competition_attempts', { p_id: id, p_max: form.attempts });
      if (isTryIt(form.format))
        await client.rpc('set_competition_challenge', challengeArgs(id, form));
      const builtIn = BUILT_IN[form.format];
      const chosen = parseChoice(template) ?? (builtIn ? { id: builtIn, version: 1 } : null);
      if (templateChoices.length > 1 && chosen)
        await client.rpc('set_competition_template', {
          p_id: id,
          p_template: chosen.id,
          p_version: chosen.version
        });
      template = '';
      showForm = false;
      form = emptyForm(form.organiser);
    }, t('comp_saved'));
  };
  const status = (id: string, s: 'draft' | 'open' | 'cancelled') =>
    run(() => client.rpc('set_competition_status', { p_id: id, p_status: s }), t('comp_saved'));
  const edit = (c: MyCompetition) => {
    form = formFrom(c);
    const r = rounds[c.id];
    if (r) form = { ...form, challenge: r.challenge_id, target: String(Number(r.target)) };
    template = '';
    showForm = true;
    void client
      .rpc<{ template_id: string | null; template_version: number | null }[]>('event_setup', {
        p_id: c.id
      })
      .then(([s]) => {
        if (s?.template_id && s.template_version && s.template_id !== BUILT_IN[c.format])
          template = choiceValue({ id: s.template_id, version: s.template_version });
      })
      .catch(() => undefined);
  };
  const lookUp = (e: SubmitEvent) => {
    e.preventDefault();
    const code = cleanInvite(invite);
    if (!code) {
      error = t('comp_invite_bad');
      return;
    }
    void run(async () => {
      const [c] = await client.rpc<{ id: string; name: string; organiser: string }[]>(
        'competition_for_code',
        { p_code: code }
      );
      found = c ?? null;
      if (!c) throw new AccountError(t('comp_invite_bad'), 404);
    });
  };
  const accept = () => {
    const code = cleanInvite(invite);
    const [kind, id] = inviteFor.split(':');
    if (!code || !id) return;
    void run(async () => {
      await client.rpc('accept_competition_invitation', {
        p_code: code,
        p_org: kind === 'org' ? id : null,
        p_class: kind === 'class' ? id : null
      });
      found = null;
      invite = '';
    }, t('comp_invite_accepted'));
  };
  const setOrganiser = (org: string, user: string, on: boolean) =>
    run(() => client.rpc('set_competition_organiser', { p_org: org, p_user: user, p_on: on }));

  const formatName = (f: string) => t(`comp_format_${f.replace('_', '')}`);
  const worldName = (id: string | null) =>
    [...worlds, ...seasons].find((w) => w.id === id)?.name ?? id ?? '';

  onMount(async () => {
    const asked = new URLSearchParams(window.location.search).get('c');
    if (asked && /^[0-9a-f-]{36}$/.test(asked)) {
      boards[asked] = true;
      ticketsOpen[asked] = true;
      void countView(asked, 'competition');
    }
    try {
      await loadList();
      await loadMine();
    } catch {
      error = t('comp_error');
    }
    if (!signedIn) nobody = (await whoEnters()) === null;
    loaded = true;
  });
</script>

<div class="comps">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}

  <h2>{t('comp_list_title')}</h2>
  {#if !loaded}
    <p class="muted">{t('comp_loading')}</p>
  {:else if listed.length === 0}
    <p class="muted">{t('comp_list_none')}</p>
  {:else}
    <ul class="cards" role="list">
      {#each listed as c (c.id)}
        <li class="card">
          <h3>{c.name}</h3>
          <p>
            {c.organiser}{c.province ? ` · ${c.province}` : ''} ·
            <strong>{t(`comp_state_${c.state}`)}</strong>
          </p>
          {#if paused[c.id]}
            <p class="notice" role="status">{t('comp_paused')}</p>
          {/if}
          <p>
            {formatName(c.format)}{c.world_id ? `: ${worldName(c.world_id)}` : ''}{rounds[c.id]
              ? `: ${roundLabel(c.id)}`
              : ''} ·
            {when(c.opens_at)} – {when(c.closes_at)}
          </p>
          <p class="muted">
            {c.brackets.map((b) => t(BRACKET_KEY[b as keyof typeof BRACKET_KEY] ?? b)).join(', ')} ·
            {c.team_min === c.team_max
              ? `${t('comp_team')}: ${c.team_max}`
              : `${t('comp_team')}: ${c.team_min}–${c.team_max}`}
          </p>
          {#if c.description}<p>{c.description}</p>{/if}
          {#if c.state === 'open' || c.state === 'closed'}
            <div class="actions">
              <button
                type="button"
                aria-expanded={boards[c.id] ?? false}
                onclick={() => (boards[c.id] = !boards[c.id])}
              >
                {t('comp_board_title')}
              </button>
              <a href={`?c=${c.id}`}>{t('comp_board_link')}</a>
              {#if c.state === 'open' && c.format.startsWith('robot_')}
                <a href="passes/">{t('comp_pass_open_app')}</a>
              {/if}
              {#if c.state === 'open' && isTryIt(c.format)}
                <a href="../machines/round/">{t('comp_round_enter')}</a>
              {/if}
              {#if c.format === 'build_remote' && c.state === 'closed'}
                <button
                  type="button"
                  aria-expanded={galleries[c.id] ?? false}
                  onclick={() => (galleries[c.id] = !galleries[c.id])}
                >
                  {t('comp_gallery_public_title')}
                </button>
              {/if}
            </div>
            {#if boards[c.id]}<Leaderboard id={c.id} {labels} {language} {switches} />{/if}
            {#if galleries[c.id]}<BuildGallery id={c.id} {labels} {client} />{/if}
          {/if}
          {#if c.state === 'upcoming' || c.state === 'open'}
            <button
              type="button"
              aria-expanded={ticketsOpen[c.id] ?? false}
              onclick={() => (ticketsOpen[c.id] = !ticketsOpen[c.id])}
            >
              {t('comp_tkt_buy_title')}
            </button>
            {#if ticketsOpen[c.id]}<BuyTickets id={c.id} {labels} />{/if}
          {/if}
          {#if withFollow.includes(c.id)}
            <p><a href={`follow/?c=${c.id}`}>{t('comp_follow_link')}</a></p>
          {/if}
          {#if withProgramme.includes(c.id)}
            <p><a href={`programme/?c=${c.id}`}>{t('comp_prog_link')}</a></p>
          {/if}
          {#if withExhibition.includes(c.id)}
            <p><a href={`exhibition/?c=${c.id}`}>{t('comp_exh_link')}</a></p>
            <p><a href={`table-plan/?c=${c.id}`}>{t('comp_tp_link')}</a></p>
          {/if}
          {#if withShifts.includes(c.id)}
            <p><a href={`shifts/?c=${c.id}`}>{t('comp_shift_link')}</a></p>
          {/if}
          {#if withFeedback.includes(c.id)}
            <p><a href={`feedback/?c=${c.id}`}>{t('comp_fb_link')}</a></p>
          {/if}
          {#if withImpact.includes(c.id)}
            <p><a href={`impact/?c=${c.id}`}>{t('comp_imp_link')}</a></p>
          {/if}
          {#if withHackathon.includes(c.id)}
            <p><a href={`hackathon/?c=${c.id}`}>{t('comp_hack_link')}</a></p>
          {/if}
          {#if withSales.includes(c.id)}
            <p><a href={`sales/?c=${c.id}`}>{t('comp_sale_link')}</a></p>
          {/if}
          {#if switches.sponsors && withSponsors.includes(c.id)}
            <p><a href={`sponsors/?c=${c.id}`}>{t('comp_spk_link')}</a></p>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if loaded && !signedIn && nobody}
    <!-- Taking part needs registering (access and profile AP-3, AP-a2c2b). -->
    <RegisterWays
      reason={t('comp_register_why')}
      {labels}
      learnerHref="../me/"
      adultHref="../account/"
    />
  {:else if loaded && !signedIn}
    <p class="muted">{t('comp_sign_in')} <a href="../account/">{t('comp_sign_in_link')}</a></p>
  {/if}

  {#if signedIn && judging.length > 0}
    <h2>{t('comp_judging_title')}</h2>
    <ul role="list">
      {#each judging as j (j.id)}
        <li>
          <a href={`judge/?c=${j.id}`}>{j.name}</a> · {when(j.opens_at)} – {when(j.closes_at)}
        </li>
      {/each}
    </ul>
    <p><a href="pack/">{t('comp_pack_link')}</a></p>
  {/if}

  {#if signedIn && teacher}
    <CompetitionTeams {labels} {client} />
    <ClassCompetitions {labels} {client} />
  {/if}

  {#if signedIn && places.length > 0}
    <h2>{t('comp_mine_title')}</h2>
    {#if mine.length === 0}
      <p class="muted">{t('comp_mine_none')}</p>
    {/if}
    <p><a href="cohosts/">{t('comp_host_join_link')}</a></p>
    <p><a href="next-round/">{t('comp_nr_mine_link')}</a></p>
    {#each mine as c (c.id)}
      <section class="card" bind:this={eventEls[c.id]}>
        <h3>{c.name}</h3>
        {#if eventHelp && helpFor(['ready', 'results']).length}
          <div class="event-help">
            <GuideHelp
              tool="event"
              guides={helpFor(['ready', 'results'])}
              words={eventHelp.howToWords}
              tour={false}
              counts={eventHelp.counts}
              scope={eventEls[c.id]}
              voice={eventHelp.voice}
            />
          </div>
        {/if}
        <p>
          <strong>{t(`comp_status_${c.status}`)}</strong> · {t(`comp_vis_${c.visibility}`)} ·
          {when(c.opens_at)} – {when(c.closes_at)}
        </p>
        {#if paused[c.id]}
          <p class="notice" role="status">{t('comp_paused')}</p>
        {/if}
        {#if rounds[c.id]}<p class="muted">{roundLabel(c.id)}</p>{/if}
        {#if c.format === 'maze_day' && c.maze_number}
          <p class="muted">{t('comp_maze_secret')} {c.maze_number}</p>
        {/if}
        {#if c.needs_check}<p class="muted">{t('comp_needs_check')}</p>{/if}
        {#if isRobot(c.format) && c.status === 'open'}
          <div data-guide="event-judges">
            <CompetitionJudges id={c.id} {labels} {client} eventDays={hasEventDay(c.format)} />
          </div>
        {/if}
        {#if c.format === 'robot_match' && c.status === 'open'}
          <MatchSetup id={c.id} {labels} {client} />
        {/if}
        {#if hasEventDay(c.format) && c.status === 'open'}
          <JudgingSetup id={c.id} {labels} {client} />
        {/if}
        {#if c.status === 'draft' || c.status === 'open'}
          <div data-guide="event-brand"><BrandSetup id={c.id} {labels} {client} /></div>
          <div data-guide="event-terms">
            <ExtraTerms id={c.id} status={c.status} {labels} {client} />
          </div>
        {/if}
        {#if c.visibility === 'public' && (c.status === 'draft' || c.status === 'open')}
          <p><a href={`tickets/?c=${c.id}`}>{t('comp_tkt_link')}</a></p>
          <p><a href={`services/?c=${c.id}`}>{t('comp_svc_link')}</a></p>
          <p><a href={`programme/?c=${c.id}`}>{t('comp_prog_link_edit')}</a></p>
          <p><a href={`exhibition/?c=${c.id}`}>{t('comp_exh_link_edit')}</a></p>
          <p><a href={`next-round/?c=${c.id}`}>{t('comp_nr_link')}</a></p>
          <p><a href={`table-plan/?c=${c.id}`}>{t('comp_tp_link_edit')}</a></p>
          <p><a href={`shifts/?c=${c.id}`}>{t('comp_shift_link_edit')}</a></p>
          <p><a href={`feedback/?c=${c.id}`}>{t('comp_fb_link_edit')}</a></p>
          <p><a href={`impact/?c=${c.id}`}>{t('comp_imp_link_edit')}</a></p>
          <p><a href={`hackathon/?c=${c.id}`}>{t('comp_hack_link_edit')}</a></p>
          <p><a href={`sales/?c=${c.id}`}>{t('comp_sale_link_edit')}</a></p>
          {#if !c.class_id}
            <p><a href={`cohosts/?c=${c.id}`}>{t('comp_host_link')}</a></p>
          {/if}
        {/if}
        {#if namesSwitch}
          <p><a href={`names/?c=${c.id}`}>{t('comp_names_link')}</a></p>
        {/if}
        {#if switches.prizes && c.status === 'open'}
          <PrizeSetup id={c.id} {labels} {client} />
        {/if}
        {#if switches.guests && (c.status === 'draft' || c.status === 'open')}
          <GuestTeams id={c.id} status={c.status} {labels} {client} />
        {/if}
        {#if c.format === 'build_remote' && c.status !== 'draft'}
          <GalleryReview id={c.id} {labels} {client} />
        {/if}
        {#if c.status === 'open'}
          <div data-guide="event-results"><CompetitionResults id={c.id} {labels} {client} /></div>
          <div data-guide="event-stats"><CompetitionStats id={c.id} {labels} {client} /></div>
        {/if}
        {#if c.hidden_reason}<p class="error">{t('comp_hidden')} {c.hidden_reason}</p>{/if}
        {#if c.entry === 'invited'}
          <p data-guide="event-invite">
            {t('comp_invite_code')} <strong class="code">{spacedInvite(c.invite_code)}</strong>
          </p>
          <p class="muted">{t('comp_invite_share')}</p>
        {/if}
        <div class="actions">
          {#if c.status === 'draft'}
            <button type="button" disabled={busy} onclick={() => edit(c)}>{t('comp_edit')}</button>
            <button
              type="button"
              data-guide="event-open"
              disabled={busy}
              onclick={() => status(c.id, 'open')}
            >
              {t('comp_open')}
            </button>
          {:else if c.status === 'open'}
            <button type="button" disabled={busy} onclick={() => status(c.id, 'draft')}>
              {t('comp_back_to_draft')}
            </button>
            <button type="button" disabled={busy} onclick={() => status(c.id, 'cancelled')}>
              {t('comp_cancel')}
            </button>
          {/if}
        </div>
      </section>
    {/each}

    {#if !showForm}
      <button
        type="button"
        onclick={() => ((form = emptyForm(places[0]?.value ?? '')), (showForm = true))}
      >
        {t('comp_new')}
      </button>
    {:else}
      <form onsubmit={save} aria-labelledby="comp-form-title" bind:this={formEl}>
        <h3 id="comp-form-title">{form.id ? t('comp_edit') : t('comp_new')}</h3>
        {#if eventHelp && helpFor(['make']).length}
          <div class="event-help">
            <GuideHelp
              tool="event"
              guides={helpFor(['make'])}
              words={eventHelp.howToWords}
              tour={false}
              counts={eventHelp.counts}
              scope={formEl}
              voice={eventHelp.voice}
            />
          </div>
        {/if}
        <label for="comp-organiser">{t('comp_organiser')}</label>
        <select id="comp-organiser" bind:value={form.organiser} disabled={form.id !== null}>
          {#each places as p (p.value)}<option value={p.value}>{p.name}</option>{/each}
        </select>
        <label for="comp-name">{t('comp_name')}</label>
        <input id="comp-name" bind:value={form.name} maxlength="80" required />
        <label for="comp-description">{t('comp_description')}</label>
        <textarea id="comp-description" bind:value={form.description} maxlength="600" rows="3"
        ></textarea>
        <label for="comp-format">{t('comp_format')}</label>
        <select
          id="comp-format"
          data-guide="event-format"
          bind:value={form.format}
          onchange={() => (template = '')}
        >
          {#each FORMATS as f (f)}<option value={f}>{formatName(f)}</option>{/each}
        </select>
        {#if templateChoices.length > 1}
          <label for="comp-template">{t('comp_template')}</label>
          <select id="comp-template" data-guide="event-template" bind:value={template}>
            {#each templateChoices as tc (choiceValue(tc))}
              <option value={tc.id === BUILT_IN[form.format] ? '' : choiceValue(tc)}>
                {tc.title}
              </option>
            {/each}
          </select>
          <p class="muted">{t('comp_template_hint')}</p>
        {/if}
        {#if needsWorld(form.format)}
          <label for="comp-world">
            {form.format === 'season_run' ? t('comp_season') : t('comp_world')}
          </label>
          <select id="comp-world" bind:value={form.world}>
            <option value="">{t('comp_choose')}</option>
            {#each worldChoices as w (w.id)}<option value={w.id}>{w.name}</option>{/each}
          </select>
        {/if}
        {#if isTryIt(form.format)}
          <label for="comp-challenge">{t('comp_round_challenge')}</label>
          <select
            id="comp-challenge"
            bind:value={form.challenge}
            onchange={() => (form.target = '')}
          >
            <option value="">{t('comp_choose')}</option>
            {#each challenges as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
          </select>
          {#if roundChoice}
            <label for="comp-target">{t('comp_round_target')}</label>
            <select id="comp-target" bind:value={form.target}>
              <option value="">{t('comp_choose')}</option>
              {#each roundChoice.targets as n (n)}
                <option value={String(n)}>{n}{roundChoice.percent ? '%' : ''}</option>
              {/each}
            </select>
            <p class="muted">{t('comp_round_hint')}</p>
          {/if}
        {/if}
        {#if hasAttempts(form.format)}
          <label for="comp-attempts">{t('comp_attempts')}</label>
          <input id="comp-attempts" type="number" min="1" max="20" bind:value={form.attempts} />
        {/if}
        <fieldset>
          <legend>{t('comp_brackets')}</legend>
          {#each BRACKETS as b (b)}
            <label class="check">
              <input type="checkbox" value={b} bind:group={form.brackets} />
              {t(BRACKET_KEY[b])}
            </label>
          {/each}
        </fieldset>
        <label for="comp-opens">{t('comp_opens')}</label>
        <input
          id="comp-opens"
          data-guide="event-dates"
          type="datetime-local"
          bind:value={form.opens}
          required
        />
        <label for="comp-closes">{t('comp_closes')}</label>
        <input id="comp-closes" type="datetime-local" bind:value={form.closes} required />
        <label for="comp-team-min">{t('comp_team_min')}</label>
        <input id="comp-team-min" type="number" min="1" max="4" bind:value={form.teamMin} />
        <label for="comp-team-max">{t('comp_team_max')}</label>
        <input id="comp-team-max" type="number" min="1" max="4" bind:value={form.teamMax} />
        <label for="comp-entry">{t('comp_entry')}</label>
        <select id="comp-entry" data-guide="event-entry" bind:value={form.entry}>
          {#each ENTRY as x (x)}<option value={x}>{t(`comp_entry_${x}`)}</option>{/each}
        </select>
        <label for="comp-visibility">{t('comp_visibility')}</label>
        <select id="comp-visibility" data-guide="event-visibility" bind:value={form.visibility}>
          {#each VISIBILITY as v (v)}<option value={v}>{t(`comp_vis_${v}`)}</option>{/each}
        </select>
        <p class="muted">{t('comp_vis_note')}</p>
        {#if problems.length > 0}
          <ul class="problems">
            {#each problems as p (p)}<li>{t(p)}</li>{/each}
          </ul>
        {/if}
        <div class="actions">
          <button type="submit" data-guide="event-save" disabled={busy || problems.length > 0}>
            {t('comp_save')}
          </button>
          <button type="button" onclick={() => (showForm = false)}>{t('comp_close')}</button>
        </div>
      </form>
    {/if}

    <h2>{t('comp_invite_title')}</h2>
    <p class="muted">{t('comp_invite_intro')}</p>
    <form onsubmit={lookUp}>
      <label for="comp-invite">{t('comp_invite_code')}</label>
      <input id="comp-invite" bind:value={invite} autocomplete="off" />
      <div class="actions">
        <button type="submit" disabled={busy}>{t('comp_invite_find')}</button>
      </div>
    </form>
    {#if found}
      <p>{found.name} · {found.organiser}</p>
      <label for="comp-invite-for">{t('comp_invite_for')}</label>
      <select id="comp-invite-for" bind:value={inviteFor}>
        <option value="">{t('comp_choose')}</option>
        {#each places as p (p.value)}<option value={p.value}>{p.name}</option>{/each}
      </select>
      <div class="actions">
        <button type="button" disabled={busy || !inviteFor} onclick={accept}>
          {t('comp_invite_accept')}
        </button>
      </div>
    {/if}

    {#each leads as l (l.id)}
      <h2>{t('comp_organisers_title')}: {l.name}</h2>
      <p class="muted">{t('comp_organisers_intro')}</p>
      <ul role="list">
        {#each (staff[l.id] ?? []).filter((s) => s.role !== 'admin') as s (s.user_id)}
          <li>
            <label class="check">
              <input
                type="checkbox"
                checked={(organisers[l.id] ?? []).includes(s.user_id)}
                disabled={busy}
                onchange={(e) =>
                  setOrganiser(l.id, s.user_id, (e.currentTarget as HTMLInputElement).checked)}
              />
              {s.display_name}
            </label>
          </li>
        {/each}
      </ul>
    {/each}
  {/if}
</div>

<style>
  .event-help {
    display: flex;
    justify-content: flex-end;
  }
  .comps form {
    display: grid;
    /* One column that never grows past the screen, whatever a choice's name (360 px). */
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    max-width: 28rem;
    margin-block: var(--space-4);
  }
  .comps form > :global(*) {
    min-width: 0;
    max-width: 100%;
  }
  .comps input,
  .comps select,
  .comps textarea {
    font: inherit;
    padding: 0.6rem;
    min-height: 44px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  .comps button {
    min-height: 44px;
  }
  .cards {
    list-style: none;
    padding: 0;
  }
  .notice {
    padding: var(--space-2) var(--space-4);
    border-left: 4px solid var(--color-accent);
    background: var(--color-surface);
  }
  .card {
    margin-block: var(--space-2);
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  .card h3 {
    margin-block: var(--space-2);
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  .code {
    font-family: monospace;
    font-size: 1.2em;
    letter-spacing: 0.1em;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .problems {
    color: var(--color-error);
  }
</style>
