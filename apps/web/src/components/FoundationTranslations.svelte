<script lang="ts">
  // Translations of a foundation's own lesson (foundations FO-c4b; FO-15; ADR-0028): a content
  // editor translates the words and the lesson text into one of the site's languages, checked by
  // the lesson store against the English; a content checker who is not the last editor signs it
  // off. A translation whose English changed since shows as out of date.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import languages from '../../../../content/i18n/languages.json';
  import {
    englishWords,
    type TranslationForm,
    translationFormFrom,
    wordsFrom
  } from '../foundation/lesson-form';

  interface Lesson {
    id: string;
    front: Record<string, unknown>;
    body: string;
    checked_hash: string;
  }
  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    org: string;
    lesson: Lesson;
    canEdit: boolean;
    canSign: boolean;
  }
  let { client, labels, org, lesson, canEdit, canSign }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  interface Stored {
    lang: string;
    words: Record<string, unknown>;
    body: string;
    status: 'draft' | 'published';
    checked_hash: string;
    translated_from: string;
  }

  const LANGS = languages.languages.filter((l) => l.code !== 'en');
  const langName = (code: string) => LANGS.find((l) => l.code === code)?.native ?? code;

  let list = $state<Stored[]>([]);
  let editing = $state<string | null>(null);
  let lang = $state('');
  let form = $state<TranslationForm>(translationFormFrom());
  let body = $state('');
  let problems = $state<string[]>([]);
  let busy = $state(false);
  let message = $state('');

  const english = $derived(englishWords(lesson.front));
  const free = $derived(LANGS.filter((l) => !list.some((s) => s.lang === l.code)));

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
    list = await client.select<Stored>(
      'foundation_lesson_translations',
      'lang,words,body,status,checked_hash,translated_from',
      `lesson_id=eq.${lesson.id}&order=lang`
    );
  }

  onMount(() => void run(load));

  function edit(s: Stored | null) {
    editing = s?.lang ?? 'new';
    lang = s?.lang ?? free[0]?.code ?? '';
    form = translationFormFrom(s?.words);
    body = s?.body ?? lesson.body;
    problems = [];
  }

  const send = (checkOnly: boolean) =>
    run(
      async () => {
        const r = await client.lessonStore('translate', {
          org,
          lesson: lesson.id,
          lang,
          words: wordsFrom(form),
          body,
          check_only: checkOnly
        });
        problems = r.problems;
        if (r.problems.length || checkOnly) return;
        editing = null;
        await load();
      },
      checkOnly ? '' : t('foundation_translation_saved')
    );

  const signOff = (s: Stored) =>
    run(async () => {
      await client.rpc('sign_off_foundation_translation', {
        p_lesson: lesson.id,
        p_lang: s.lang,
        p_hash: s.checked_hash
      });
      await load();
    }, t('foundation_translation_published'));

  const takeBack = (s: Stored) =>
    run(async () => {
      await client.rpc('unpublish_foundation_translation', { p_lesson: lesson.id, p_lang: s.lang });
      await load();
    }, t('foundation_lesson_taken_back'));

  const remove = (s: Stored) => {
    if (!confirm(t('foundation_translation_remove_confirm'))) return;
    void run(async () => {
      await client.rpc('remove_foundation_translation', { p_lesson: lesson.id, p_lang: s.lang });
      await load();
    }, t('foundation_translation_removed'));
  };
</script>

