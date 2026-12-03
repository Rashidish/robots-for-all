<script lang="ts">
  // The Junior picture check (impact reporting IR-5b, migration 0042): the teacher runs a Junior
  // lesson's check missions with the class before the lesson and after it, then records here how
  // many each learner got right (nicknames only). Saved on the phone first, sent when online.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { sendObservations } from '../junior/observations';
  import {
    type JuniorCheck,
    juniorCheckId,
    latestScores,
    localJuniorChecks
  } from '../junior/junior-checks';

  interface CheckLesson {
    id: string;
    title: string;
    total: number;
  }
  interface Props {
    labels: Record<string, string>;
    lessons: CheckLesson[];
  }
  let { labels, lessons }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  const client = browserClient();
  const store = localJuniorChecks(
    (() => {
      try {
        return window.localStorage;
      } catch {
        return null;
      }
    })()
  );
  const today = new Date().toISOString().slice(0, 10);

  let phase = $state<'loading' | 'signed-out' | 'ready'>('loading');
  let classes = $state<{ id: string; name: string }[]>([]);
  let classId = $state('');
  let learners = $state<{ id: string; nickname: string }[]>([]);
  let lessonId = $state('');
  let moment = $state<'before' | 'after'>('before');
  let day = $state(today);
  let scores = $state<Record<string, string>>({});
  let latest = $state(new Map<string, { before?: number; after?: number }>());
  let waiting = $state(0);
  let message = $state('');

  $effect.pre(() => {
    if (!lessonId && lessons[0]) lessonId = lessons[0].id;
  });
  const lesson = $derived(lessons.find((l) => l.id === lessonId));

  async function flush() {
    const r = await sendObservations(store, async (c: JuniorCheck) => {
      try {
        await client.rpc('record_junior_check', {
          p_id: c.id,
          p_class: c.class_id,
          p_learner: c.learner_id,
          p_lesson: c.lesson_id,
          p_moment: c.moment,
          p_total: c.total,
          p_score: c.score,
          p_on: c.checked_on
        });
        return 'sent';
      } catch (err) {
        if (err instanceof AccountError) return err.status === 401 ? 'signed-out' : 'refused';
        return 'offline';
      }
    });
    waiting = r.left;
    if (r.refused) message = t('teacher_obs_refused').replace('{n}', String(r.refused));
    else if (r.left) message = t('teacher_obs_waiting').replace('{n}', String(r.left));
    else if (r.sent) message = t('teacher_obs_saved');
    if (r.sent) await loadLatest();
  }

  async function loadLatest() {
    if (!classId || !lesson) return;
    try {
      const rows = await client.select<{
        learner_id: string;
        moment: string;
        score: number;
        total: number;
      }>(
        'junior_checks',
        'learner_id,moment,score,total',
        `class_id=eq.${classId}&lesson_id=eq.${encodeURIComponent(lesson.id)}&order=received_at.desc`
      );
      latest = latestScores(rows, lesson.total);
    } catch {
      // Offline: no earlier scores to show.
    }
  }

  async function chooseClass() {
    scores = {};
    learners = [];
    latest = new Map();
    if (!classId) return;
    try {
      const rows = await client.select<{
        learner_id: string;
        learners: { nickname: string } | null;
      }>('class_learners', 'learner_id,learners(nickname)', `class_id=eq.${classId}`);
      learners = rows
        .map((r) => ({ id: r.learner_id, nickname: r.learners?.nickname ?? '' }))
        .sort((a, b) => a.nickname.localeCompare(b.nickname));
    } catch {
      message = t('teacher_obs_offline');
    }
    await loadLatest();
  }

  async function chooseLesson() {
    scores = {};
    latest = new Map();
    await loadLatest();
  }

  async function save() {
    if (!lesson) return;
    const savedAt = new Date().toISOString();
    let n = 0;
    for (const l of learners) {
      const s = scores[l.id];
      if (s === undefined || s === '') continue;
      const base: Omit<JuniorCheck, 'id'> = {
        class_id: classId,
        learner_id: l.id,
        lesson_id: lesson.id,
        moment,
        total: lesson.total,
        score: Number(s),
        checked_on: day
      };
      store.add({ ...base, id: await juniorCheckId(base, savedAt) });
      n++;
    }
    if (n === 0) {
      message = t('teacher_jcheck_nothing');
      return;
    }
    scores = {};
    await flush();
  }

  const lastText = (s: { before?: number; after?: number } | undefined) =>
    s
      ? [
          s.before === undefined ? '' : `${t('teacher_jcheck_before')}: ${s.before}`,
          s.after === undefined ? '' : `${t('teacher_jcheck_after')}: ${s.after}`
        ]
          .filter(Boolean)
          .join(' · ')
      : '';

  onMount(() => {
    void (async () => {
      if (!(await client.session())) {
        phase = 'signed-out';
        return;
      }
      try {
        classes = await client.select<{ id: string; name: string }>(
          'classes',
          'id,name',
          'order=name'
        );
      } catch {
        message = t('teacher_obs_offline');
      }
      phase = 'ready';
      waiting = store.pending().length;
      await flush();
    })();
    const online = () => void flush();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  });
