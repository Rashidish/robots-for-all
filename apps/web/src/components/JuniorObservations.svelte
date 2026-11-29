<script lang="ts">
  // Recording what a teacher saw (junior spec FR-15, migration 0031): per learner (nickname only)
  // and CAPS code, "seen" or "not yet", and an optional 1–7 level that is the teacher's own
  // judgement. Nothing is worked out from stars, and there is no free text. Saved on the phone
  // first, sent when there is a connection.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    latestByLearner,
    localObservations,
    type Observation,
    observationId,
    sendObservations
  } from '../junior/observations';

  interface Props {
    labels: Record<string, string>;
    codes: string[];
  }
  let { labels, codes }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  type Choice = { seen: 'seen' | 'not' | ''; level: string };
  interface Last {
    learner_id: string;
    seen: boolean;
    level: number | null;
    observed_on: string;
  }

  const client = browserClient();
  const store = localObservations(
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
  let code = $state(codes[0] ?? 'C.1');
  let day = $state(today);
  let choices = $state<Record<string, Choice>>({});
  let latest = $state(new Map<string, Last>());
  let waiting = $state(0);
  let message = $state('');

  async function flush() {
    const r = await sendObservations(store, async (o) => {
      try {
        await client.rpc('record_observation', {
          p_id: o.id,
          p_class: o.class_id,
          p_learner: o.learner_id,
          p_code: o.code,
          p_seen: o.seen,
          p_level: o.level,
          p_on: o.observed_on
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
    if (!classId) return;
    try {
      const rows = await client.select<Last>(
        'junior_observations',
        'learner_id,seen,level,observed_on',
        `class_id=eq.${classId}&code=eq.${encodeURIComponent(code)}&order=observed_on.desc,received_at.desc`
      );
      latest = latestByLearner(rows);
    } catch {
      // Offline: no "last time" to show.
    }
  }

  async function chooseClass() {
    choices = {};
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
      choices = Object.fromEntries(learners.map((l) => [l.id, { seen: '', level: '' }]));
    } catch {
      message = t('teacher_obs_offline');
    }
    await loadLatest();
  }

  async function save() {
    const savedAt = new Date().toISOString();
    let n = 0;
    for (const l of learners) {
      const c = choices[l.id];
      if (!c?.seen) continue;
      const base: Omit<Observation, 'id'> = {
        class_id: classId,
        learner_id: l.id,
        code,
        seen: c.seen === 'seen',
        level: c.seen === 'seen' && c.level ? Number(c.level) : null,
        observed_on: day
      };
      store.add({ ...base, id: await observationId(base, savedAt) });
      n++;
    }
    if (n === 0) {
      message = t('teacher_obs_nothing');
      return;
    }
    choices = Object.fromEntries(learners.map((l) => [l.id, { seen: '', level: '' }]));
    await flush();
  }

  const lastText = (l: Last | undefined) =>
    l
      ? t('teacher_obs_last')
          .replace(
            '{what}',
            l.seen
              ? `${t('teacher_obs_seen')}${l.level ? ` (${l.level})` : ''}`
              : t('teacher_obs_not_yet')
          )
          .replace('{date}', l.observed_on)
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
        {t('teacher_obs_code')}
        <select bind:value={code} onchange={loadLatest}>
          {#each codes as c (c)}<option value={c}>{c}</option>{/each}
        </select>
      </label>
      <label>
        {t('teacher_checklist_date')}
        <input type="date" bind:value={day} max={today} />
      </label>
    </div>
    {#if classId}
      {#each learners as l (l.id)}
        {@const c = choices[l.id]}
        {#if c}
          <fieldset class="learner">
            <legend>{l.nickname}</legend>
            <label>
              <input type="radio" bind:group={c.seen} value="seen" />
              {t('teacher_obs_seen')}
            </label>
            <label>
              <input type="radio" bind:group={c.seen} value="not" />
              {t('teacher_obs_not_yet')}
            </label>
            <label>
              {t('teacher_obs_level')}
              <select bind:value={c.level} disabled={c.seen !== 'seen'}>
                <option value="">{t('teacher_obs_level_none')}</option>
                {#each [1, 2, 3, 4, 5, 6, 7] as n (n)}<option value={String(n)}>{n}</option>{/each}
              </select>
            </label>
            {#if latest.get(l.id)}<small class="muted">{lastText(latest.get(l.id))}</small>{/if}
          </fieldset>
        {/if}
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
  .pick label {
    display: grid;
    gap: var(--space-1);
  }
  select,
  input[type='date'] {
    min-height: 44px;
  }
  .learner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    margin: 0 0 var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  .learner label {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: 44px;
  }
  .learner small {
    flex-basis: 100%;
  }
  button.button {
    border: 0;
    font: inherit;
    cursor: pointer;
  }
</style>
