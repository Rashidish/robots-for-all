<script lang="ts">
  // My projects (project library spec §3, PL-1, PL-2, PL-9, PL-21; PL-a3): the maker's shares
  // with what happened and why (reasons in words a child understands, each with a picture hint),
  // and the share form. A learner shares from one of their hand-ins, with its checked photos and
  // the program that ran; an adult shares directly, credited by the name they give. The database
  // and the AI judge check everything again; nothing here is published without the judge.
  import RegisterWays from './RegisterWays.svelte';
  import { onMount } from 'svelte';
  import ModuleNotice from './ModuleNotice.svelte';
  import { whoEnters, type Entrant } from '../competitions/entrant';
  import {
    actions,
    type Draft,
    draftFrom,
    emptyDraft,
    type HandInChoice,
    type Hint,
    LIMITS,
    MAX_NOTES,
    MAX_PHOTOS,
    MAX_STEPS,
    type Mine,
    newProjectId,
    payload,
    problems,
    reasonHint,
    reasonKey
  } from '../projects/share';
  import { levelKey, type MakerCard, monthName, remixFrom, titleKey } from '../projects/library';

  interface LessonInfo {
    title: string;
    phase: number;
    grades: number[];
    machines: string[];
    electronics: string[];
  }
  interface Props {
    labels: Record<string, string>;
    lang: string;
    lessons: Record<string, LessonInfo>;
    parts: { id: string; name: string }[];
    hints: Record<Hint, string>;
    /** MOD-g4h: Make my own version (site switch project_remix); off, ?remix= is not followed. */
    remixing?: boolean;
    /** MOD-g4t: sharing to the library (site switch project_sharing); the server checks too. */
    sharing?: boolean;
    /** MOD-g4ap: the AI judge publishing by itself (site switch project_ai_publish). */
    judging?: boolean;
  }
  let {
    labels,
    lang,
    lessons,
    parts,
    hints,
    remixing = true,
    sharing = true,
    judging = true
  }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t(key));
  const prefix = lang === 'en' ? '' : `/${lang}`;
  const GRADES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const DIFFICULTY = ['easy', 'medium', 'hard'];
  const PHASES = ['junior', 'build', 'control', 'integrate'];

  let who = $state<Entrant | null>(null);
  let signedOut = $state(false);
  let learner = $derived(who?.owner.startsWith('learner:') ?? false);
  let canShare = $state(false);
  let paused = $state<string | null>(null);
  let mine = $state<Mine[] | null>(null);
  let handIns = $state<HandInChoice[]>([]);
  let offline = $state(false);
  /** The maker's level, points and title (PL-13 to PL-15, migration 0153). */
  let card = $state<MakerCard | null>(null);
  /** Featured Maker badges (PL-8, migration 0152): one per featured project. */
  let badges = $state<
    { badge: string; project_id: string | null; title: string | null; month: string | null }[]
  >([]);
  /** Badges newly reached, until the maker closes them (PL-e3a, migration 0155). */
  let news = $state<{ badge: string; reached_at: string }[]>([]);
  /** A maker badge's name: its level or title word, or Featured Maker. */
  const badgeName = (id: string) =>
    id.startsWith('level-')
      ? t(`project_level_${id.slice(6)}`)
      : id.startsWith('title-')
        ? t(`project_title_${id.slice(6)}`)
        : t('project_badge_featured_name');
  async function closeNews() {
    try {
      await call('my_maker_news_seen');
      news = [];
    } catch {
      // Shown again next time.
    }
  }

  /** The form: null while the list shows. */
  let editing = $state<{ id: string; submission: string | null } | null>(null);
  let draft = $state<Draft>(emptyDraft());
  let topics = $state<{ machines: string[]; electronics: string[] }>({
    machines: [],
    electronics: []
  });
  let licence = $state(false);
  let missing = $state<string[]>([]);
  let busy = $state(false);
  let error = $state('');
  let notice = $state('');
  let addPart = $state('');
  /** The published project this share remixes (PL-7: ?remix=<id>), credited once it is shared. */
  let remix = $state<{
    id: string;
    title: string;
    credit_name: string;
    parts: { part: string; qty: number }[];
  } | null>(null);

  const call = async <T,>(fn: string, body: Record<string, unknown> = {}): Promise<T> => {
    if (!who) throw new Error('signed out');
    const res = await fetch(`/db/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${who.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(
        /paused/.test(text)
          ? 'paused'
          : /not open yet/.test(text)
            ? 'shut'
            : /projects a week/.test(text)
              ? 'weekly'
              : 'error'
      );
    }
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  };

  async function load() {
    try {
      const [can] =
        await call<{ open: boolean; paused_until: string | null }[]>('library_can_share');
      canShare = (can?.open ?? false) && sharing;
      paused = can?.paused_until ?? null;
      const list = await call<Mine[] | null>('my_library_projects');
      mine = Array.isArray(list) ? list : [];
      if (learner) {
        const rows = await call<HandInChoice[] | null>('my_library_handins');
        handIns = Array.isArray(rows) ? rows : [];
      }
      offline = false;
      try {
        const got = await call<typeof badges | null>('my_library_badges');
        badges = Array.isArray(got) ? got : [];
        card = await call<MakerCard | null>('my_maker_card');
        const fresh = await call<typeof news | null>('my_maker_news');
        news = Array.isArray(fresh) ? fresh : [];
      } catch {
        // Badges can wait for a signal.
      }
    } catch {
      offline = true;
      mine ??= [];
    }
  }

  onMount(async () => {
    who = await whoEnters();
    if (!who) {
      signedOut = true;
      return;
    }
    await load();
    const remixId = remixFrom(window.location.search);
    if (remixId && remixing) await startRemix(remixId);
    else if (remixId) notice = t('project_remix_off');
  });

  /** Make my own version: a new share with the original's parts, credited to it. */
  async function startRemix(id: string) {
    try {
      const p = await call<{
        id: string;
        title: string;
        credit_name: string;
        parts: { part: string; qty: number }[];
      } | null>('library_public_project', { p_id: id });
      if (!p) {
        notice = t('project_remix_gone');
        return;
      }
      remix = {
        id: p.id,
        title: p.title,
        credit_name: p.credit_name,
        parts: p.parts.filter((x) => parts.some((y) => y.id === x.part))
      };
      if (canShare && !paused && !(learner && handIns.length === 0)) startNew();
    } catch {
      notice = t('project_remix_gone');
    }
  }

  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === 'en' ? 'en-ZA' : lang, {
      day: 'numeric',
      month: 'long'
    });
  const lessonTitle = (id: string) => lessons[id]?.title ?? id;
  const partName = (id: string) => parts.find((p) => p.id === id)?.name ?? id;
  const handIn = $derived(handIns.find((h) => h.id === editing?.submission) ?? null);

  function startNew() {
    draft = emptyDraft();
    if (remix) draft.parts = remix.parts.map((x) => ({ ...x }));
    topics = { machines: [], electronics: [] };
    licence = false;
    missing = [];
    error = '';
    notice = '';
    editing = { id: newProjectId(), submission: learner ? (handIns[0]?.id ?? null) : null };
    if (editing.submission) chooseHandIn(editing.submission);
  }

  async function startChange(id: string) {
    error = '';
    notice = '';
    try {
      const p = await call<Record<string, unknown> | null>('my_library_project', { p_id: id });
      if (!p) return;
      draft = draftFrom(p);
      topics = {
        machines: Array.isArray(p['machines']) ? (p['machines'] as string[]) : [],
        electronics: Array.isArray(p['electronics']) ? (p['electronics'] as string[]) : []
      };
      licence = false;
      missing = [];
      editing = {
        id,
        submission: typeof p['submission_id'] === 'string' ? p['submission_id'] : null
      };
    } catch {
      error = t('project_error');
    }
  }

  /** A hand-in fills in what its lesson knows, and offers its photos and program. */
  function chooseHandIn(id: string) {
    if (!editing) return;
    editing = { ...editing, submission: id };
    const h = handIns.find((x) => x.id === id);
    const l = h ? lessons[h.lesson] : undefined;
    if (l) {
      draft.phase = l.phase;
      draft.grades = [...l.grades];
      topics = { machines: [...l.machines], electronics: [...l.electronics] };
    }
    draft.photo_items = (h?.photos ?? []).slice(0, MAX_PHOTOS).map((p) => p.id);
    draft.code_item = h?.code_item ?? null;
    draft.circuit_item = h?.circuit_item ?? null;
    draft.steps = draft.steps.map((s) => ({ ...s, photo_item: null }));
  }

  const toggle = <T,>(list: T[], x: T, on: boolean) =>
    on ? [...list.filter((y) => y !== x), x] : list.filter((y) => y !== x);

  function addOnePart() {
    if (!addPart || draft.parts.some((p) => p.part === addPart)) return;
    draft.parts = [...draft.parts, { part: addPart, qty: 1 }];
    addPart = '';
  }

  async function send(e: SubmitEvent) {
    e.preventDefault();
    if (!editing) return;
    missing = problems(draft, learner, licence);
    if (missing.length) return;
    busy = true;
    error = '';
    try {
      const status = await call<string>('library_share', {
        p_id: editing.id,
        p_submission: learner ? editing.submission : null,
        p_project: { ...payload(draft, learner), ...topics },
        p_licence: licence
      });
      notice = t(`project_sent_${status}`);
      if (remix) {
        try {
          await call('library_mark_remix', { p_id: editing.id, p_original: remix.id });
          remix = null;
          history.replaceState(null, '', window.location.pathname);
        } catch {
          error = t('project_remix_failed');
        }
      }
      editing = null;
      await load();
    } catch (err) {
      const why = err instanceof Error ? err.message : '';
      error = t(
        why === 'paused'
          ? 'project_paused'
          : why === 'shut'
            ? 'project_shut'
            : why === 'weekly'
              ? 'project_weekly'
              : 'project_error'
      );
    } finally {
      busy = false;
    }
  }

  async function act(fn: 'library_appeal' | 'library_withdraw', id: string) {
    if (fn === 'library_withdraw' && !window.confirm(t('project_withdraw_confirm'))) return;
    busy = true;
    error = '';
    notice = '';
    try {
      await call(fn, { p_project: id });
      notice = t(fn === 'library_appeal' ? 'project_appealed' : 'project_withdrawn');
      await load();
    } catch {
      error = t('project_error');
    } finally {
      busy = false;
    }
  }
</script>

{#snippet icon(svg: string)}
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icons, built with the site -->
  <span class="hint">{@html svg}</span>
{/snippet}

{#if who}
  <ModuleNotice module="community_projects" token={async () => who?.token ?? null} {labels} />
{/if}
{#if signedOut}
  <!-- The community project library needs registering (access and profile AP-3, AP-a2c2b). -->
  <RegisterWays
    reason={t('project_signed_out')}
    {labels}
    learnerHref={`${prefix}/class/`}
    adultHref={`${prefix}/account/`}
  />
{:else if mine === null}
  <p>{t('project_loading')}</p>
{:else if editing}
  <form onsubmit={send} novalidate>
    <h2>{t('project_form_title')}</h2>
    {#if remix}
      <p>
        <strong>
          {t('project_remix_note')
            .replace('{title}', remix.title)
            .replace('{name}', remix.credit_name)}
        </strong>
      </p>
    {/if}
    {#if learner}
      <fieldset>
        <legend>{t('project_handin')}</legend>
        {#each handIns as h (h.id)}
          <label class="choice">
            <input
              type="radio"
              name="handin"
              checked={editing.submission === h.id}
              onchange={() => chooseHandIn(h.id)}
            />
            {lessonTitle(h.lesson)} · {date(h.handed_in_at)}
          </label>
        {/each}
      </fieldset>
      {#if handIn}
        <fieldset>
          <legend>{t('project_photos')}</legend>
          {#if handIn.photos.length === 0}
            <p class="muted">{t('project_photos_none')}</p>
          {/if}
          {#each handIn.photos as p, i (p.id)}
            <label class="choice">
              <input
                type="checkbox"
                checked={draft.photo_items.includes(p.id)}
                disabled={!draft.photo_items.includes(p.id) &&
                  draft.photo_items.length >= MAX_PHOTOS}
                onchange={(e) =>
                  (draft.photo_items = toggle(draft.photo_items, p.id, e.currentTarget.checked))}
              />
              {p.description ?? `${t('project_photo')} ${i + 1}`}
            </label>
          {/each}
          {#if handIn.code_item}
            <label class="choice">
              <input
                type="checkbox"
                checked={draft.code_item === handIn.code_item}
                onchange={(e) =>
                  (draft.code_item = e.currentTarget.checked ? (handIn?.code_item ?? null) : null)}
              />
              {t('project_program')}
            </label>
          {/if}
          {#if handIn.circuit_item}
            <label class="choice">
              <input
                type="checkbox"
                checked={draft.circuit_item === handIn.circuit_item}
                onchange={(e) =>
                  (draft.circuit_item = e.currentTarget.checked
                    ? (handIn?.circuit_item ?? null)
                    : null)}
              />
              {t('project_circuit')}
            </label>
          {/if}
        </fieldset>
      {/if}
    {/if}

    <label for="p-title">{t('project_title_label')}</label>
    <input id="p-title" bind:value={draft.title} maxlength={LIMITS.title} autocomplete="off" />
    <label for="p-about">{t('project_description_label')}</label>
    <textarea id="p-about" bind:value={draft.description} maxlength={LIMITS.description} rows="4"
    ></textarea>
    <p class="muted">{t('project_no_names')}</p>

    <fieldset>
      <legend>{t('project_difficulty')}</legend>
      {#each [1, 2, 3] as d (d)}
        <label class="choice">
          <input type="radio" name="difficulty" value={d} bind:group={draft.difficulty} />
          {t(`project_difficulty_${DIFFICULTY[d - 1]}`)}
        </label>
      {/each}
    </fieldset>

    <label for="p-phase">{t('project_phase')}</label>
    <select id="p-phase" bind:value={draft.phase}>
      {#each [0, 1, 2, 3] as ph (ph)}<option value={ph}>
          {t(`project_phase_${PHASES[ph]}`)}
        </option>{/each}
    </select>

    <fieldset>
      <legend>{t('project_grades')}</legend>
      <div class="grades">
        {#each GRADES as g (g)}
          <label class="choice">
            <input
              type="checkbox"
              checked={draft.grades.includes(g)}
              onchange={(e) => (draft.grades = toggle(draft.grades, g, e.currentTarget.checked))}
            />
            {g === 0 ? 'R' : g}
          </label>
        {/each}
      </div>
    </fieldset>

    <fieldset>
      <legend>{t('project_parts')}</legend>
      {#each draft.parts as p, i (p.part)}
        <div class="row">
          <label for={`qty-${i}`}>{partName(p.part)}</label>
          <input id={`qty-${i}`} type="number" min="1" max="50" bind:value={p.qty} class="qty" />
          <button
            type="button"
            onclick={() => (draft.parts = draft.parts.filter((x) => x.part !== p.part))}
          >
            {t('project_remove')}
          </button>
        </div>
      {/each}
      <div class="row">
        <label for="p-part" class="visually-hidden">{t('project_part_choose')}</label>
        <select id="p-part" bind:value={addPart}>
          <option value="">{t('project_part_choose')}</option>
          {#each parts as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
        </select>
        <button type="button" onclick={addOnePart} disabled={!addPart}>{t('project_add')}</button>
      </div>
      <p class="muted">{t('project_parts_safe')}</p>
    </fieldset>

    <fieldset>
      <legend>{t('project_safety')}</legend>
      {#each draft.safety_notes, i (i)}
        <label for={`note-${i}`} class="visually-hidden">{t('project_safety')} {i + 1}</label>
        <input id={`note-${i}`} bind:value={draft.safety_notes[i]} maxlength={LIMITS.note} />
      {/each}
      {#if draft.safety_notes.length < MAX_NOTES}
        <button type="button" onclick={() => (draft.safety_notes = [...draft.safety_notes, ''])}>
          {t('project_add')}
        </button>
      {/if}
      <label class="choice">
        <input type="checkbox" bind:checked={draft.adult_help} />
        {t('project_adult_help')}
      </label>
    </fieldset>

    <fieldset>
      <legend>{t('project_steps')}</legend>
      {#each draft.steps as step, i (i)}
        <div class="step">
          <label for={`step-${i}`}>{t('project_step')} {i + 1}</label>
          <textarea id={`step-${i}`} bind:value={step.body} maxlength={LIMITS.step} rows="2"
          ></textarea>
          {#if learner && handIn && handIn.photos.length}
            <label for={`step-photo-${i}`} class="visually-hidden">{t('project_step_photo')}</label>
            <select id={`step-photo-${i}`} bind:value={step.photo_item}>
              <option value={null}>{t('project_step_photo')}</option>
              {#each handIn.photos as p, j (p.id)}
                <option value={p.id}>{p.description ?? `${t('project_photo')} ${j + 1}`}</option>
              {/each}
            </select>
          {/if}
        </div>
      {/each}
      {#if draft.steps.length < MAX_STEPS}
        <button
          type="button"
          onclick={() => (draft.steps = [...draft.steps, { body: '', photo_item: null }])}
        >
          {t('project_add_step')}
        </button>
      {/if}
    </fieldset>

    {#if learner}
      <label class="choice">
        <input type="checkbox" bind:checked={draft.show_org} />
        {t('project_show_school')}
      </label>
    {:else}
      <label for="p-credit">{t('project_credit')}</label>
      <input id="p-credit" bind:value={draft.credit_name} maxlength="40" autocomplete="nickname" />
    {/if}

    <h3>{t('project_licence_title')}</h3>
    <p>{t(learner ? 'project_licence_learner' : 'project_licence_adult')}</p>
    <label class="choice">
      <input type="checkbox" bind:checked={licence} />
      {t('project_licence_ok')}
    </label>

    {#if missing.length}
      <div role="alert" class="error">
        <p>{t('project_missing')}</p>
        <ul>
          {#each missing as k (k)}<li>{t(k)}</li>{/each}
        </ul>
      </div>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="row">
      <button class="button" type="submit" disabled={busy || offline}>
        {t(learner ? 'project_send_learner' : 'project_send_adult')}
      </button>
      <button type="button" onclick={() => (editing = null)}>{t('project_cancel')}</button>
    </div>
  </form>
{:else}
  {#if offline}<p class="muted">{t('project_offline')}</p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if paused}
    <p>{t('project_paused')} {date(paused)}</p>
  {:else if !sharing}
    <p class="muted" data-testid="project-sharing-off">{t('project_sharing_off')}</p>
  {:else if !canShare}
    <p class="muted">{t('project_shut')}</p>
  {:else if learner && handIns.length === 0}
    <p class="muted">{t('project_need_handin')}</p>
  {:else}
    <p><button class="button" type="button" onclick={startNew}>{t('project_new')}</button></p>
  {/if}

  {#if news.length > 0}
    <section class="news" aria-labelledby="news-title">
      <h2 id="news-title">{t('project_news_title')}</h2>
      <ul class="badges">
        {#each news as n (n.badge)}
          <li>
            <img src={`/badges/${n.badge}.svg`} alt="" width="48" height="58" />
            <span>{fill('project_news_badge', { name: badgeName(n.badge) })}</span>
          </li>
        {/each}
      </ul>
      {#if learner}<p>{t('project_news_certificate')}</p>{/if}
      <p>
        <button type="button" class="button" onclick={closeNews}>{t('project_news_close')}</button>
      </p>
    </section>
  {/if}

  {#if card && card.published > 0}
    {@const level = levelKey(card.level)}
    {@const nextLevel = levelKey(card.level + 1)}
    <section class="maker-card" aria-labelledby="card-title">
      <h2 id="card-title">{t('project_card_title')}</h2>
      <p class="big">
        <strong>
          {[level ? t(level) : '', t(titleKey(card.title))].filter(Boolean).join(' · ')}
        </strong>
      </p>
      <p>{fill('project_card_points', { points: card.points })}</p>
      <p>{fill('project_card_published', { count: card.published })}</p>
      {#if card.next_level_at !== null && nextLevel}
        <p>
          {fill('project_card_next_level', {
            count: card.next_level_at - card.published,
            level: t(nextLevel)
          })}
        </p>
      {:else}
        <p>{t('project_card_top')}</p>
      {/if}
      {#if card.next_title_at !== null}
        <p>
          {fill('project_card_next_title', {
            points: card.next_title_at - card.points,
            title: t(titleKey(card.title + 1))
          })}
        </p>
      {/if}
      <p class="muted">{t('project_card_how')}</p>
    </section>
  {/if}

  {#if badges.length > 0}
    <h2>{t('project_badges_title')}</h2>
    <ul class="badges">
      {#each badges as b (`${b.badge}:${b.project_id ?? ''}:${b.month ?? ''}`)}
        <li>
          <img src={`/badges/${b.badge}.svg`} alt="" width="48" height="58" />
          <span>
            {b.badge === 'featured-maker'
              ? fill('project_badge_featured', {
                  title: b.title ?? '',
                  month: b.month ? monthName(b.month, lang) : ''
                })
              : badgeName(b.badge)}
          </span>
        </li>
      {/each}
    </ul>
    <p><a href={`${prefix}/badges/`}>{t('project_badges_all')}</a></p>
  {/if}

  <h2>{t('project_list_title')}</h2>
  {#if mine.length === 0}
    <p class="muted">{t('project_list_empty')}</p>
  {/if}
  {#each mine as p (p.id)}
    {@const can = actions(p)}
    <article class="project">
      <h3>{p.title}</h3>
      <p class={`status status-${p.status}`}>{t(`project_status_${p.status}`)}</p>
      {#if p.status === 'judging' && !judging}
        <p class="muted" data-testid="project-judge-paused">{t('project_judge_paused')}</p>
      {/if}
      {#if p.reasons.length && p.status !== 'published'}
        <ul class="reasons">
          {#each p.reasons as r (r)}
            <li>{@render icon(hints[reasonHint(r)])}<span>{t(reasonKey(r))}</span></li>
          {/each}
        </ul>
      {/if}
      <p class="muted">{date(p.shared_at)}</p>
      <div class="row">
        {#if can.change && canShare}
          <button type="button" disabled={busy} onclick={() => startChange(p.id)}>
            {t('project_change')}
          </button>
        {/if}
        {#if can.appeal}
          <button type="button" disabled={busy} onclick={() => act('library_appeal', p.id)}>
            {t('project_appeal')}
          </button>
        {/if}
        {#if can.withdraw}
          <button type="button" disabled={busy} onclick={() => act('library_withdraw', p.id)}>
            {t('project_withdraw')}
          </button>
        {/if}
      </div>
    </article>
  {/each}
{/if}

<style>
  form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
  }
  fieldset {
    min-width: 0;
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2) var(--space-3);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
  }
  .news,
  .maker-card {
    margin-bottom: var(--space-4);
    padding: var(--space-4);
    border: 2px solid var(--color-accent);
    border-radius: var(--radius);
  }

  .maker-card p {
    margin: 0 0 var(--space-1);
  }

  .maker-card .big {
    font-size: 1.25rem;
  }

  .badges {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .badges li {
    display: flex;
    gap: var(--space-3);
    align-items: center;
  }

  .badges img {
    flex: none;
  }

  .choice {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  .grades {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-3);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .qty {
    width: 5rem;
  }
  .step {
    display: grid;
    gap: var(--space-1);
  }
  input:not([type='checkbox'], [type='radio']),
  textarea,
  select {
    min-height: 44px;
    max-width: 100%;
    min-width: 0;
  }
  select,
  textarea {
    width: 100%;
  }
  .row select {
    flex: 1 1 10rem;
    width: auto;
  }
  button {
    min-height: 44px;
  }
  .project {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2) var(--space-3);
    margin-bottom: var(--space-2);
  }
  .status {
    font-weight: 600;
  }
  .reasons {
    list-style: none;
    padding: 0;
    display: grid;
    gap: var(--space-1);
  }
  .reasons li {
    display: flex;
    gap: var(--space-2);
    align-items: flex-start;
  }
  .hint {
    flex: none;
    color: var(--color-link);
  }
</style>