</script>

{#if phase === 'loading'}
  <p>{t('teacher_obs_loading')}</p>
{:else if phase === 'signed-out'}
  <p>
    {t('teacher_obs_sign_in')}
    <a href="/account/">{t('teacher_obs_account')}</a>
  </p>
{:else}
  {#if classes.length === 0}
    <p class="muted">{t('teacher_obs_no_classes')}</p>
  {:else}
    <div class="pick">
      <label>
        {t('teacher_checklist_class')}
        <select bind:value={classId} onchange={chooseClass}>
          <option value="">—</option>
          {#each classes as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
        </select>
      </label>
      <label>
        {t('teacher_jcheck_lesson')}
        <select bind:value={lessonId} onchange={chooseLesson}>
          {#each lessons as l (l.id)}<option value={l.id}>{l.title}</option>{/each}
        </select>
      </label>
      <label>
        {t('teacher_jcheck_moment')}
        <select bind:value={moment}>
          <option value="before">{t('teacher_jcheck_before')}</option>
          <option value="after">{t('teacher_jcheck_after')}</option>
        </select>
      </label>
      <label>
        {t('teacher_checklist_date')}
        <input type="date" bind:value={day} max={today} />
      </label>
    </div>
    {#if classId && lesson}
      {#each learners as l (l.id)}
        <div class="learner">
          <label>
            {l.nickname}
            <select bind:value={scores[l.id]}>
              <option value="">{t('teacher_jcheck_not_done')}</option>
              {#each Array.from({ length: lesson.total + 1 }, (_, i) => i) as n (n)}
                <option value={String(n)}>
                  {t('teacher_jcheck_score')
                    .replace('{score}', String(n))
                    .replace('{total}', String(lesson.total))}
                </option>
              {/each}
            </select>
          </label>
          {#if latest.get(l.id)}<small class="muted">{lastText(latest.get(l.id))}</small>{/if}
        </div>
      {/each}
      {#if learners.length}
        <button type="button" class="button" onclick={save}>{t('teacher_obs_save')}</button>
      {/if}
    {/if}
  {/if}
  <p role="status" aria-live="polite">{message}</p>
  {#if waiting > 0}
    <p class="muted">{t('teacher_obs_waiting').replace('{n}', String(waiting))}</p>
  {/if}
{/if}

<style>
  .pick {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin-bottom: var(--space-3);
  }
  .pick label,
  .learner label {
    display: grid;
    gap: var(--space-1);
  }
  select,
  input[type='date'] {
    min-height: 44px;
  }
  .learner {
    margin: 0 0 var(--space-2);
    padding: var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  button.button {
    border: 0;
    font: inherit;
    cursor: pointer;
  }
</style>
