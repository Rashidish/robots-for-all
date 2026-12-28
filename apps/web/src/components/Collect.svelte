<script lang="ts">
  // Collect mode (submissions spec §4.2, FR-S8, SUB-2b): the one-phone classroom. A class's
  // teacher or coach picks a lesson, then for each learner (or team) picks them from the class
  // list or scans the QR on their printed Learner ID, photographs the build (faces blurred on the
  // phone, as for learners), attaches the program from this phone's editor if there is one, ticks
  // "built and working" and taps Next learner. Everything waits in the teacher's outbox on the
  // phone and is sent with the teacher's session when there is a connection. The class list is
  // kept on the phone so it works offline after one visit. No names: nicknames only.
  // A school task (SUB-3b3, with formal assessment on): the class's open tasks are offered next to
  // the lessons; only the learners the task is for, no more photos than it asks for, the program
  // only where it asks for one, and the hand-in goes to collect_task against the allocation.
  import { onMount } from 'svelte';
  import { browserClient } from '../account/client';
  import {
    type FileItem,
    type HandIn,
    browserHandIns,
    handInId,
    onMobileData,
    sendHandIns
  } from '../submit/outbox';
  import { codeFile, readDraft } from '../submit/program';
  import { canScan, normaliseLearnerId, readLearnerIdFrom } from '../submit/collect';
  import type { ClassTask } from '../account/allocation';

  interface Lesson {
    id: string;
    title: string;
    shots: { id: string; label: string }[];
  }
  interface Props {
    labels: Record<string, string>;
    lessons: Lesson[];
    classParam: string;
    /** School tasks too (the formal_assessment switch). */
    formal?: boolean;
  }
  let { labels, lessons, classParam, formal = false }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Learner {
    learner_id: string;
    nickname: string;
    learner_code: string;
  }
  interface Taken {
    bytes: Uint8Array;
    faceCheck: 'passed' | 'blurred' | 'off';
    faces: number;
    label: string;
    shot: string | null;
    url: string;
    at: string;
  }

  const client = browserClient();
  const store = browserHandIns();
  const local = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };
  const remember = (key: string, value: unknown) => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Private window: works online only.
    }
  };
  const recall = <T,>(key: string): T | null => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  };

  let phase = $state<'loading' | 'signed-out' | 'ready'>('loading');
  let adultId = $state('');
  let classes = $state<{ id: string; name: string }[]>([]);
  let classId = $state('');
  let roster = $state<Learner[]>([]);
  /** A lesson id, or task:<allocation> for a school task. */
  let choice = $state('');
  type OpenTask = ClassTask & { allocation_id: string; lesson_id: string | null };
  let tasks = $state<OpenTask[]>([]);
  const task = $derived(
    choice.startsWith('task:')
      ? (tasks.find((x) => `task:${x.allocation_id}` === choice) ?? null)
      : null
  );
  const lessonId = $derived(task ? (task.lesson_id ?? '') : choice);
  /** Is the learner one the task is for? Every learner for a lesson. */
  const forTask = (id: string) =>
    !task ||
    (task.mode === 'individual'
      ? task.learners === null || task.learners.includes(id)
      : (task.groups ?? []).some((g) => g.includes(id)));
  const shown = $derived(roster.filter((l) => forTask(l.learner_id)));
  let chosen = $state<string[]>([]);
  let typed = $state('');
  let photos = $state<Taken[]>([]);
  let attachProgram = $state(false);
  let built = $state(false);
  let faceBlur = $state(true);
  let checking = $state(false);
  let busy = $state(false);
  let waiting = $state(0);
  let refused = $state('');
  let message = $state('');
  let error = $state('');
  let scanner = $state(false);

  const lesson = $derived(lessons.find((l) => l.id === lessonId) ?? null);
  const draft = $derived(lessonId ? readDraft(local(), lessonId) : null);
  const nick = (id: string) => roster.find((l) => l.learner_id === id)?.nickname ?? '?';
  const MAX_PHOTOS = $derived(task ? (task.evidence.photos?.max ?? 0) : 3);
  const programAsked = $derived(!task || task.evidence.code !== 'off');
  const nextShot = $derived(
    lesson?.shots[photos.length] ?? { id: '', label: t('collect_photo_build') }
  );
  const canSave = $derived(
    chosen.length > 0 &&
      !!choice &&
      (photos.length > 0 || built || (attachProgram && programAsked && !!draft))
  );

  async function flush() {
    if (!adultId) return;
    try {
      const s = await client.session();
      if (!s) {
        message = t('collect_sign_in_again');
        return;
      }
      if (navigator.onLine) {
        const r = await sendHandIns(store, adultId, s.accessToken, fetch, onMobileData());
        if (r.signedOut) message = t('collect_sign_in_again');
        else if (r.full)
          message = t(r.full === 'school' ? 'collect_school_storage_full' : 'collect_storage_full');
        else if (r.sent > 0) message = t('collect_sent').replace('{n}', String(r.sent));
      }
    } catch {
      // Offline: sent later.
    }
    const left = await store.pending(adultId);
    waiting = left.length;
    // A school task the database refused (the due date has passed, or it was authenticated).
    refused = left.find((h) => h.refused)?.refused ?? '';
  }

  async function loadRoster() {
    chosen = [];
    if (!classId) return;
    remember('rfa-collect-class', classId);
    roster = recall<Learner[]>(`rfa-collect-roster-${classId}`) ?? [];
    try {
      roster = await client.rpc<Learner[]>('class_learner_ids', { p_class: classId });
      remember(`rfa-collect-roster-${classId}`, roster);
    } catch {
      if (roster.length === 0) error = t('collect_offline_roster');
    }
    if (formal) {
      tasks = recall<OpenTask[]>(`rfa-collect-tasks-${classId}`) ?? [];
      try {
        const all = await client.rpc<ClassTask[]>('class_formal_tasks', { p_class: classId });
        tasks = all.filter((x): x is OpenTask => x.is_open && x.allocation_id !== null);
        remember(`rfa-collect-tasks-${classId}`, tasks);
      } catch {
        // Offline: the tasks from last time.
      }
      if (choice.startsWith('task:') && !task) choice = '';
    }
  }

  function toggle(id: string) {
    chosen = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id].slice(0, 6);
  }

  function addById(raw: string) {
    error = '';
    const code = normaliseLearnerId(raw);
    const found = code ? shown.find((l) => l.learner_code === code) : undefined;
    if (!found) {
      error = t('collect_id_not_found');
      return;
    }
    if (!chosen.includes(found.learner_id)) toggle(found.learner_id);
    typed = '';
  }

  async function scan(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    error = '';
    const code = await readLearnerIdFrom(file).catch(() => null);
    if (code) addById(code);
    else error = t('collect_scan_failed');
  }

  const dataUrl = (bytes: Uint8Array, type: string) =>
    new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(new Error('no thumbnail'));
      r.readAsDataURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
    });

  async function addPhoto(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file || checking || photos.length >= MAX_PHOTOS) return;
    checking = true;
    error = '';
    try {
      const { preparePhoto } = await import('../submit/photo');
      let find = null;
      if (faceBlur) {
        try {
          find = await (await import('../submit/faces')).loadFaceFinder();
        } catch {
          error = t('submit_photo_offline');
          return;
        }
      }
      const made = await preparePhoto(file, find);
      photos = [
        ...photos,
        {
          bytes: made.bytes,
          faceCheck: made.faceCheck,
          faces: made.faces,
          label: nextShot.label,
          shot: nextShot.id || null,
          url: await dataUrl(made.bytes, made.type),
          at: new Date().toISOString()
        }
      ];
    } catch {
      error = t('submit_photo_failed');
    } finally {
      checking = false;
    }
  }

  async function next() {
    if (!canSave || busy) return;
    busy = true;
    error = '';
    const at = new Date().toISOString();
    const files: FileItem[] = [];
    if (attachProgram && programAsked && draft)
      files.push({
        type: 'code',
        position: 8,
        text: codeFile(draft),
        meta: {
          source: 'collect',
          ...(draft.ran ? { runs: draft.ran.ok } : {}),
          captured_at: new Date(draft.savedAt).toISOString()
        }
      });
    photos.forEach((p, i) =>
      files.push({
        type: 'photo',
        position: 9 + i,
        bytes: p.bytes,
        meta: {
          source: 'collect',
          face_check: p.faceCheck,
          ...(p.shot ? { shot: p.shot } : {}),
          description: p.label.slice(0, 120),
          captured_at: p.at
        }
      })
    );
    const h: HandIn = {
      id: await handInId(
        `${adultId}|${chosen.join(',')}`,
        task ? `task:${task.allocation_id}` : lessonId,
        at
      ),
      learner_id: adultId,
      ...(task ? { allocation: task.allocation_id } : {}),
      collect: { class_id: classId, learner_ids: [...chosen], built_working: built ? true : null },
      lesson: lessonId,
      recorded_at: at,
      items: [],
      files,
      textSent: false,
      filesSent: []
    };
    await store.put(h);
    message = t('collect_saved').replace('{names}', chosen.map(nick).join(', '));
    chosen = [];
    photos = [];
    built = false;
    attachProgram = false;
    busy = false;
    await flush();
  }

  onMount(() => {
    void (async () => {
      const s = await client.session().catch(() => null);
      if (!s) {
        phase = 'signed-out';
        return;
      }
      adultId = s.userId;
      scanner = canScan();
      classes = recall<{ id: string; name: string }[]>('rfa-collect-classes') ?? [];
      try {
        classes = await client.select<{ id: string; name: string }>(
          'classes',
          'id,name',
          'order=name'
        );
        remember('rfa-collect-classes', classes);
      } catch {
        // Offline: the classes from last time.
      }
      try {
        faceBlur = (await client.rpc<boolean>('face_blur_on')) !== false;
      } catch {
        // Offline: faces are blurred.
      }
      const wanted = classParam || recall<string>('rfa-collect-class') || '';
      classId = classes.some((c) => c.id === wanted) ? wanted : (classes[0]?.id ?? '');
      phase = 'ready';
      await loadRoster();
      await flush();
    })();
    const online = () => void flush();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  });
