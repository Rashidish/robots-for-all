<script lang="ts">
  // Hand in a lesson's work (submissions spec §4.1, SUB-1b): the evidence checklist, the program
  // from the code editor (with its versions and run check), notes and an answer-sheet code.
  // Saved in this learner's outbox on the phone and sent with their own session when online.
  // Photos come with SUB-1c. Kept small: no Blockly, no simulator (§9: under 60 KB).
  import { onMount } from 'svelte';
  import { browserStore, currentLearner } from '../learner/sessions';
  import { codeFile, type Draft, readDraft } from '../submit/program';
  import {
    browserHandIns,
    type FileItem,
    handInId,
    type HandIn,
    type NoteItem,
    sendHandIns,
    type SheetItem
  } from '../submit/outbox';
  import { nameWarning, SHEET_CODE } from '../submit/checks';

  type Need = 'required' | 'optional' | 'off';
  interface Props {
    labels: Record<string, string>;
    lesson: string;
    evidence: { code: Need; notes: Need; answer_sheet: 'optional' | 'off'; photos: boolean };
    editorHref: string;
    signInHref: string;
  }
  let { labels, lesson, evidence, editorHref, signInHref }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const PROMPTS = ['made', 'tested', 'improved'] as const;

  let learner = $state<{ id: string; nickname: string; token: string } | null>(null);
  let others = $state<string[]>([]);
  let draft = $state<Draft | null>(null);
  let notes = $state<Record<string, string>>({ made: '', tested: '', improved: '' });
  let sheet = $state('');
  let storage = $state<{ used_bytes: number; limit_bytes: number; warn: boolean } | null>(null);
  /** Earlier hand-ins of this lesson and the teacher's latest feedback on each (§4.1 step 5). */
  let earlier = $state<
    {
      id: string;
      version: number;
      handed_in_at: string;
      late: boolean;
      status: string;
      feedback: string | null;
      comment: string | null;
    }[]
  >([]);
  let message = $state('');
  let waiting = $state(0);
  let busy = $state(false);
  let ready = $state(false);

  const local = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };
  const code = $derived(draft && evidence.code !== 'off' ? codeFile(draft) : null);
  const codeBytes = $derived(code ? new TextEncoder().encode(code).length : 0);
  const kb = (n: number) => Math.max(1, Math.round(n / 1024));
  const warnings = $derived(
    PROMPTS.flatMap((p) => (nameWarning(notes[p] ?? '', others) ? [p] : []))
  );
  const sheetOk = $derived(sheet.trim() === '' || SHEET_CODE.test(sheet.trim().toLowerCase()));
  const missing = $derived(
    [
      evidence.code === 'required' && !draft ? t('submit_need_code') : '',
      evidence.notes === 'required' && PROMPTS.every((p) => !(notes[p] ?? '').trim())
        ? t('submit_need_notes')
        : ''
    ].filter(Boolean)
  );

  async function refresh() {
    if (!learner) return;
    const box = browserHandIns();
    waiting = (await box.pending(learner.id)).length;
    if (waiting > 0 && navigator.onLine) {
      const r = await sendHandIns(box, learner.id, learner.token, fetch);
      waiting = r.left;
      if (r.signedOut) message = t('submit_sign_in_again');
      else if (r.full) message = t('submit_storage_full');
      else if (r.sent > 0) message = t('submit_sent');
    }
    try {
      const res = await fetch('/db/rest/v1/rpc/my_storage', {
        method: 'POST',
        headers: { authorization: `Bearer ${learner.token}`, 'content-type': 'application/json' },
        body: '{}'
      });
      if (res.ok) storage = ((await res.json()) as (typeof storage)[]).at(0) ?? null;
      const mine = await fetch('/db/rest/v1/rpc/my_hand_ins', {
        method: 'POST',
        headers: { authorization: `Bearer ${learner.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_lesson: lesson })
      });
      const list: unknown = mine.ok ? await mine.json() : [];
      if (Array.isArray(list)) earlier = list as typeof earlier;
    } catch {
      // Offline: storage shows next time.
    }
  }

  onMount(() => {
    draft = readDraft(local(), lesson);
    void (async () => {
      try {
        const id = currentLearner(window.sessionStorage, Date.now());
        const all = await browserStore().all();
        others = all.map((s) => s.nickname);
        const s = all.find((x) => x.learnerId === id);
        if (s && s.expiresAt * 1000 > Date.now())
          learner = { id: s.learnerId, nickname: s.nickname, token: s.token };
      } catch {
        learner = null;
      }
      ready = true;
      await refresh();
    })();
    const online = () => void refresh();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  });

  async function handIn() {
    if (!learner || busy || missing.length > 0 || !sheetOk) return;
    busy = true;
    const at = new Date().toISOString();
    const items: (NoteItem | SheetItem)[] = [
      ...PROMPTS.filter((p) => evidence.notes !== 'off' && (notes[p] ?? '').trim()).map(
        (p): NoteItem => ({ type: 'notes', prompt: p, body: (notes[p] ?? '').trim().slice(0, 500) })
      ),
      ...(evidence.answer_sheet !== 'off' && sheet.trim()
        ? [{ type: 'answer_sheet' as const, sheet_code: sheet.trim().toLowerCase() }]
        : [])
    ];
    const files: FileItem[] =
      code && draft
        ? [
            {
              type: 'code',
              position: 8,
              text: code,
              meta: {
                source: 'editor',
                ...(draft.ran ? { runs: draft.ran.ok } : {}),
                captured_at: new Date(draft.savedAt).toISOString()
              }
            }
          ]
        : [];
    if (items.length + files.length === 0) {
      busy = false;
      return;
    }
    const h: HandIn = {
      id: await handInId(learner.id, lesson, at),
      learner_id: learner.id,
      lesson,
      recorded_at: at,
      items,
      files,
      textSent: false,
      filesSent: []
    };
    await browserHandIns().put(h);
    message = t('submit_saved');
    notes = { made: '', tested: '', improved: '' };
    sheet = '';
    busy = false;
    await refresh();
  }
</script>

<div class="hand-in">
  {#if !ready}
    <p>{t('submit_loading')}</p>
  {:else if !learner}
    <p>{t('submit_sign_in')}</p>
    <p><a href={signInHref}>{t('submit_sign_in_link')}</a></p>
  {:else}
    <p class="who">{t('submit_as').replace('{name}', learner.nickname)}</p>

    <h2>{t('submit_checklist')}</h2>
    <ul class="checklist">
      {#if evidence.code !== 'off'}
        <li>{t('submit_code')} · {t(`submit_${evidence.code}`)}</li>
      {/if}
      {#if evidence.photos}
        <li>{t('submit_photos')} · {t('submit_photos_later')}</li>
      {/if}
      {#if evidence.notes !== 'off'}
        <li>{t('submit_notes')} · {t(`submit_${evidence.notes}`)}</li>
      {/if}
      {#if evidence.answer_sheet !== 'off'}
        <li>{t('submit_sheet')} · {t('submit_optional')}</li>
      {/if}
    </ul>

    {#if evidence.code !== 'off'}
      <section>
        <h2>{t('submit_code')}</h2>
        {#if draft}
          <p class="program">
            <strong>{draft.name}</strong> ·
            {draft.ran === null
              ? t('submit_not_run')
              : draft.ran.ok
                ? `${t('submit_runs')} ✔`
                : t('submit_does_not_run')}
            · {t('submit_versions').replace('{n}', String(draft.history.length))}
          </p>
          <p class="note">{t('submit_size').replace('{n}', String(kb(codeBytes)))}</p>
        {:else}
          <p>{t('submit_no_program')}</p>
        {/if}
        <p><a href={editorHref}>{t('submit_open_editor')}</a></p>
      </section>
    {/if}

    {#if evidence.notes !== 'off'}
      <section>
        <h2>{t('submit_notes')}</h2>
        {#each PROMPTS as p (p)}
          <label class="prompt">
            <span>{t(`submit_prompt_${p}`)}</span>
            <textarea bind:value={notes[p]} maxlength="500" rows="3"></textarea>
          </label>
          {#if warnings.includes(p)}
            <p class="warn" role="note">{t('submit_name_warning')}</p>
          {/if}
        {/each}
        <p class="note">{t('submit_voice_typing')}</p>
      </section>
    {/if}

    {#if evidence.answer_sheet !== 'off'}
      <section>
        <label class="prompt">
          <span>{t('submit_sheet_code')}</span>
          <input type="text" bind:value={sheet} maxlength="24" autocomplete="off" />
        </label>
        {#if !sheetOk}
          <p class="warn" role="alert">{t('submit_sheet_bad')}</p>
        {/if}
      </section>
    {/if}

    {#if missing.length > 0}
      <ul class="missing">
        {#each missing as m (m)}
          <li>{m}</li>
        {/each}
      </ul>
    {/if}
    <button
      type="button"
      class="primary"
      onclick={handIn}
      disabled={busy || missing.length > 0 || !sheetOk}
    >
      {t('submit_hand_in')}
    </button>

    {#if message}
      <p class="status" role="status">{message}</p>
    {/if}
    {#if waiting > 0}
      <p class="note">{t('submit_waiting').replace('{n}', String(waiting))}</p>
    {/if}
    {#if earlier.length > 0}
      <section class="part">
        <h2>{t('submit_history')}</h2>
        <ul class="earlier">
          {#each earlier as e (e.id)}
            <li>
              {t('submit_version').replace('{n}', String(e.version))} · {new Date(
                e.handed_in_at
              ).toLocaleDateString()} · {t(`submit_status_${e.status}`)}
              {#if e.feedback}
                <br />{t('submit_feedback').replace(
                  '{fb}',
                  t(`submit_fb_${e.feedback}`) + (e.comment ? `: ${e.comment}` : '')
                )}
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}
    {#if storage}
      <p class:warn={storage.warn} class="note">
        {t('submit_storage')
          .replace('{used}', String(Math.round(storage.used_bytes / 1048576)))
          .replace('{limit}', String(Math.round(storage.limit_bytes / 1048576)))}
      </p>
    {/if}
  {/if}
</div>

<style>
  .hand-in {
    display: grid;
    gap: var(--space-3);
    max-inline-size: 40rem;
  }
  h2 {
    font-size: 1.125rem;
    margin: var(--space-3) 0 var(--space-1);
  }
  .checklist,
  .missing {
    margin: 0;
    padding-inline-start: 1.25rem;
  }
  .prompt {
    display: grid;
    gap: var(--space-1);
    margin-block: var(--space-2);
  }
  textarea,
  input {
    font: inherit;
    inline-size: 100%;
    min-block-size: 2.75rem;
  }
  .note {
    font-size: 0.875rem;
    margin: 0;
  }
  .warn {
    color: var(--color-warning-text, #8a4b00);
  }
  button {
    min-block-size: 2.75rem;
    justify-self: start;
  }
  .earlier {
    padding-inline-start: 1.2rem;
    overflow-wrap: anywhere;
  }
</style>