<h4 id="fl-translations">{t('foundation_translations')}</h4>
{#if list.length === 0}<p class="hint">{t('foundation_translations_none')}</p>{/if}
<ul class="tlist">
  {#each list as s (s.lang)}
    <li>
      <span lang={s.lang}>{langName(s.lang)}</span>
      <span class="tag">
        {t(`foundation_lesson_status_${s.status}`)}
      </span>
      {#if s.translated_from !== lesson.checked_hash}
        <span class="tag">{t('foundation_translation_stale')}</span>
      {/if}
      {#if canEdit}
        <button type="button" class="button" disabled={busy} onclick={() => edit(s)}>
          {fill(t('foundation_translation_edit'), { lang: langName(s.lang) })}
        </button>
      {/if}
      {#if canSign && s.status === 'draft'}
        <button type="button" class="button" disabled={busy} onclick={() => signOff(s)}>
          {t('foundation_lesson_sign_off')}
        </button>
      {/if}
      {#if canSign && s.status === 'published'}
        <button type="button" class="button" disabled={busy} onclick={() => takeBack(s)}>
          {t('foundation_lesson_take_back')}
        </button>
      {/if}
      {#if canEdit}
        <button
          type="button"
          class="button"
          disabled={busy}
          aria-label={fill(t('foundation_translation_remove'), { lang: langName(s.lang) })}
          onclick={() => remove(s)}
        >
          {t('foundation_lesson_picture_remove_button')}
        </button>
      {/if}
    </li>
  {/each}
</ul>
{#if canEdit && editing === null && free.length}
  <button type="button" class="button" disabled={busy} onclick={() => edit(null)}>
    {t('foundation_translation_new')}
  </button>
{/if}

{#if editing !== null}
  <form
    class="editor"
    onsubmit={(e) => {
      e.preventDefault();
      void send(false);
    }}
  >
    <label for="ft-lang">{t('foundation_translation_lang')}</label>
    <select id="ft-lang" bind:value={lang} disabled={editing !== 'new'}>
      {#each editing === 'new' ? free : LANGS.filter((l) => l.code === lang) as l (l.code)}
        <option value={l.code}>{l.native}</option>
      {/each}
    </select>
    <p class="hint">{t('foundation_translation_about')}</p>
    {#each [['title', 'foundation_lesson_title', 1], ['history', 'foundation_lesson_history', 2], ['outcomes', 'foundation_lesson_outcomes', 3], ['concepts', 'foundation_lesson_concepts', 1], ['parts', 'foundation_translation_parts', 3], ['safety', 'foundation_lesson_safety', 3], ['assessment', 'foundation_lesson_assessment', 4], ['homeQuestion', 'foundation_lesson_home_question', 1]] as const as [key, label, rows] (key)}
      {#if key !== 'homeQuestion' || english.homeQuestion}
        <label for={`ft-${key}`}>{t(label)}</label>
        <p class="hint english" id={`ft-${key}-en`} lang="en">
          {fill(t('foundation_translation_english'), { words: english[key] })}
        </p>
        {#if rows === 1}
          <input id={`ft-${key}`} {lang} aria-describedby={`ft-${key}-en`} bind:value={form[key]} />
        {:else}
          <textarea
            id={`ft-${key}`}
            {lang}
            {rows}
            aria-describedby={`ft-${key}-en`}
            bind:value={form[key]}></textarea>
        {/if}
      {/if}
    {/each}
    <label for="ft-body">{t('foundation_lesson_body')}</label>
    <p class="hint" id="ft-body-hint">{t('foundation_translation_body_hint')}</p>
    <textarea id="ft-body" {lang} rows="14" aria-describedby="ft-body-hint" bind:value={body}
    ></textarea>
    <div class="actions">
      <button type="button" class="button" disabled={busy} onclick={() => send(true)}>
        {t('foundation_lesson_check')}
      </button>
      <button type="submit" class="button" disabled={busy}>
        {t('foundation_translation_save')}
      </button>
      <button type="button" class="button" disabled={busy} onclick={() => (editing = null)}>
        {t('foundation_translation_cancel')}
      </button>
    </div>
  </form>
  {#if problems.length}
    <div role="alert" class="problems">
      <p>{t('foundation_lesson_problems')}</p>
      <ul>
        {#each problems as p (p)}<li>{p}</li>{/each}
      </ul>
    </div>
  {/if}
{/if}
{#if message}<p role="status">{message}</p>{/if}

<style>
  .tlist li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
    margin-block: var(--space-2);
  }
  .tlist button,
  .actions button {
    min-height: 44px;
  }
  .editor {
    display: grid;
    gap: var(--space-1);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-block: var(--space-3);
  }
  .hint {
    margin: 0;
    color: var(--color-muted);
    overflow-wrap: anywhere;
  }
  .english {
    white-space: pre-line;
  }
  .tag {
    padding: 0 var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  .problems {
    border-inline-start: 4px solid var(--color-error);
    padding-inline-start: var(--space-2);
    overflow-wrap: anywhere;
  }
</style>
