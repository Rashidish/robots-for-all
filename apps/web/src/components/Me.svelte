<script lang="ts" module>
  /** The learner's home (brand §5b), built with the page. */
  export interface LearnerHome {
    tiles: { href: string; label: string; svg: string }[];
    seasons: { id: string; from: string; to: string; name: string; about: string; art: string }[];
    lessonsHref: string;
  }
</script>

<script lang="ts">
  import { forgetRegisteredIfNobody } from '../access/registered-clear';
  // The learner's own page (M5 steps 5a and 5b): who is signed in on this phone, recording an
  // answer sheet from its sheet code (answer-sheets Part B), and their records. Recording works
  // offline: records wait in this learner's outbox (ADR-0014) and are sent with their own session
  // when there is a connection. No free text is ever recorded (FR-B4). After 10 idle minutes the
  // phone forgets who is using it.
  import { onMount } from 'svelte';
  import BadgeWall from './BadgeWall.svelte';
  import MyLately from './MyLately.svelte';
  import MyCertificates from './MyCertificates.svelte';
  import { readTasks } from '../submit/tasks';
  import NextSlotCard from './NextSlotCard.svelte';
  import EventNotices from './EventNotices.svelte';
  import { noteEventsOn } from '../competitions/events-on';
  import type { MyEventSummary } from '../competitions/my-event';
  import { saveTasks } from '../submit/tasks';
  import { AVATARS } from '../account/enrol';
  import type { SheetSummary } from '../lessons/answers';
  import { browserOutbox, recordId, type SheetRecord, sendOutbox } from '../learner/outbox';
  import { sendStars } from '../tryit/sync';
  import { sendTries } from '../nuggets/sync';
  import { browserLines } from '../junior/voices';
  import { checkColumns, readScores } from '../lessons/checks';
  import {
    browserStore,
    clearCurrentLearner,
    currentLearner,
    type LearnerSession,
    liveSessions,
    setCurrentLearner
  } from '../learner/sessions';
  import { checklist, type CheckItem, type Evidence } from '../account/allocation';
  import { browserStorage, readLastLesson } from '../lessons/last-lesson';
  import { pickSeason } from '../lessons/season-now';
  import { browserCopies, prune } from '../foundation/offline-lessons';
  import { groupPaths, type GroupPath, type IndexPath } from '../paths/group';
  import { readCopy, saveCopy, shownAwards, type WallCopy } from '../learner/badge-wall';
  import { sheetBoxes } from '../lessons/answers';
  import type { BadgeRecord } from '../../../../packages/badges/src/badge';
  import {
    learnerProgramme,
    type IndexLesson,
    type LearnerProgramme,
    type LearnerRow
  } from '../foundation/programmes';

  interface Props {
    labels: Record<string, string>;
    /** The school assessment plan link (ASM-4a), with the formal_assessment switch. */
    formal?: boolean;
    home?: LearnerHome | null;
  }
  let { labels, formal = false, home = null }: Props = $props();
  /** How many remote build challenges the learner's team can hand in to (SUB-4d2). */
  let remoteBuilds = $state(0);
  // EV-k3e: hackathons the learner can take part in (pick a strength, see their team).
  let hackathons = $state<readonly string[]>([]);
  // EV-SF-c2: events where the learner's team has a project with documents to hand in.
  let documentEvents = $state<string[]>([]);
  // The learner's robot name (access AP-12, AP-c1): with their pictures, sign-in on any phone.
  let robotName = $state<string | null>(null);
  // EV-ME-a: the learner's events on now, each with the team's next slot (My event, EV-80).
  let myEvents = $state<readonly MyEventSummary[]>([]);
  // The Continue card: the lesson last opened on this phone, if any.
  const last = readLastLesson(browserStorage());
  const today = new Date();
  const season = $derived(home ? pickSeason(home.seasons, today) : null);
  const t = (key: string) => labels[key] ?? key;
  const emoji = (id: string) => AVATARS.find((a) => a.id === id)?.emoji ?? '🤖';
  const store = browserStore();
  const outbox = browserOutbox();
  const browserLocal = () => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };
  let me = $state<LearnerSession | null>(null);
  let ready = $state(false);

  // Sheets by code, from /sheets.json (kept offline by the service worker).
  let sheets: Record<string, SheetSummary> = {};
  let code = $state('');
  let sheet = $state<SheetSummary | null>(null);
  let ticks = $state<boolean[]>([]);
  let ican = $state<('yes' | 'no' | '')[]>([]);
  let built = $state(false);
  let team = $state(false);
  let message = $state('');

  interface Row {
    id: string;
    title: string;
    recorded_at: string;
    state: 'waiting' | 'sent' | 'checked';
  }
  let waiting = $state<SheetRecord[]>([]);
  let sent = $state<
    { id: string; sheet_code: string; recorded_at: string; checked_at: string | null }[]
  >([]);
  const titleOf = (c: string) => sheets[c]?.title ?? c;
  const rows = $derived<Row[]>([
    ...waiting.map((r) => ({
      id: r.id,
      title: titleOf(r.sheet_code),
      recorded_at: r.recorded_at,
      state: 'waiting' as const
    })),
    ...sent
      .filter((r) => !waiting.some((w) => w.id === r.id))
      .map((r) => ({
        id: r.id,
        title: titleOf(r.sheet_code),
        recorded_at: r.recorded_at,
        state: r.checked_at ? ('checked' as const) : ('sent' as const)
      }))
  ]);

  const leave = () => {
    clearCurrentLearner(sessionStorage);
    location.href = '/class/';
  };

  // Badges (M5 step 7b): earned automatically from sent sheets; shown with the nickname only.
  let badges = $state<{ badge_id: string; awarded_at: string }[]>([]);
  // PE-18a: the badges their grown-ups earned for helping them (never who, never a name).
  let grownUp = $state<{ badge_id: string; awarded_at: string }[]>([]);
  // The foundation programme the learner's class follows (foundations FO-b2), if any.
  let programme = $state<LearnerProgramme | null>(null);
  // The learning paths the learner's groups follow (learn your way LW-16): the next lesson first.
  let paths = $state<GroupPath[]>([]);
  const badgeName = (id: string) => t(`badge_${id.replace(/-/g, '_')}_name`);

  // Formal tasks (ASM-4b2): open tasks allocated to this learner, with the brief and the evidence
  // checklist (FR-T4, FR-T7); never the memo. Only with the formal_assessment switch.
  interface FormalTask {
    allocation_id: string;
    school: string;
    title: string;
    topic: string;
    marks: number | null;
    duration_minutes: number;
    brief: string;
    evidence: Evidence;
    due_at: string;
    mode: 'individual' | 'pairs' | 'groups';
    partners: string[];
    handed_in_version: number | null;
    handed_in_at: string | null;
    late: boolean | null;
    locked: boolean | null;
    reopened: boolean | null;
    lesson_id: string | null;
  }
  /** Where the learner's hand-in stands (SUB-3b1). */
  const handInLine = (f: FormalTask) =>
    f.handed_in_version === null
      ? t('learner_task_not_handed_in')
      : [
          f.late ? t('learner_task_handed_in_late') : t('learner_task_handed_in'),
          f.handed_in_at ? new Date(f.handed_in_at).toLocaleDateString() : '',
          f.locked ? t('learner_task_checked') : ''
        ]
          .filter(Boolean)
          .join(' · ');
  let formalTasks = $state<FormalTask[]>([]);
  // The badge wall's copy on this phone (BW-10): What I did lately and My certificates read it.
  let wallCopy = $state<WallCopy | null>(null);
  const shown = $derived(shownAwards(badges, wallCopy ?? { awards: [] }));
  /** School tasks handed in, for What I did lately: fetched, else the copy on this phone. */
  const handIns = $derived.by(() => {
    if (!me) return [];
    const list: { allocation_id: string; title: string; handed_in_at?: string | null }[] =
      formalTasks.length > 0 ? formalTasks : readTasks(browserLocal() ?? undefined, me.learnerId);
    return list.flatMap((f) =>
      f.handed_in_at ? [{ id: f.allocation_id, title: f.title, at: f.handed_in_at }] : []
    );
  });
  const checkLine = (c: CheckItem) =>
    `${t(`learner_task_need_${c.key}`)}${c.key === 'photos' ? ` (${c.min}–${c.max})` : ''} · ${
      c.required ? t('learner_task_required') : t('learner_task_optional')
    }`;

  const pathsKey = (learner: string) => `rfa-group-paths-${learner}`;
  const RECORDS =
    '/db/rest/v1/sheet_records?select=lesson_id,sheet_code,steps_done,i_can,built_working,recorded_at&revoked_at=is.null';

  /**
   * The group's paths (LW-16): which paths, from the database when online (kept on the phone for
   * offline), the path list from /paths.json, progress from the badge wall's records.
   */
  async function loadPaths(learner: string, token: string, online: boolean) {
    const local = browserLocal();
    let ids: string[];
    try {
      ids = JSON.parse(local?.getItem(pathsKey(learner)) ?? '[]') as string[];
    } catch {
      ids = [];
    }
    const copy = readCopy(local, learner);
    let records: readonly BadgeRecord[] = copy.records;
    if (online) {
      try {
        const auth = { authorization: `Bearer ${token}`, accept: 'application/json' };
        const res = await fetch('/db/rest/v1/rpc/my_group_paths', {
          method: 'POST',
          headers: { ...auth, 'content-type': 'application/json' },
          body: '{}'
        });
        if (res.ok) {
          ids = ((await res.json()) as { path_id: string }[]).map((r) => r.path_id);
          local?.setItem(pathsKey(learner), JSON.stringify(ids));
        }
        if (ids.length > 0) {
          const fresh = await fetch(RECORDS, { headers: auth });
          if (fresh.ok) {
            records = (await fresh.json()) as BadgeRecord[];
            saveCopy(local, learner, { ...copy, records });
          }
        }
      } catch {
        // Offline: what the phone kept.
      }
    }
    if (ids.length === 0) {
      paths = [];
      return;
    }
    try {
      const res = await fetch('/paths.json');
      const index = res.ok ? ((await res.json()) as { paths: IndexPath[] }).paths : [];
      const boxes = Object.fromEntries(Object.entries(sheets).map(([c, x]) => [c, sheetBoxes(x)]));
      paths = groupPaths(ids, index, records, boxes);
    } catch {
      paths = [];
    }
  }

  async function refresh() {
    if (!me) return;
    void loadPaths(me.learnerId, me.token, navigator.onLine);
    waiting = await outbox.pending(me.learnerId);
    if (!navigator.onLine) return;
    const r = await sendOutbox(outbox, me.learnerId, me.token, fetch);
    if (r.signedOut) message = t('record_sign_in_again');
    // Try it stars solved while offline (TI-14) go with the same session.
    const stars = await sendStars(browserLocal(), me.learnerId, me.token, fetch);
    // Nugget tries counted while offline (nuggets NG-d1) go with it too.
    await sendTries(browserLocal(), me.learnerId, me.token, fetch);
    if (r.sent > 0 || stars.sent > 0) {
      try {
        const res = await fetch('/cert/badges', {
          method: 'POST',
          headers: { authorization: `Bearer ${me.token}`, 'content-type': 'application/json' },
          body: '{}'
        });
        const { awarded } = res.ok
          ? ((await res.json()) as { awarded: string[] })
          : { awarded: [] };
        if (awarded.length) message = `${t('badge_earned')} ${awarded.map(badgeName).join(', ')}`;
      } catch {
        // The nightly check awards it instead.
      }
    }
    try {
      const res = await fetch(
        '/db/rest/v1/badge_awards?select=badge_id,awarded_at&revoked_at=is.null&order=awarded_at',
        { headers: { authorization: `Bearer ${me.token}`, accept: 'application/json' } }
      );
      if (res.ok) badges = await res.json();
    } catch {
      // Offline: badges show next time.
    }
    try {
      const res = await fetch('/db/rest/v1/rpc/grown_up_badges', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${me.token}`,
          'content-type': 'application/json',
          accept: 'application/json'
        },
        body: '{}'
      });
      if (res.ok) {
        const list: unknown = await res.json();
        grownUp = Array.isArray(list) ? list : [];
      }
    } catch {
      // Offline: shown next time.
    }
    try {
      const res = await fetch('/db/rest/v1/rpc/my_foundation_programme', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${me.token}`,
          'content-type': 'application/json',
          accept: 'application/json'
        },
        body: '{}'
      });
      const rows: unknown = res.ok ? await res.json() : [];
      if (Array.isArray(rows) && rows.length > 0) {
        const index = await fetch('/programme-lessons.json');
        const lessons = index.ok
          ? ((await index.json()) as { lessons: IndexLesson[] }).lessons
          : [];
        programme = learnerProgramme(rows as LearnerRow[], lessons);
      } else programme = null;
      // Copies of foundation lessons this learner may no longer open leave the phone (FO-13).
      if (res.ok) void prune(me.learnerId, me.token, browserCopies(), fetch).catch(() => 0);
    } catch {
      // Offline: the programme shows next time.
    }
    try {
      const res = await fetch('/db/rest/v1/rpc/my_robot_name', {
        method: 'POST',
        headers: { authorization: `Bearer ${me.token}`, 'content-type': 'application/json' },
        body: '{}'
      });
      const name: unknown = res.ok ? await res.json() : null;
      robotName = typeof name === 'string' ? name : null;
    } catch {
      // Offline: shown next time.
    }
    // Remote build challenges the learner's team can hand in to (SUB-4d2); none when off.
    try {
      const res = await fetch('/db/rest/v1/rpc/my_remote_builds', {
        method: 'POST',
        headers: { authorization: `Bearer ${me.token}`, 'content-type': 'application/json' },
        body: '{}'
      });
      const list: unknown = res.ok ? await res.json() : [];
      remoteBuilds = Array.isArray(list) ? list.length : 0;
    } catch {
      // Offline: the link shows next time.
    }
    try {
      const res = await fetch('/db/rest/v1/rpc/events_with_hackathon', {
        method: 'POST',
        headers: { authorization: `Bearer ${me.token}`, 'content-type': 'application/json' },
        body: '{}'
      });
      const list: unknown = res.ok ? await res.json() : [];
      hackathons = Array.isArray(list) ? (list as string[]) : [];
    } catch {
      // Offline: the link shows next time.
    }
    try {
      const res = await fetch('/db/rest/v1/rpc/events_with_my_documents', {
        method: 'POST',
        headers: { authorization: `Bearer ${me.token}`, 'content-type': 'application/json' },
        body: '{}'
      });
      const list: unknown = res.ok ? await res.json() : [];
      documentEvents = Array.isArray(list) ? (list as string[]) : [];
    } catch {
      // Offline: the link shows next time.
    }
    try {
      const res = await fetch('/db/rest/v1/rpc/my_events', {
        method: 'POST',
        headers: { authorization: `Bearer ${me.token}`, 'content-type': 'application/json' },
        body: '{}'
      });
      const list: unknown = res.ok ? await res.json() : [];
      myEvents = Array.isArray(list) ? (list as MyEventSummary[]) : [];
      // EV-ME-b: other pages ask for reminders only while this learner has an event on.
      if (res.ok) noteEventsOn(browserLocal(), me.learnerId, myEvents.length > 0);
    } catch {
      // Offline: My event itself keeps the last copy; the card shows next time.
    }
    if (formal) {
      try {
        const res = await fetch('/db/rest/v1/rpc/my_formal_tasks', {
          method: 'POST',
          headers: {
            authorization: `Bearer ${me.token}`,
            'content-type': 'application/json',
            accept: 'application/json'
          },
          body: '{}'
        });
        if (res.ok) {
          const list: unknown = await res.json();
          formalTasks = Array.isArray(list) ? (list as FormalTask[]) : [];
          // A short copy for the hand-in screen, so it opens offline (SUB-3b2).
          try {
            saveTasks(window.localStorage, me.learnerId, formalTasks);
          } catch {
            // Storage blocked: the hand-in screen needs a connection.
          }
        }
      } catch {
        // Offline: shown next time.
      }
    }
    waiting = await outbox.pending(me.learnerId);
    try {
      const res = await fetch(
        '/db/rest/v1/sheet_records?select=id,sheet_code,recorded_at,checked_at&order=recorded_at.desc',
        { headers: { authorization: `Bearer ${me.token}`, accept: 'application/json' } }
      );
      if (res.ok) sent = await res.json();
    } catch {
      // Offline: the list shows what is on this phone.
    }
  }

  onMount(() => {
    void (async () => {
      const id = currentLearner(sessionStorage, Date.now());
      me = (await liveSessions(store, Date.now() / 1000)).find((s) => s.learnerId === id) ?? null;
      if (me) void import('../news/dot').then(({ checkNews }) => checkNews());
      try {
        const res = await fetch('/sheets.json');
        if (res.ok) sheets = ((await res.json()) as { sheets: typeof sheets }).sheets;
      } catch {
        sheets = {};
      }
      ready = true;
      await refresh();
    })();
    // Any tap or key keeps the phone with this learner; 10 quiet minutes and it forgets.
    const touch = () => me && setCurrentLearner(sessionStorage, me.learnerId, Date.now());
    const check = setInterval(() => {
      if (me && currentLearner(sessionStorage, Date.now()) === null) leave();
    }, 30_000);
    const resend = setInterval(() => void refresh(), 5 * 60_000);
    const online = () => void refresh();
    addEventListener('pointerdown', touch);
    addEventListener('keydown', touch);
    addEventListener('online', online);
    return () => {
      clearInterval(check);
      clearInterval(resend);
      removeEventListener('pointerdown', touch);
      removeEventListener('keydown', touch);
      removeEventListener('online', online);
    };
  });

  const removeMe = async () => {
    if (!me) return;
    if ((await outbox.pending(me.learnerId)).length > 0 && !confirm(t('record_unsent_warning'))) {
      return;
    }
    await store.remove(me.learnerId);
    // ADR-0032: the last learner gone, the server stops letting this phone past the tries.
    void forgetRegisteredIfNobody();
    // Junior stories: this learner's recorded lines leave the phone with them (spec §5).
    await browserLines()
      .removeOwner(me.learnerId)
      .catch(() => undefined);
    leave();
  };

  const find = (e: SubmitEvent) => {
    e.preventDefault();
    const found = sheets[code.trim().toLowerCase()];
    message = '';
    if (!found) {
      sheet = null;
      message = t('record_code_unknown');
      return;
    }
    sheet = found;
    ticks = Array.from(
      { length: found.sections.reduce((n, s) => n + 1 + s.steps, 0) },
      () => false
    );
    ican = found.ican.map(() => '');
    built = false;
    team = false;
  };

  // The tick boxes, numbered across the sheet: each section's own box, then its steps.
  const firstBox = (i: number) =>
    (sheet?.sections ?? []).slice(0, i).reduce((n, s) => n + 1 + s.steps, 0);

  const checkStore = () => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };

  const save = async (e: SubmitEvent) => {
    e.preventDefault();
    if (!me || !sheet) return;
    if (ican.some((v) => v === '')) {
      message = t('record_answer_all');
      return;
    }
    const base = {
      learner_id: me.learnerId,
      lesson_id: sheet.lesson,
      sheet_code: code.trim().toLowerCase(),
      steps_done: ticks.filter(Boolean).length,
      i_can: ican.map((v) => v === 'yes'),
      built_working: built,
      team_sheet: team,
      recorded_at: new Date().toISOString(),
      ...checkColumns(readScores(checkStore(), me.learnerId, sheet.lesson))
    };
    await outbox.add({ ...base, id: await recordId(base) });
    sheet = null;
    code = '';
    await refresh();
    message = waiting.length ? t('record_saved_here') : t('record_sent');
  };
