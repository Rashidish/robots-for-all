<script lang="ts">
  // A foundation's own lesson for its members (foundations FO-c3; FO-7, FO-12 to FO-14;
  // ADR-0028). The reader is the learner using the phone now, else the signed-in adult; the lesson
  // store decides whether they may open it. The copy kept on the phone is this member's only, and
  // copies they may no longer open are deleted at each connection. The lesson's text is rendered by
  // our own Markdown renderer, which escapes everything first.
  import { onMount } from 'svelte';
  import { browserClient } from '../account/client';
  import {
    browserCopies,
    inLanguage,
    openLesson,
    type Opened,
    pictureSources,
    prune,
    type StoredLesson
  } from '../foundation/offline-lessons';
  import { isFoundationLesson } from '../foundation/programmes';
  import { renderMarkdown } from '../foundation/markdown';
  import { browserStore, currentLearner, liveSessions } from '../learner/sessions';
  import languages from '../../../../content/i18n/languages.json';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  let state = $state<Opened | { kind: 'loading' } | { kind: 'bad_link' }>({ kind: 'loading' });
  let learner = $state<{ id: string; token: string } | null>(null);
  let finished = $state('');
  /** Whoever reads the lesson now, for a report (FO-19). */
  let reader = $state<{ id: string; token: string } | null>(null);
  let reason = $state('');
  let note = $state('');
  let reported = $state('');
  const REASONS = ['unsafe', 'wrong', 'hurtful', 'broken', 'other'] as const;
  let pictures = $state<Record<string, string>>({});
  /** The page's own language first, when the lesson has it (FO-15); else English. */
  let chosen = $state(document.documentElement.lang || 'en');

  const lesson = $derived(state.kind === 'lesson' ? state.lesson : null);
  const shown = $derived(lesson ? inLanguage(lesson, chosen) : null);
  const front = $derived(shown?.front ?? {});
  const lessonLang = $derived(shown?.lang ?? 'en');
  const choices = $derived(
    lesson?.translations?.length ? ['en', ...lesson.translations.map((tr) => tr.lang)] : []
  );
  const native = (code: string) => languages.languages.find((l) => l.code === code)?.native ?? code;
  const parts = $derived(
    (Array.isArray(front['parts']) ? front['parts'] : []) as {
      item: string;
      qty: number;
      substitute?: string;
    }[]
  );
  const safety = $derived(
    (front['safety'] ?? { adult_help: false, notes: [] }) as {
      adult_help: boolean;
      notes: string[];
    }
  );
  const grades = $derived(
    (Array.isArray(front['grades']) ? (front['grades'] as number[]) : [])
      .map((g) => (g === 0 ? 'R' : String(g)))
      .join('–')
  );
  const html = $derived(shown ? renderMarkdown(shown.body, pictures) : '');

  /** The adult's session; offline, the saved one (only its id is needed to find the copy). */
  async function adult(): Promise<{ id: string; token: string } | null> {
    try {
      const s = await browserClient().session();
      return s ? { id: s.userId, token: s.accessToken } : null;
    } catch {
      try {
        const raw = localStorage.getItem('rfa-session');
        const s = raw ? (JSON.parse(raw) as { userId?: string; accessToken?: string }) : null;
        return s?.userId && s.accessToken ? { id: s.userId, token: s.accessToken } : null;
      } catch {
        return null;
      }
    }
  }

  onMount(() => {
    void (async () => {
      const id = new URLSearchParams(location.search).get('id') ?? '';
      if (!isFoundationLesson(id)) {
        state = { kind: 'bad_link' };
        return;
      }
      const now = currentLearner(sessionStorage, Date.now());
      const session = (await liveSessions(browserStore(), Date.now() / 1000)).find(
        (s) => s.learnerId === now
      );
      learner = session ? { id: session.learnerId, token: session.token } : null;
      const who = learner ?? (await adult());
      if (!who) {
        state = { kind: 'signed_out' };
        return;
      }
      reader = who;
      const store = browserCopies();
      state = await openLesson(id, who.id, who.token, store, fetch);
      if (state.kind === 'lesson') pictures = await pictureSources(state.pictures);
      if (state.kind === 'lesson' && !state.offline) {
        // Copies this member may no longer open leave the phone (FO-13).
        void prune(who.id, who.token, store, fetch);
      }
    })();
  });

  /** Report a problem (FO-19): to the foundation's admin and to Robots For All. */
  async function report(e: SubmitEvent, l: StoredLesson) {
    e.preventDefault();
    if (!reader || !reason) return;
    try {
      const res = await fetch('/db/rest/v1/rpc/report_foundation_lesson', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${reader.token}`,
          'content-type': 'application/json'
        },
        // A learner's report carries a reason only (we keep no words of a child's own).
        body: JSON.stringify({
          p_lesson: l.id,
          p_reason: reason,
          p_note: learner ? null : note.trim() || null
        })
      });
      reported = t(res.ok ? 'foundation_lesson_report_sent' : 'account_error');
      if (res.ok) {
        reason = '';
        note = '';
      }
    } catch {
      reported = t('foundation_lesson_report_offline');
    }
  }

  async function finish(l: StoredLesson) {
    if (!learner) return;
    try {
      const res = await fetch('/db/rest/v1/rpc/finish_foundation_lesson', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${learner.token}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ p_lesson: l.id })
      });
      finished = t(res.ok ? 'foundation_lesson_finished_done' : 'account_error');
    } catch {
      finished = t('foundation_lesson_finished_offline');
    }
  }
</script>

{#if state.kind === 'loading'}
  <p>{t('foundation_lesson_loading')}</p>
{:else if state.kind === 'bad_link' || state.kind === 'not_found'}
  <h1>{t('foundation_lesson_page_title')}</h1>
  <p>{t('foundation_lesson_not_found')}</p>
{:else if state.kind === 'signed_out'}
  <h1>{t('foundation_lesson_page_title')}</h1>
  <p>{t('foundation_lesson_signin')}</p>
  <p class="actions">
    <a class="button" href="/class/">{t('foundation_lesson_signin_learner')}</a>
    <a class="button" href="/account/">{t('foundation_lesson_signin_adult')}</a>
  </p>
{:else if state.kind === 'offline'}
  <h1>{t('foundation_lesson_page_title')}</h1>
  <p>{t('foundation_lesson_offline_none')}</p>
{:else if lesson}
  <article class="flesson">
    {#if choices.length}
      <div class="actions noprint" role="group" aria-label={t('foundation_lesson_read_in')}>
        {#each choices as code (code)}
          <button
            type="button"
            class="button"
            lang={code}
            aria-pressed={(shown?.lang ?? 'en') === code}
            onclick={() => (chosen = code)}
          >
            {native(code)}
          </button>
        {/each}
      </div>
    {/if}
    <h1 lang={lessonLang}>{String(front['title'] ?? '')}</h1>
    {#if shown?.stale}<p class="by">{t('foundation_lesson_stale_note')}</p>{/if}
    <p class="by">{fill(t('foundation_lesson_by'), { foundation: lesson.foundation })}</p>
    <p>
      {fill(t('foundation_lesson_meta'), {
        grades,
        minutes: Number(front['duration_minutes'] ?? 0)
      })}
    </p>
    {#if state.kind === 'lesson' && state.offline}
      <p role="status">{t('foundation_lesson_offline_copy')}</p>
    {/if}
    {#if parts.length}
      <h2>{t('foundation_lesson_you_need')}</h2>
      <ul>
        {#each parts as p, i (i)}
          <li lang={lessonLang}>{p.qty} × {p.item}{p.substitute ? ` (${p.substitute})` : ''}</li>
        {/each}
      </ul>
    {/if}
    <h2>{t('foundation_lesson_safety_title')}</h2>
    <ul>
      {#if safety.adult_help}<li><strong>{t('foundation_lesson_adult_needed')}</strong></li>{/if}
      {#each safety.notes as n, i (i)}<li lang={lessonLang}>{n}</li>{/each}
    </ul>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- escaped by our own renderer (markdown.ts) -->
    <div lang={lessonLang}>{@html html}</div>
    <p class="actions noprint">
      {#if learner}
        <button type="button" class="button" onclick={() => finish(lesson)}>
          {t('foundation_lesson_finished')}
        </button>
      {/if}
      <button type="button" class="button" onclick={() => window.print()}>
        {t('foundation_lesson_print')}
      </button>
    </p>
    {#if finished}<p role="status">{finished}</p>{/if}
    <details class="report noprint">
      <summary>{t('foundation_lesson_report')}</summary>
      <form onsubmit={(e) => report(e, lesson)}>
        <fieldset>
          <legend>{t('foundation_lesson_report_what')}</legend>
          {#each REASONS as r (r)}
            <label class="choice">
              <input type="radio" name="reason" value={r} bind:group={reason} required />
              {t(`foundation_lesson_report_reason_${r}`)}
            </label>
          {/each}
        </fieldset>
        {#if !learner}
          <label class="note">
            {t('foundation_lesson_report_note')}
            <textarea bind:value={note} maxlength="500" rows="3"></textarea>
          </label>
        {/if}
        <p class="by">{t('foundation_lesson_report_who')}</p>
        <button type="submit" class="button">{t('foundation_lesson_report_send')}</button>
      </form>
      {#if reported}<p role="status">{reported}</p>{/if}
    </details>
  </article>
{/if}

<style>
  .flesson {
    overflow-wrap: anywhere;
  }
  .by {
    color: var(--color-muted);
  }
  .flesson :global(figure) {
    margin: var(--space-3) 0;
  }
  .flesson :global(figure img) {
    display: block;
    max-width: 100%;
    height: auto;
    border: 1px solid var(--color-border);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .actions :global(.button) {
    min-height: 44px;
  }
  .report {
    margin-top: var(--space-3);
  }
  .report summary {
    min-height: 44px;
    display: flex;
    align-items: center;
    cursor: pointer;
  }
  .report fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  .report .choice {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  .report .note {
    display: grid;
    gap: var(--space-1);
    margin-block: var(--space-2);
  }
  .report textarea {
    font: inherit;
    max-width: 100%;
    padding: 0.6rem;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  [aria-pressed='true'] {
    outline: 3px solid var(--color-focus);
  }
  @media print {
    .noprint {
      display: none;
    }
  }
</style>
