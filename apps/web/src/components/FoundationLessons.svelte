<script lang="ts">
  // The foundation's own lessons in the Foundation console (foundations FO-c2; FO-10, FO-14,
  // FO-17; ADR-0028). Content editors (and the admin) write a lesson in our format, checked as
  // they go by the lesson store, and preview it as a phone page, slides and print. A content
  // checker (or the admin) who is not its last editor signs it off, and it publishes to the
  // foundation's members only. The lesson text is rendered by our own Markdown renderer.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import { splitSections } from '../lessons/slides';
  import {
    bodyTemplate,
    emptyForm,
    formFrom,
    frontFrom,
    type LessonForm
  } from '../foundation/lesson-form';
  import { renderMarkdown } from '../foundation/markdown';
  import FoundationDrafts from './FoundationDrafts.svelte';
  import FoundationTranslations from './FoundationTranslations.svelte';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    org: string;
    foundation: string;
    role: string;
  }
  let { client, labels, org, foundation, role }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  interface Stored {
    id: string;
    title: string;
    status: 'draft' | 'published';
    front: Record<string, unknown>;
    body: string;
    checked_hash: string;
    ai_generated: boolean;
    /** Set when Robots For All took the lesson down (FO-18), with why. */
    taken_down_reason: string | null;
  }

  /** The foundation's licence (FO-20): its own lessons are written only while it allows them. */
  interface Licence {
    private_lessons: boolean;
    ai_drafting: boolean;
    release_mode: 'ring_fenced' | 'after_duration' | 'public_now';
    release_after_months: number | null;
    starts_on: string;
    ends_on: string | null;
  }
  let licence = $state<Licence | null>(null);
  /** Each lesson's way to the public library (FO-22, FO-23), for the admin. */
  interface Release {
    id: string;
    due_at: string | null;
    release_override: 'early' | 'keep_back' | null;
    override_state: 'asked' | 'approved' | 'refused' | null;
    released_at: string | null;
  }
  let releases = $state<Release[]>([]);
  const release = $derived(releases.find((r) => r.id === open) ?? null);
  /** Days until the licence ends, when that is within 30 days (FO-25). */
  const endsIn = $derived.by(() => {
    if (!licence?.ends_on) return null;
    const days = Math.ceil((Date.parse(licence.ends_on) - Date.parse(today)) / 86_400_000);
    return days >= 0 && days <= 30 ? days : null;
  });
  const day = (iso: string) => new Date(iso).toLocaleDateString(document.documentElement.lang);
  const today = new Date().toISOString().slice(0, 10);
  const ownLessons = $derived(
    !!licence &&
      licence.private_lessons &&
      licence.starts_on <= today &&
      (licence.ends_on === null || licence.ends_on >= today)
  );
  const canEdit = $derived((role === 'admin' || role === 'content_editor') && ownLessons);
  const canSign = $derived(role === 'admin' || role === 'content_checker');
  const PHASES = [0, 1, 2, 3] as const;

  let lessons = $state<Stored[]>([]);
  let open = $state<string | null>(null);
  let editing = $state(false);
  let form = $state<LessonForm>(emptyForm());
  let body = $state('');
  let problems = $state<string[]>([]);
  let checked = $state(false);
  let dirty = $state(false);
  let view = $state<'page' | 'slides' | 'print'>('page');
  let slide = $state(0);
  let busy = $state(false);
  let message = $state('');
  let pictures = $state<{ name: string; url: string }[]>([]);
  let pictureProblems = $state<string[]>([]);
  /** The lesson being written came from an AI draft (FO-28): it is saved as AI-generated. */
  let aiDraft = $state(false);

  const stored = $derived(lessons.find((l) => l.id === open) ?? null);
  const html = $derived(
    renderMarkdown(body, Object.fromEntries(pictures.map((p) => [p.name, p.url])))
  );
  const slides = $derived(splitSections(html));
  const front = $derived(frontFrom(form));
  const parts = $derived(
    (front['parts'] as { item: string; qty: number; substitute?: string }[]) ?? []
  );
  const safety = $derived((front['safety'] as { notes: string[] }).notes);

  async function run(work: () => Promise<void>, done = '') {
    busy = true;
    message = '';
    try {
      await work();
      message = done;
    } catch (err) {
      message =
        err instanceof AccountError && err.status < 500 && err.message
          ? err.message
          : t('account_error');
    } finally {
      busy = false;
    }
  }

  async function load() {
    const [l] = await client.select<Licence>(
      'foundation_licences',
      'private_lessons,ai_drafting,release_mode,release_after_months,starts_on,ends_on',
      `organisation_id=eq.${org}`
    );
    licence = l ?? null;
    if (role === 'admin') {
      releases = await client.rpc<Release[]>('foundation_lesson_release_state', { p_org: org });
    }
    lessons = await client.select<Stored>(
      'foundation_lessons',
      'id,title,status,front,body,checked_hash,ai_generated,taken_down_reason',
      `organisation_id=eq.${org}&order=title`
    );
  }

  onMount(() => void run(load));

  function show(l: Stored) {
    open = l.id;
    form = formFrom(l.front);
    body = l.body;
    editing = false;
    dirty = false;
    checked = true;
    problems = [];
    slide = 0;
    pictures = [];
    pictureProblems = [];
    aiDraft = false;
    void loadPictures(l.id);
  }

  async function loadPictures(lesson: string) {
    try {
      pictures = await client.lessonPictures(lesson);
    } catch {
      pictures = [];
    }
  }

  /** A picture's name from its file name: words a lesson's text can carry, and its kind. */
  const pictureName = (file: string, type: string) =>
    `${
      file
        .toLowerCase()
        .replace(/\.[a-z0-9]+$/, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 30) || 'picture'
    }.${type === 'image/webp' ? 'webp' : 'jpg'}`;

  /** Adds a picture: made safe on this phone first (shrunk, faces blurred, saved again). */
  async function addPicture(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !open) return;
    const lesson = open;
    let added = '';
    await run(async () => {
      const { preparePhoto } = await import('../submit/photo');
      let find;
      try {
        find = await (await import('../submit/faces')).loadFaceFinder();
      } catch {
        throw new AccountError(t('foundation_lesson_picture_offline'), 400);
      }
      const made = await preparePhoto(file, find);
      if (made.faceCheck === 'off') return;
      const name = pictureName(file.name, made.type);
      pictureProblems = await client.putLessonPicture(org, lesson, name, {
        bytes: made.bytes,
        type: made.type,
        faceCheck: made.faceCheck
      });
      if (pictureProblems.length) return;
      await loadPictures(lesson);
      await load();
      added = name;
    });
    if (added) {
      message = fill(t('foundation_lesson_picture_added'), { line: `![…](picture:${added})` });
    }
  }

  const removePicture = (name: string) => {
    if (!open || !confirm(t('foundation_lesson_picture_remove_confirm'))) return;
    const lesson = open;
    void run(async () => {
      await client.removeLessonPicture(lesson, name);
      await loadPictures(lesson);
      await load();
    }, t('foundation_lesson_picture_removed'));
  };

  function start() {
    open = null;
    form = emptyForm();
    body = bodyTemplate(1);
    editing = true;
    dirty = true;
    checked = false;
    problems = [];
    slide = 0;
    pictures = [];
    pictureProblems = [];
    aiDraft = false;
  }

  /** Start a new lesson from an AI draft (FO-27): the editor fills in; nothing is saved yet. */
  function useDraft(d: { front: Record<string, unknown>; body: string }) {
    start();
    form = formFrom(d.front);
    body = d.body;
    aiDraft = true;
  }

  function changed() {
    dirty = true;
    checked = false;
  }

  function changePhase() {
    // A new, still-empty lesson follows its phase's steps.
    if (!open && body.replace(/^## .*$/gm, '').trim() === '') body = bodyTemplate(form.phase);
    changed();
  }

  const check = () =>
    run(async () => {
      const r = await client.lessonStore('check', { front, body, ai_generated: aiDraft });
      problems = r.problems;
      checked = r.problems.length === 0;
    }, '');

  const save = () =>
    run(async () => {
      const r = await client.lessonStore('save', {
        org,
        lesson: open,
        front,
        body,
        ai_generated: aiDraft
      });
      problems = r.problems;
      if (r.problems.length || !r.id) return;
      await load();
      const fresh = lessons.find((l) => l.id === r.id);
      if (fresh) show(fresh);
      editing = true;
    }, t('foundation_lesson_saved'));

  const signOff = (l: Stored) =>
    run(async () => {
      await client.rpc('sign_off_foundation_lesson', {
        p_lesson: l.id,
        p_hash: l.checked_hash
      });
      await load();
    }, t('foundation_lesson_published'));

  const takeBack = (l: Stored) =>
    run(async () => {
      await client.rpc('unpublish_foundation_lesson', { p_lesson: l.id });
      await load();
    }, t('foundation_lesson_taken_back'));

  /** Ask Robots For All to release a lesson early or keep it back, or withdraw the ask (FO-22). */
  function askRelease(l: Stored, kind: 'early' | 'keep_back' | null) {
    // FO-24: released lessons can be printed and kept offline by anyone.
    if (kind === 'early' && !confirm(t('foundation_lesson_release_confirm'))) return;
    void run(
      async () => {
        await client.rpc('ask_foundation_lesson_override', {
          p_lesson: l.id,
          p_kind: kind,
          p_note: null
        });
        await load();
      },
      t(kind ? 'foundation_lesson_release_asked' : 'foundation_lesson_release_withdrawn')
    );
  }

  const remove = (l: Stored) => {
    if (!confirm(t('foundation_lesson_remove_confirm'))) return;
    void run(async () => {
      await client.rpc('remove_foundation_lesson', { p_lesson: l.id });
      open = null;
      await load();
    }, t('foundation_lesson_removed'));
  };

  const phaseName = (p: number) =>
    t(`foundation_lesson_phase_${['junior', 'build', 'control', 'integrate'][p] ?? 'build'}`);
</script>

<section aria-labelledby="fo-lessons" class="flessons">
  <h2 id="fo-lessons">{t('foundation_lessons')}</h2>
  <p>{t('foundation_lessons_about')}</p>
  {#if endsIn !== null}
    <p class="taken" role="alert">{fill(t('foundation_lessons_ending'), { n: endsIn })}</p>
  {/if}
  {#if !ownLessons}
    <p role="status">{t('foundation_lessons_licence_off')}</p>
  {:else if licence}
    <p>
      {licence.release_mode === 'after_duration'
        ? fill(t('foundation_lessons_release_after'), { n: licence.release_after_months ?? 0 })
        : t(`foundation_lessons_release_${licence.release_mode}`)}
    </p>
  {/if}

  {#if lessons.length === 0}<p>{t('foundation_lessons_none')}</p>{/if}
  <ul class="list">
    {#each lessons as l (l.id)}
      <li>
        <button type="button" class="linkish" onclick={() => show(l)}>{l.title}</button>
        <span class="tag">
          {t(
            l.taken_down_reason
              ? 'foundation_lesson_status_taken_down'
              : l.status === 'published'
                ? 'foundation_lesson_status_published'
                : 'foundation_lesson_status_draft'
          )}
        </span>
      </li>
    {/each}
  </ul>
  {#if canEdit}
    <button type="button" class="button" disabled={busy} onclick={start}>
      {t('foundation_lesson_new')}
    </button>
    {#if licence?.ai_drafting}
      <FoundationDrafts {client} {labels} {org} {role} onuse={useDraft} />
    {/if}
  {/if}

  {#if open || editing}
    <article class="card" aria-labelledby="fo-lesson-title">
      <h3 id="fo-lesson-title">{form.title || t('foundation_lesson_untitled')}</h3>
      {#if aiDraft || stored?.ai_generated}
        <p class="ai">{t('foundation_lesson_ai_written')}</p>
      {/if}

      {#if stored?.taken_down_reason}
        <div class="taken" role="alert">
          <p><strong>{t('foundation_lesson_taken_down')}</strong></p>
          <p>
            {fill(t('foundation_lesson_taken_down_reason'), { reason: stored.taken_down_reason })}
          </p>
        </div>
      {/if}
      {#if stored}
        <div class="actions">
          {#if canEdit && !editing}
            <button type="button" class="button" onclick={() => (editing = true)}>
              {t('foundation_lesson_edit')}
            </button>
          {/if}
          {#if canSign && stored.status === 'draft' && !dirty && !stored.taken_down_reason}
            <button type="button" class="button" disabled={busy} onclick={() => signOff(stored)}>
              {t('foundation_lesson_sign_off')}
            </button>
          {/if}
          {#if canSign && stored.status === 'published'}
            <button type="button" class="button" disabled={busy} onclick={() => takeBack(stored)}>
              {t('foundation_lesson_take_back')}
            </button>
          {/if}
          {#if role === 'admin'}
            <button type="button" class="button" disabled={busy} onclick={() => remove(stored)}>
              {t('foundation_lesson_remove')}
            </button>
          {/if}
        </div>
        {#if role === 'admin' && stored.status === 'published' && release}
          <div class="release">
            {#if release.released_at}
              <p>{t('foundation_lesson_release_in_review')}</p>
            {:else}
              {#if release.due_at}
                <p>{fill(t('foundation_lesson_release_due'), { date: day(release.due_at) })}</p>
              {/if}
              {#if release.override_state}
                <p>
                  {t(
                    `foundation_lesson_release_${release.release_override}_${release.override_state}`
                  )}
                </p>
              {/if}
              <div class="actions">
                {#if release.override_state === 'asked'}
                  <button
                    type="button"
                    class="button"
                    disabled={busy}
                    onclick={() => askRelease(stored, null)}
                  >
                    {t('foundation_lesson_release_withdraw')}
                  </button>
                {:else}
                  {#if !release.due_at}
                    <button
                      type="button"
                      class="button"
                      disabled={busy}
                      onclick={() => askRelease(stored, 'early')}
                    >
                      {t('foundation_lesson_release_ask_early')}
                    </button>
                  {/if}
                  {#if release.due_at && licence?.release_mode !== 'ring_fenced'}
                    <button
                      type="button"
                      class="button"
                      disabled={busy}
                      onclick={() => askRelease(stored, 'keep_back')}
                    >
                      {t('foundation_lesson_release_ask_keep_back')}
                    </button>
                  {/if}
                {/if}
              </div>
            {/if}
          </div>
        {/if}
        {#if canSign && stored.status === 'draft' && !stored.taken_down_reason}<p>
            {t('foundation_lesson_sign_off_about')}
          </p>{/if}
      {/if}

      {#if editing && canEdit}
        <form
          class="editor"
          oninput={changed}
          onsubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label for="fl-title">{t('foundation_lesson_title')}</label>
          <input id="fl-title" required maxlength="80" bind:value={form.title} />
          <label for="fl-phase">{t('foundation_lesson_phase')}</label>
          <select id="fl-phase" bind:value={form.phase} onchange={changePhase}>
            {#each PHASES as p (p)}<option value={p}>{phaseName(p)}</option>{/each}
          </select>
          <label for="fl-grades">{t('foundation_lesson_grades')}</label>
          <input id="fl-grades" bind:value={form.grades} />
          <label for="fl-mechanism">{t('foundation_lesson_mechanism')}</label>
          <input id="fl-mechanism" bind:value={form.mechanism} />
          <label for="fl-history">{t('foundation_lesson_history')}</label>
          <textarea id="fl-history" rows="2" bind:value={form.history}></textarea>
          <label for="fl-duration">{t('foundation_lesson_duration')}</label>
          <input id="fl-duration" type="number" min="5" max="240" bind:value={form.duration} />
          <label for="fl-cost">{t('foundation_lesson_cost')}</label>
          <input id="fl-cost" type="number" min="0" step="1" bind:value={form.cost} />
          <label for="fl-parts">{t('foundation_lesson_parts')}</label>
          <textarea id="fl-parts" rows="4" bind:value={form.parts}></textarea>
          <label for="fl-outcomes">{t('foundation_lesson_outcomes')}</label>
          <textarea id="fl-outcomes" rows="3" bind:value={form.outcomes}></textarea>
          <label for="fl-concepts">{t('foundation_lesson_concepts')}</label>
          <input id="fl-concepts" bind:value={form.concepts} />
          <label class="check">
            <input type="checkbox" bind:checked={form.adultHelp} />
            {t('foundation_lesson_adult_help')}
          </label>
          <label for="fl-safety">{t('foundation_lesson_safety')}</label>
          <textarea id="fl-safety" rows="3" bind:value={form.safety}></textarea>
          <label for="fl-assessment">{t('foundation_lesson_assessment')}</label>
          <textarea id="fl-assessment" rows="4" bind:value={form.assessment}></textarea>
          <label for="fl-caps">{t('foundation_lesson_caps')}</label>
          <input id="fl-caps" bind:value={form.caps} />
          <label for="fl-home">{t('foundation_lesson_home_question')}</label>
          <input id="fl-home" bind:value={form.homeQuestion} />
          <label for="fl-body">{t('foundation_lesson_body')}</label>
          <p class="hint" id="fl-body-hint">{t('foundation_lesson_body_hint')}</p>
          <textarea id="fl-body" rows="14" aria-describedby="fl-body-hint" bind:value={body}
          ></textarea>
          <div class="actions">
            <button type="button" class="button" disabled={busy} onclick={check}>
              {t('foundation_lesson_check')}
            </button>
            <button type="submit" class="button" disabled={busy}>
              {t('foundation_lesson_save')}
            </button>
          </div>
        </form>
      {/if}

      {#if editing && canEdit}
        <h4 id="fl-pictures">{t('foundation_lesson_pictures')}</h4>
        {#if !open}
          <p class="hint">{t('foundation_lesson_pictures_save_first')}</p>
        {:else}
          <p class="hint">{t('foundation_lesson_pictures_about')}</p>
          {#if pictures.length}
            <ul class="list pictures">
              {#each pictures as p (p.name)}
                <li>
                  <img src={p.url} alt="" width="64" height="64" />
                  <code>![…](picture:{p.name})</code>
                  <button
                    type="button"
                    class="button"
                    disabled={busy}
                    aria-label={fill(t('foundation_lesson_picture_remove'), { name: p.name })}
                    onclick={() => removePicture(p.name)}
                  >
                    {t('foundation_lesson_picture_remove_button')}
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
          <label for="fl-picture">{t('foundation_lesson_picture_add')}</label>
          <input
            id="fl-picture"
            type="file"
            accept="image/*"
            disabled={busy || pictures.length >= 20}
            onchange={addPicture}
          />
          {#if pictureProblems.length}
            <div role="alert" class="problems">
              <ul>
                {#each pictureProblems as p (p)}<li>{p}</li>{/each}
              </ul>
            </div>
          {/if}
        {/if}
      {/if}

      {#if problems.length}
        <div role="alert" class="problems">
          <p>{t('foundation_lesson_problems')}</p>
          <ul>
            {#each problems as p (p)}<li>{p}</li>{/each}
          </ul>
        </div>
      {:else if checked && editing}
        <p role="status">{t('foundation_lesson_checks_pass')}</p>
      {/if}

      {#if stored && !dirty}
        {#key stored.checked_hash}
          <FoundationTranslations {client} {labels} {org} lesson={stored} {canEdit} {canSign} />
        {/key}
      {/if}

      <h4>{t('foundation_lesson_preview')}</h4>
      <div class="actions" role="group" aria-label={t('foundation_lesson_preview')}>
        {#each ['page', 'slides', 'print'] as const as v (v)}
          <button
            type="button"
            class="button"
            aria-pressed={view === v}
            onclick={() => {
              view = v;
              slide = 0;
            }}
          >
            {t(`foundation_lesson_view_${v}`)}
          </button>
        {/each}
      </div>

      {#if view === 'slides'}
        {#if slides.length}
          {@const s = slides[Math.min(slide, slides.length - 1)]}
          <div class="preview slide">
            <h2>{s?.heading}</h2>
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- escaped by our own renderer (markdown.ts) -->
            {@html s?.html}
          </div>
          <div class="actions">
            <button type="button" class="button" disabled={slide === 0} onclick={() => slide--}>
              {t('foundation_lesson_slide_back')}
            </button>
            <span>
              {fill(t('foundation_lesson_slide_of'), { n: slide + 1, all: slides.length })}
            </span>
            <button
              type="button"
              class="button"
              disabled={slide >= slides.length - 1}
              onclick={() => slide++}
            >
              {t('foundation_lesson_slide_next')}
            </button>
          </div>
        {/if}
      {:else}
        <div class="preview" class:fl-print={view === 'print'}>
          <h2>{form.title}</h2>
          <p class="by">{fill(t('foundation_lesson_by'), { foundation })}</p>
          {#if parts.length}
            <h3>{t('foundation_lesson_you_need')}</h3>
            <ul>
              {#each parts as p, i (i)}
                <li>{p.qty} × {p.item}{p.substitute ? ` (${p.substitute})` : ''}</li>
              {/each}
            </ul>
          {/if}
          {#if safety.length}
            <h3>{t('foundation_lesson_safety_title')}</h3>
            <ul>
              {#each safety as n, i (i)}<li>{n}</li>{/each}
            </ul>
          {/if}
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- escaped by our own renderer (markdown.ts) -->
          {@html html}
        </div>
        {#if view === 'print'}
          <button type="button" class="button" onclick={() => window.print()}>
            {t('foundation_lesson_print')}
          </button>
        {/if}
      {/if}
    </article>
  {/if}

  {#if message}<p role="status">{message}</p>{/if}
</section>

<style>
  .flessons .taken {
    border: 2px solid var(--color-error);
    border-radius: var(--radius);
    padding: var(--space-2);
    margin-block: var(--space-2);
  }
  .flessons .taken p {
    margin: 0;
  }
  .flessons .editor {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    max-width: 32rem;
  }
  .flessons input,
  .flessons select,
  .flessons textarea {
    max-width: 100%;
    font: inherit;
    padding: 0.6rem;
    min-height: 44px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  .flessons .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }
  .flessons .check input {
    min-height: auto;
  }
  .flessons button {
    min-height: 44px;
    min-width: 44px;
  }
  .list li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
    margin-block: var(--space-2);
  }
  .linkish {
    background: none;
    border: 0;
    padding: 0;
    color: var(--color-link);
    text-decoration: underline;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
    margin-block: var(--space-3);
  }
  .tag {
    padding: 0 var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  .pictures img {
    object-fit: cover;
    border: 1px solid var(--color-border);
  }
  .pictures code {
    overflow-wrap: anywhere;
  }
  .preview :global(figure) {
    margin: var(--space-3) 0;
  }
  .preview :global(figure img) {
    display: block;
    max-width: 100%;
    height: auto;
  }
  .problems {
    border-inline-start: 4px solid var(--color-error);
    padding-inline-start: var(--space-2);
    overflow-wrap: anywhere;
  }
  .hint {
    margin: 0;
    color: var(--color-muted);
  }
  .preview {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-3);
    overflow-wrap: anywhere;
  }
  .by {
    color: var(--color-muted);
  }
  .slide {
    min-height: 12rem;
  }
  [aria-pressed='true'] {
    outline: 3px solid var(--color-focus);
  }
  @media print {
    :global(body *) {
      visibility: hidden;
    }
    .fl-print,
    .fl-print :global(*) {
      visibility: visible;
    }
    .fl-print {
      position: absolute;
      inset: 0 auto auto 0;
      border: 0;
    }
  }
</style>