</script>

<div class="me" aria-live="polite">
  {#if !ready}
    <p>{t('learner_loading')}</p>
  {:else if !me}
    <p>{t('learner_who_first')}</p>
    <p><a class="button" href="/class/">{t('learner_sign_in')}</a></p>
  {:else}
    <section class="banner hello">
      <h2><span aria-hidden="true">{emoji(me.avatar)}</span> {t('learner_hello')} {me.nickname}</h2>
      <p>{t('learner_home_subtitle')}</p>
    </section>
    {#if robotName}
      <p class="muted robot-name">
        {t('learner_robot_yours').replace('{name}', robotName)}
      </p>
    {/if}
    {#each paths as path (path.id)}
      <section class="card group-path" aria-labelledby={`group-path-${path.id}`}>
        <span class="muted">{t('learner_group_path')}</span>
        <h2 id={`group-path-${path.id}`}>{path.name}</h2>
        <progress max={path.total} value={path.done}></progress>
        <p class="muted">
          {t('learner_group_path_progress')
            .replace('{done}', String(path.done))
            .replace('{all}', String(path.total))}
        </p>
        {#if path.next}
          <a class="button" href={`/lessons/${path.next.id}/`}>
            {t('learner_group_path_next')}: {path.next.title}
          </a>
        {:else}
          <p>{t('learner_group_path_finished')}</p>
        {/if}
        <p><a href={`/paths/${path.id}/`}>{t('learner_group_path_see')}</a></p>
      </section>
    {/each}
    {#if last}
      <a
        class="card continue"
        href={`/lessons/${last.id}/${last.step ? 'slides/' : ''}`}
        aria-label={`${t('learner_continue')}: ${last.title}`}
      >
        <span class="muted">{t('learner_continue')}</span>
        <strong>{last.title}</strong>
        {#if last.step && last.steps}
          <span class="step">
            {t('learner_continue_step')
              .replace('{step}', String(last.step))
              .replace('{steps}', String(last.steps))}
          </span>
          <span class="track" aria-hidden="true">
            <span style={`width:${Math.round((100 * last.step) / last.steps)}%`}></span>
          </span>
        {/if}
      </a>
    {:else if home}
      <a class="card continue" href={home.lessonsHref}>
        <strong>{t('learner_first_lesson')}</strong>
      </a>
    {/if}
    {#if programme}
      <section class="card programme" aria-labelledby="programme-title">
        <h2 id="programme-title">{programme.programme}</h2>
        <p class="by">
          {#if programme.logo}<img
              src={programme.logo}
              alt={t('learner_programme_logo').replace('{foundation}', programme.foundation)}
              height="40"
            />{/if}
          <span>{t('learner_programme_by').replace('{foundation}', programme.foundation)}</span>
        </p>
        <p class="muted">
          {t('learner_programme_progress')
            .replace('{done}', String(programme.done))
            .replace('{all}', String(programme.total))}
        </p>
        {#if programme.next}
          <a class="button" href={programme.next.href}>
            {t('learner_programme_next')}: {programme.next.title}
          </a>
        {:else}
          <p>{t('learner_programme_finished')}</p>
        {/if}
      </section>
    {/if}
    {#if home}
      <nav aria-label={t('learner_tiles_label')}>
        <ul class="tiles">
          {#each home.tiles as tile, i (i)}
            <li>
              <a class="tile" href={tile.href}>
                <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icons, built with the site -->
                {@html tile.svg}
                <span>{tile.label}</span>
              </a>
            </li>
          {/each}
        </ul>
      </nav>
      {#if season}
        <section aria-labelledby="season-title">
          <h2 id="season-title" class="season-heading">{t('learner_this_season')}</h2>
          <div class="card season">
            {#if season.season.art}<img
                src={season.season.art}
                alt=""
                width="56"
                height="56"
              />{/if}
            <div>
              <p class="season-name">
                <strong>{season.season.name}</strong>
                {#if season.isNew}<span class="chip">{t('learner_new')}</span>{/if}
              </p>
              <p class="muted">
                {season.state === 'upcoming'
                  ? t('learner_season_starts').replace(
                      '{date}',
                      new Date(season.season.from).toLocaleDateString()
                    )
                  : season.season.about}
              </p>
            </div>
          </div>
        </section>
      {/if}
    {/if}
    <div id="profile">
      <section aria-labelledby="record-title">
        <h3 id="record-title">{t('record_title')}</h3>
        {#if !sheet}
          <form onsubmit={find}>
            <label for="sheet-code">{t('record_code')}</label>
            <input
              id="sheet-code"
              autocomplete="off"
              spellcheck="false"
              autocapitalize="none"
              required
              bind:value={code}
            />
            <button class="button" type="submit">{t('record_find')}</button>
          </form>
        {:else}
          <form onsubmit={save}>
            <p><strong>{sheet.title}</strong></p>
            <p class="muted">{t('record_tick_what_sheet_shows')}</p>
            {#each sheet.sections as s, i (i)}
              <fieldset>
                <legend>
                  <label class="check">
                    <input type="checkbox" bind:checked={ticks[firstBox(i)]} />
                    {s.label}
                  </label>
                </legend>
                {#if s.steps > 0}
                  <div class="steps">
                    <span>{t('record_steps_done')}</span>
                    {#each Array.from({ length: s.steps }, (_, k) => k) as k (k)}
                      <label class="step">
                        <input type="checkbox" bind:checked={ticks[firstBox(i) + 1 + k]} />
                        {k + 1}
                      </label>
                    {/each}
                  </div>
                {/if}
              </fieldset>
            {/each}
            <fieldset>
              <legend>{t('record_ican')}</legend>
              {#each sheet.ican as item, i (i)}
                <div class="ican" role="radiogroup" aria-label={item}>
                  <span>{item}</span>
                  <label class="check">
                    <input type="radio" name={`ican-${i}`} value="yes" bind:group={ican[i]} />
                    {t('record_yes')}
                  </label>
                  <label class="check">
                    <input type="radio" name={`ican-${i}`} value="no" bind:group={ican[i]} />
                    {t('record_not_yet')}
                  </label>
                </div>
              {/each}
            </fieldset>
            <label class="check">
              <input type="checkbox" bind:checked={built} />
              {t('record_built')}
            </label>
            <label class="check">
              <input type="checkbox" bind:checked={team} />
              {t('record_team')}
            </label>
            <p class="actions">
              <button class="button" type="submit">{t('record_save')}</button>
              <button class="plain" type="button" onclick={() => (sheet = null)}>
                {t('record_cancel')}
              </button>
            </p>
          </form>
        {/if}
      </section>

      <BadgeWall
        {labels}
        learnerId={me.learnerId}
        nickname={me.nickname}
        token={me.token}
        awards={badges}
        oncopy={(c) => (wallCopy = c)}
      />

      <MyLately
        {labels}
        learnerId={me.learnerId}
        awards={shown}
        kept={wallCopy?.records ?? []}
        {waiting}
        {sheets}
        {handIns}
      />

      <MyCertificates {labels} awards={shown} />

      {#if grownUp.length > 0}
        <section aria-labelledby="grown-up-title">
          <h3 id="grown-up-title">{t('learner_grown_up_badges')}</h3>
          <ul class="badges">
            {#each grownUp as b (b.badge_id)}
              <li>
                <img src={`/badges/${b.badge_id}.svg`} alt="" width="64" height="77" />
                <span>{badgeName(b.badge_id)}</span>
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if rows.length > 0}
        <section aria-labelledby="mine-title">
          <h3 id="mine-title">{t('record_mine')}</h3>
          <ul class="records">
            {#each rows as r (r.id)}
              <li>
                <span>{r.title}</span>
                <span class="muted">{new Date(r.recorded_at).toLocaleDateString()}</span>
                <span>
                  {r.state === 'waiting'
                    ? t('record_state_waiting')
                    : r.state === 'checked'
                      ? t('record_state_checked')
                      : t('record_state_sent')}
                </span>
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if formalTasks.length > 0}
        <section aria-labelledby="formal-tasks-title">
          <h3 id="formal-tasks-title">{t('learner_tasks_title')}</h3>
          {#each formalTasks as f (f.allocation_id)}
            <article class="formal-task">
              <h4>{f.title}</h4>
              <p class="muted">
                {f.school} · {f.topic} · {t('learner_task_due')}
                {new Date(f.due_at).toLocaleDateString()}
              </p>
              <p>
                {f.marks !== null
                  ? `${f.marks} ${t('learner_task_marks')} · `
                  : ''}{f.duration_minutes}
                {t('learner_task_minutes')}
              </p>
              <p class="status">{handInLine(f)}</p>
              {#if f.reopened}<p>{t('learner_task_second_chance')}</p>{/if}
              {#if f.partners.length > 0}
                <p>{t('learner_task_with')} {f.partners.join(', ')}</p>
              {/if}
              <p class="brief">{f.brief}</p>
              {#if checklist(f.evidence).length > 0}
                <h5>{t('learner_task_hand_in')}</h5>
                <ul>
                  {#each checklist(f.evidence) as c (c.key)}<li>{checkLine(c)}</li>{/each}
                </ul>
                <p>
                  <a class="button" href={`/school-task/#a=${f.allocation_id}`}>
                    {t('learner_task_hand_in_link')}
                  </a>
                </p>
              {:else}
                <p>{t('learner_task_paper')}</p>
              {/if}
            </article>
          {/each}
        </section>
      {/if}
      {#if remoteBuilds > 0}
        <p><a class="button" href="/remote-build/">{t('learner_remote_build')}</a></p>
      {/if}
      {#each myEvents as e (e.id)}
        <NextSlotCard
          {labels}
          name={e.name}
          venue={e.venue}
          team={e.team}
          next={e.next}
          onDeck={e.on_deck}
          href={`/competitions/my-event/?c=${e.id}`}
          linkLabel={t('learner_my_event_open')}
        />
      {/each}
      <EventNotices {labels} token={me.token} />
      {#each documentEvents as d (d)}
        <p>
          <a href={`/competitions/documents/?c=${d}`}>{t('learner_project_documents')}</a>
        </p>
      {/each}
      {#each hackathons as h (h)}
        <p><a href={`/competitions/hackathon/?c=${h}`}>{t('learner_hackathon')}</a></p>
      {/each}
      {#if formal}<p><a href="/plan/">{t('learner_plan_link')}</a></p>{/if}
      <p class="muted">{t('learner_idle_note')}</p>
      <p class="actions">
        <button type="button" class="button" onclick={leave}>{t('learner_done')}</button>
        <button type="button" class="plain" onclick={removeMe}>{t('learner_remove')}</button>
      </p>
    </div>
  {/if}
  {#if message}<p class="message" role="status">{message}</p>{/if}
</div>

<style>
  .programme {
    display: grid;
    gap: var(--space-2);
    margin-block: var(--space-4);
  }
  .programme .by {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .programme img {
    max-width: 100%;
    width: auto;
    height: 40px;
  }
  .programme .button {
    justify-self: start;
    overflow-wrap: anywhere;
  }
  .hello {
    padding-bottom: 2.5rem;
  }
  .hello h2 {
    font-size: 1.75rem;
  }
  .continue {
    position: relative;
    display: grid;
    gap: var(--space-1);
    margin: -2rem var(--space-3) var(--space-4);
    color: var(--color-text);
    text-decoration: none;
  }
  .continue strong {
    font-size: var(--text-lg);
  }
  .step {
    color: var(--color-link);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .track {
    display: block;
    height: 0.5rem;
    border-radius: 999px;
    background: var(--color-track);
    overflow: hidden;
  }
  .track span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--color-accent);
  }
  .group-path h2 {
    margin: var(--space-1) 0 var(--space-2);
    font-size: var(--text-lg);
    color: var(--color-text);
  }
  .group-path progress {
    width: 100%;
    accent-color: var(--color-accent);
  }
  .group-path .button {
    display: block;
    text-align: center;
  }
  .season-heading {
    margin: var(--space-6) 0 var(--space-2);
    font-size: var(--text-lg);
    color: var(--color-text);
  }
  .season {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
  }
  .season img {
    flex: none;
  }
  .season p {
    margin: 0 0 var(--space-1);
  }
  .season-name {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  #profile {
    scroll-margin-top: var(--space-4);
  }

  .formal-task {
    border-block-start: 1px solid var(--color-border);
    padding-block: var(--space-2);
  }
  .formal-task .brief {
    white-space: pre-line;
  }
  .me h2 span {
    font-size: 2rem;
  }
  .me form {
    display: grid;
    gap: var(--space-2);
    max-width: 30rem;
  }
  .me input:not([type='checkbox'], [type='radio']) {
    font: inherit;
    padding: 0.6rem;
    min-height: 44px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  .button {
    border: 0;
    font: inherit;
    font-weight: 600;
    min-height: 48px;
    cursor: pointer;
  }
  .check {
    display: inline-flex;
    gap: 0.4rem;
    align-items: center;
    min-height: 44px;
  }
  .steps {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
    align-items: center;
  }
  .step {
    display: inline-flex;
    gap: 0.25rem;
    align-items: center;
    min-height: 44px;
    min-width: 44px;
  }
  .ican {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 1rem;
    align-items: center;
    padding-block: 0.25rem;
    border-bottom: 1px solid var(--color-border);
  }
  .ican span {
    flex-basis: 100%;
  }
  .badges {
    list-style: none;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
  }
  .badges li {
    display: grid;
    justify-items: center;
    max-width: 6rem;
    text-align: center;
    font-weight: 600;
  }
  .records {
    padding-left: 1.2rem;
  }
  .records li {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    align-items: center;
  }
</style>