</script>

<div class="collect">
  {#if phase === 'loading'}
    <p>{t('collect_loading')}</p>
  {:else if phase === 'signed-out'}
    <p>{t('collect_sign_in')}</p>
    <p><a href="/account/">{t('collect_sign_in_link')}</a></p>
  {:else if classes.length === 0}
    <p>{t('collect_no_classes')}</p>
  {:else}
    {#if message}
      <p class="notice" role="status">{message}</p>
    {/if}
    {#if waiting > 0}
      <p class="muted">{t('collect_waiting').replace('{n}', String(waiting))}</p>
    {/if}
    {#if refused}
      <p class="error" role="alert">{t('collect_task_refused').replace('{why}', refused)}</p>
    {/if}
    {#if error}
      <p class="error" role="alert">{error}</p>
    {/if}

    <label class="field">
      <span>{t('collect_class')}</span>
      <select bind:value={classId} onchange={loadRoster}>
        {#each classes as c (c.id)}
          <option value={c.id}>{c.name}</option>
        {/each}
      </select>
    </label>
    <label class="field">
      <span>{tasks.length > 0 ? t('collect_lesson_or_task') : t('collect_lesson')}</span>
      <select bind:value={choice} onchange={() => (chosen = [])}>
        <option value="">{t('collect_pick_lesson')}</option>
        {#if tasks.length > 0}
          <optgroup label={t('collect_school_tasks')}>
            {#each tasks as x (x.allocation_id)}
              <option value={`task:${x.allocation_id}`}>{x.title}</option>
            {/each}
          </optgroup>
          <optgroup label={t('collect_lessons')}>
            {#each lessons as l (l.id)}
              <option value={l.id}>{l.title}</option>
            {/each}
          </optgroup>
        {:else}
          {#each lessons as l (l.id)}
            <option value={l.id}>{l.title}</option>
          {/each}
        {/if}
      </select>
    </label>

    {#if task}
      <p class="muted">
        {t('collect_task_due').replace('{date}', new Date(task.due_at ?? '').toLocaleDateString())}
      </p>
    {/if}
    {#if choice}
      <h2>{t('collect_who')}</h2>
      <p class="muted">{t('collect_who_help')}</p>
      <div class="scan">
        {#if scanner}
          <label class="button">
            {t('collect_scan')}
            <input
              class="visually-hidden"
              type="file"
              accept="image/*"
              capture="environment"
              onchange={(e) => scan(e.currentTarget)}
            />
          </label>
        {/if}
        <form
          class="typed"
          onsubmit={(e) => {
            e.preventDefault();
            addById(typed);
          }}
        >
          <label>
            <span>{t('collect_type_id')}</span>
            <input
              type="text"
              bind:value={typed}
              autocapitalize="characters"
              autocomplete="off"
              placeholder="RFA-XXXX-XXXX-X"
            />
          </label>
          <button type="submit">{t('collect_add')}</button>
        </form>
      </div>
      <ul class="roster">
        {#each shown as l (l.learner_id)}
          <li>
            <label>
              <input
                type="checkbox"
                checked={chosen.includes(l.learner_id)}
                onchange={() => toggle(l.learner_id)}
              />
              {l.nickname}
            </label>
          </li>
        {/each}
      </ul>
      {#if chosen.length > 1}
        <p>{t('collect_team').replace('{names}', chosen.map(nick).join(', '))}</p>
      {/if}

      {#if chosen.length > 0}
        <h2>{t('collect_evidence')}</h2>
        <p class="reminder">{t('submit_photos_reminder')}</p>
        <ul class="photos">
          {#each photos as p, i (i)}
            <li>
              <img
                src={p.url}
                alt={t('submit_photo_alt').replace('{shot}', p.label)}
                width="120"
                height="90"
              />
              <span>
                {p.faceCheck === 'off'
                  ? t('submit_photo_not_checked')
                  : p.faces > 0
                    ? t('submit_photo_blurred').replace('{n}', String(p.faces))
                    : t('submit_photo_no_faces')}
              </span>
              <button
                type="button"
                class="plain"
                onclick={() => (photos = photos.filter((_, j) => j !== i))}
              >
                {t('submit_photo_remove')}
              </button>
            </li>
          {/each}
        </ul>
        {#if checking}
          <p>{t('submit_photo_checking')}</p>
        {:else if photos.length < MAX_PHOTOS}
          <label class="button">
            {t('collect_take_photo').replace('{shot}', nextShot.label)}
            <input
              class="visually-hidden"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onchange={(e) => addPhoto(e.currentTarget)}
            />
          </label>
        {/if}
        {#if draft && programAsked}
          <label class="check">
            <input type="checkbox" bind:checked={attachProgram} />
            {t('collect_attach_program').replace('{name}', draft.name)}
          </label>
        {/if}
        <label class="check">
          <input type="checkbox" bind:checked={built} />
          {t('collect_built')}
        </label>
        <button type="button" class="next" disabled={!canSave || busy || checking} onclick={next}>
          {t('collect_next')}
        </button>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .collect {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
  }
  .field {
    display: grid;
    gap: var(--space-1);
  }
  select,
  input[type='text'] {
    font: inherit;
    min-block-size: 2.75rem;
    inline-size: 100%;
    min-inline-size: 0;
  }
  .scan,
  .typed {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: end;
  }
  .typed label {
    flex: 1 1 12rem;
    display: grid;
    gap: var(--space-1);
  }
  .roster,
  .photos {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: var(--space-1);
  }
  .roster label,
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-block-size: 2.75rem;
  }
  .roster input,
  .check input {
    inline-size: 1.5rem;
    block-size: 1.5rem;
  }
  .photos li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .photos img {
    border-radius: 4px;
    object-fit: cover;
  }
  .button,
  .next,
  .typed button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-block-size: 2.75rem;
    padding-inline: var(--space-3);
    border: 2px solid currentColor;
    border-radius: 6px;
    cursor: pointer;
    font: inherit;
  }
  .button:focus-within {
    outline: 3px solid var(--color-focus);
    outline-offset: 2px;
  }
  .reminder {
    font-weight: bold;
  }
  .visually-hidden {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
