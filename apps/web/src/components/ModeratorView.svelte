<script lang="ts">
  // The moderator's page outside the school (assessment ASM-6c2; FR-Q3, FR-Q5), opened from the
  // school's link (/moderate/#<secret>), no account needed. Learner IDs only. Per task: every
  // learner's mark and locked work, the school's signed moderation; the moderator gives their own
  // marks for a sample (their layer: the school's marks never change here) and signs a report with
  // their name and title. *Print the pack* prints the page (photos as shown).
  import { onMount } from 'svelte';
  import { queuePrint, sendQueue, today } from '../impact/prints';
  import { countingOn, sheetsOf } from '../impact/school-prints';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));
  const day = (iso: string | null | undefined) => (iso ?? '').slice(0, 10);

  interface Item {
    type: string;
    body: string | null;
    sheet_code: string | null;
    runs: boolean | null;
    object_key: string | null;
    description: string | null;
  }
  interface Learner {
    learner_code: string;
    status: string;
    percent: number | null;
    feedback: string | null;
    items: Item[];
  }
  interface Task {
    allocation_id: string;
    title: string;
    marks: number | null;
    grade: number | null;
    learners: Learner[];
    school_moderation: {
      outcome: string;
      report: string;
      staff_code: string;
      signed_at: string;
      sample: { learner_code: string; moderated: number; note: string | null }[] | null;
    } | null;
    this_layer: {
      outcome: string | null;
      report: string | null;
      signed_at: string | null;
      signer_name: string | null;
      marks: Record<string, { moderated: number; note: string | null }> | null;
    } | null;
  }
  interface Pack {
    school: string;
    emis: string | null;
    layer: string;
    expires_at: string;
    tasks: Task[];
  }

  let token = '';
  let pack = $state<Pack | null>(null);
  let expired = $state(false);
  let photos = $state<Record<string, string>>({});
  let entered = $state<Record<string, { percent: string; note: string }>>({});
  let signing = $state<Record<string, { outcome: string; report: string }>>({});
  let name = $state('');
  let title = $state('');
  let busy = $state(false);
  let message = $state('');

  async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const res = await fetch(`/db/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ p_token: token, ...args })
    });
    const text = await res.text();
    const body = (text ? JSON.parse(text) : null) as unknown;
    if (!res.ok)
      throw new Error((body as { message?: string } | null)?.message ?? String(res.status));
    return body as T;
  }

  async function load() {
    try {
      pack = await call<Pack>('moderation_pack', {});
      for (const task of pack.tasks) {
        signing[task.allocation_id] ??= { outcome: 'accept', report: '' };
        for (const l of task.learners) {
          const k = `${task.allocation_id}:${l.learner_code}`;
          const saved = task.this_layer?.marks?.[l.learner_code];
          entered[k] ??= {
            percent: saved ? String(saved.moderated) : '',
            note: saved?.note ?? ''
          };
        }
      }
      const keys = pack.tasks.flatMap((x) =>
        x.learners.flatMap((l) =>
          l.items.flatMap((i) => (i.type === 'photo' && i.object_key ? [i.object_key] : []))
        )
      );
      for (let i = 0; i < keys.length; i += 50) {
        const res = await fetch('/files/moderation-links', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ link: token, keys: keys.slice(i, i + 50) })
        });
        if (res.ok)
          photos = {
            ...photos,
            ...((await res.json()) as { links: Record<string, string> }).links
          };
      }
    } catch {
      expired = true;
    }
  }

  onMount(() => {
    token = location.hash.slice(1);
    // The secret leaves the address bar (and the browser's history entry) straight away.
    history.replaceState(null, '', location.pathname);
    void load();
  });

  async function act(fn: () => Promise<unknown>, done: string) {
    busy = true;
    message = '';
    try {
      await fn();
      message = done;
      await load();
    } catch (err) {
      message = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }

  const value = (status: string | null, percent: number | null) =>
    status === 'marked'
      ? `${Math.round(percent ?? 0)}%`
      : status
        ? t(`task_mark_status_${status}`)
        : '–';

  function saveMark(task: Task, l: Learner) {
    const e = entered[`${task.allocation_id}:${l.learner_code}`];
    const p = Number(e?.percent);
    if (!e || e.percent === '' || !Number.isFinite(p) || p < 0 || p > 100) {
      message = t('modlink_percent_bad');
      return;
    }
    void act(
      () =>
        call('link_moderation_mark', {
          p_allocation: task.allocation_id,
          p_learner_code: l.learner_code,
          p_percent: p,
          p_note: e.note
        }),
      t('modlink_saved')
    );
  }

  /** Prints the pack; counted anonymously for paper use (PU-1), signed out like every print. */
  function printPack() {
    if (countingOn() && pack) {
      let store: Storage | null = null;
      try {
        store = window.localStorage;
      } catch {
        // Blocked storage: not counted.
      }
      const grades = [...new Set(pack.tasks.flatMap((x) => (x.grade == null ? [] : [x.grade])))];
      queuePrint(store, {
        item: 'moderation-pack',
        kind: 'moderation_pack',
        language: document.documentElement.lang || 'en',
        grades,
        day: today(),
        sheets: sheetsOf(document.querySelector('#moderate')),
        copies: 1
      });
      if (navigator.onLine) void sendQueue(store, (...a) => fetch(...a));
    }
    window.print();
  }
</script>

{#if expired}
  <p role="alert">{t('modlink_expired')}</p>
{:else if pack}
  {@const p = pack}
  <p>
    <strong>{p.school}</strong>{p.emis ? ` · ${p.emis}` : ''} · {t(`modlink_layer_${p.layer}`)}
  </p>
  <p class="muted">{fill(t('modlink_expires'), { date: day(p.expires_at) })}</p>
  <p class="no-print">
    <button type="button" class="button" onclick={printPack}>
      {t('modlink_print')}
    </button>
  </p>
  {#each p.tasks as task (task.allocation_id)}
    {@const sign = signing[task.allocation_id]}
    <section class="task">
      <h2>{task.title}</h2>
      <p class="muted">
        {fill(t('modlink_task_line'), {
          grade: task.grade ?? '',
          n: task.learners.length,
          of: task.marks ?? ''
        })}
      </p>
      {#if task.school_moderation}
        {@const sm = task.school_moderation}
        <h3>{t('modlink_school_moderation')}</h3>
        <p>
          {fill(t('modlink_school_signed'), { date: day(sm.signed_at), name: sm.staff_code })}
          · {t(`task_moderation_outcome_${sm.outcome}`)}
        </p>
        <p class="report">{sm.report}</p>
      {/if}
      <h3>{t('modlink_learners')}</h3>
      <ul class="rows">
        {#each task.learners as l (l.learner_code)}
          {@const k = `${task.allocation_id}:${l.learner_code}`}
          {@const e = entered[k]}
          {@const sm = task.school_moderation?.sample?.find(
            (x) => x.learner_code === l.learner_code
          )}
          <li>
            <p>
              <strong>{l.learner_code}</strong> ·
              {fill(t('modlink_school_mark'), { mark: value(l.status, l.percent) })}
              {#if sm}· {fill(t('modlink_school_moderated'), {
                  mark: `${Math.round(sm.moderated)}%`
                })}{/if}
            </p>
            {#if l.feedback}<p class="report">{l.feedback}</p>{/if}
            {#each l.items as i, n (n)}
              {#if i.type === 'notes'}
                <p class="report">{i.body}</p>
              {:else if i.type === 'answer_sheet'}
                <p>{t('task_mark_sheet')} <code>{i.sheet_code}</code></p>
              {:else if i.type === 'code'}
                <p>{i.runs ? t('task_mark_runs') : t('task_mark_program')}</p>
              {:else if i.type === 'photo' && i.object_key && photos[i.object_key]}
                <img
                  src={photos[i.object_key]}
                  alt={i.description ?? ''}
                  width="160"
                  height="120"
                />
              {/if}
            {/each}
            {#if e && !task.this_layer?.signed_at}
              <form
                class="no-print"
                onsubmit={(ev) => {
                  ev.preventDefault();
                  saveMark(task, l);
                }}
              >
                <label for={`lm-${k}`}>{t('modlink_your_mark')}</label>
                <input
                  id={`lm-${k}`}
                  type="number"
                  inputmode="decimal"
                  min="0"
                  max="100"
                  step="0.5"
                  bind:value={e.percent}
                />
                <label for={`ln-${k}`}>{t('modlink_note')}</label>
                <input id={`ln-${k}`} maxlength="500" bind:value={e.note} />
                <button type="submit" class="plain" disabled={busy}>{t('modlink_save')}</button>
              </form>
            {/if}
            {#if task.this_layer?.marks?.[l.learner_code]}
              <p class="muted">
                {fill(t('modlink_your_saved'), {
                  mark: `${task.this_layer.marks[l.learner_code]?.moderated}%`
                })}
              </p>
            {/if}
          </li>
        {/each}
      </ul>
      {#if task.this_layer?.signed_at}
        <p>
          {fill(t('modlink_signed'), {
            date: day(task.this_layer.signed_at),
            name: task.this_layer.signer_name ?? ''
          })}
          · {t(`task_moderation_outcome_${task.this_layer.outcome}`)}
        </p>
        <p class="report">{task.this_layer.report}</p>
      {:else if sign}
        <form
          class="no-print"
          onsubmit={(ev) => {
            ev.preventDefault();
            void act(
              () =>
                call('link_sign_moderation', {
                  p_allocation: task.allocation_id,
                  p_outcome: sign.outcome,
                  p_report: sign.report,
                  p_name: name,
                  p_title: title
                }),
              t('modlink_signed_saved')
            );
          }}
        >
          <fieldset>
            <legend>{t('modlink_outcome')}</legend>
            {#each ['accept', 'adjust', 'remark'] as o (o)}
              <label class="pick">
                <input
                  type="radio"
                  name={`o-${task.allocation_id}`}
                  value={o}
                  bind:group={sign.outcome}
                />
                {t(`task_moderation_outcome_${o}`)}
              </label>
            {/each}
          </fieldset>
          <label for={`r-${task.allocation_id}`}>{t('modlink_report')}</label>
          <textarea
            id={`r-${task.allocation_id}`}
            required
            minlength="10"
            maxlength="3000"
            rows="4"
            bind:value={sign.report}></textarea>
          <label for={`nm-${task.allocation_id}`}>{t('modlink_name')}</label>
          <input
            id={`nm-${task.allocation_id}`}
            required
            maxlength="80"
            autocomplete="name"
            bind:value={name}
          />
          <label for={`tt-${task.allocation_id}`}>{t('modlink_job_title')}</label>
          <input id={`tt-${task.allocation_id}`} required maxlength="80" bind:value={title} />
          <button class="button" type="submit" disabled={busy}>{t('modlink_sign')}</button>
        </form>
      {/if}
    </section>
  {/each}
  {#if message}<p role="status">{message}</p>{/if}
{/if}

<style>
  .rows {
    list-style: none;
    padding: 0;
  }
  .rows li {
    border-block-start: 1px solid var(--color-border);
    padding-block: var(--space-1);
    break-inside: avoid;
  }
  .rows p,
  .report {
    overflow-wrap: anywhere;
  }
  .report {
    white-space: pre-line;
  }
  .pick {
    display: block;
  }
  input:not([type='radio']),
  textarea {
    inline-size: 100%;
    font: inherit;
  }
  img {
    max-inline-size: 100%;
    block-size: auto;
  }
  @media print {
    .no-print {
      display: none;
    }
  }
</style>
