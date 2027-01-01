<script lang="ts">
  // The programme of assessment (assessment spec §5.2, FR-P1–P5; ASM-4a), for a school in formal
  // mode. A teacher fills in a grade's task slots from the policy pack (a title and a week each)
  // and submits them to the SMT. The principal or a Departmental Head (not whoever saved it)
  // approves or returns it with a note, and publishes the approved programmes as the school
  // assessment plan, which learners and parents see on /plan/. A change after approval waits for
  // the SMT; until then the plan shows the approved version.
  import type { AccountClient } from '../account/client';
  import type { RubricChoice } from '../account/task';
  import TasksPanel from './TasksPanel.svelte';
  import {
    byTerm,
    missing,
    packFor,
    planSlots,
    planYears,
    startYear,
    toSave,
    WEEKS,
    type PackSummary,
    type PlanSlot
  } from '../account/programme';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
    /** The principal or a Departmental Head here. */
    smt: boolean;
    languages?: { code: string; native: string }[];
  }
  let {
    client,
    labels,
    orgId,
    smt,
    languages = [{ code: 'en', native: 'English' }]
  }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));
  const day = (iso: string | null) => (iso ?? '').slice(0, 10);

  interface Row {
    id: string;
    grade: number;
    slots: PlanSlot[];
    approved_slots: PlanSlot[] | null;
    status: 'draft' | 'submitted' | 'approved';
    change_pending: boolean;
    return_note: string | null;
    saved_by_code: string | null;
    submitted_at: string | null;
    approved_by_code: string | null;
    approved_at: string | null;
    published_at: string | null;
    i_saved: boolean;
  }

  const years = planYears(new Date());
  let year = $state(years[1] ?? years[0] ?? 2027);
  let grade = $state<number | null>(null);
  let packs = $state<PackSummary[]>([]);
  let rubrics = $state<RubricChoice[]>([]);
  let rows = $state<Row[]>([]);
  let active = $state<boolean | null>(null);
  let slots = $state<PlanSlot[]>([]);
  let note = $state<Record<string, string>>({});
  let busy = $state(false);
  let message = $state('');
  let loaded = false;

  const grades = $derived(
    [...new Set(packs.filter((p) => p.year === year).flatMap((p) => p.grades))].sort(
      (a, b) => a - b
    )
  );
  const pack = $derived(grade === null ? undefined : packFor(packs, grade, year));
  const row = $derived(rows.find((r) => r.grade === grade));
  const gaps = $derived(missing(slots));
  const toApprove = $derived(
    rows.filter((r) => !r.i_saved && (r.status === 'submitted' || r.change_pending))
  );
  const toPublish = $derived(rows.filter((r) => r.status === 'approved' && !r.published_at));

  async function load() {
    try {
      if (!packs.length) {
        const p = await fetch('/assessment-packs.json').then(
          (r) => r.json() as Promise<{ packs: PackSummary[]; rubrics?: RubricChoice[] }>
        );
        packs = p.packs;
        rubrics = p.rubrics ?? [];
        year = startYear(years, packs);
      }
      const [status, list] = await Promise.all([
        client.rpc<{ active: boolean }[]>('formal_status', { p_org: orgId }),
        client.rpc<Row[]>('school_programmes', { p_org: orgId, p_year: year })
      ]);
      active = status[0]?.active ?? false;
      rows = list;
      pick();
    } catch {
      message = t('account_error');
    }
  }

  /** Shows the chosen grade's programme, or a new one from the pack. */
  function pick() {
    if (grade === null || !grades.includes(grade)) grade = rows[0]?.grade ?? grades[0] ?? null;
    slots = pack ? planSlots(pack, row?.slots ?? []) : [];
  }

  function toggle(e: Event) {
    if ((e.currentTarget as HTMLDetailsElement).open && !loaded) {
      loaded = true;
      void load();
    }
  }

  async function act(fn: string, args: Record<string, unknown>, done: string) {
    busy = true;
    message = '';
    try {
      await client.rpc(fn, args);
      await load();
      message = t(done);
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }

  function save(e: SubmitEvent) {
    e.preventDefault();
    if (!pack || grade === null || gaps.length) return;
    void act(
      'save_programme',
      {
        p_org: orgId,
        p_year: year,
        p_grade: grade,
        p_phase: pack.phase,
        p_pack_version: pack.version,
        p_scheme: pack.scheme,
        p_slots: toSave(slots)
      },
      'programme_saved'
    );
  }

  function statusLine(r: Row): string {
    if (r.status === 'draft') return t('programme_status_draft');
    if (r.status === 'submitted')
      return fill(t('programme_status_submitted'), { date: day(r.submitted_at) });
    const approved = fill(t('programme_status_approved'), {
      date: day(r.approved_at),
      staff: r.approved_by_code ?? ''
    });
    return r.published_at
      ? `${approved} ${fill(t('programme_status_published'), { date: day(r.published_at) })}`
      : approved;
  }
  const gradeName = (g: number) =>
    g === 0 ? t('programme_grade_r') : fill(t('programme_grade'), { grade: g });
</script>

<details class="class" ontoggle={toggle}>
  <summary>{t('programme_title')}</summary>
  <p>{t('programme_about')}</p>
  {#if active === false}
    <p>{t('programme_needs_formal')}</p>
  {:else if active}
    <p class="pick">
      <label for={`prog-year-${orgId}`}>{t('programme_year')}</label>
      <select id={`prog-year-${orgId}`} bind:value={year} onchange={() => load()}>
        {#each years as y (y)}<option value={y}>{y}</option>{/each}
      </select>
      <label for={`prog-grade-${orgId}`}>{t('programme_grade_label')}</label>
      <select id={`prog-grade-${orgId}`} bind:value={grade} onchange={pick}>
        {#each grades as g (g)}<option value={g}>{gradeName(g)}</option>{/each}
      </select>
    </p>
    {#if !pack}
      <p>{fill(t('programme_no_pack'), { year })}</p>
    {:else}
      {#if row}
        <p>{statusLine(row)}</p>
        {#if row.change_pending}<p>{t('programme_change_pending')}</p>{/if}
        {#if row.return_note}
          <p class="note">{fill(t('programme_returned'), { note: row.return_note })}</p>
        {/if}
      {/if}
      {#if pack.pending}<p class="muted">{t('programme_pending_rule')}</p>{/if}
      <form onsubmit={save}>
        {#each byTerm(slots) as [term, list] (term)}
          <fieldset>
            <legend>{fill(t('programme_term'), { term })}</legend>
            {#each list as s (s.id)}
              <div class="slot">
                <p class="what">
                  {t(`programme_type_${s.type}`)} · {fill(t('programme_share'), { share: s.share })}
                </p>
                <label for={`prog-${orgId}-${s.id}-title`}>{t('programme_task_title')}</label>
                <input id={`prog-${orgId}-${s.id}-title`} maxlength="80" bind:value={s.title} />
                <label for={`prog-${orgId}-${s.id}-week`}>{t('programme_week')}</label>
                <select id={`prog-${orgId}-${s.id}-week`} bind:value={s.week}>
                  <option value={0}>–</option>
                  {#each WEEKS as w (w)}<option value={w}>{w}</option>{/each}
                </select>
              </div>
            {/each}
          </fieldset>
        {/each}
        {#if gaps.length}<p class="muted">{t('programme_fill_all')}</p>{/if}
        <p class="actions">
          <button class="button" type="submit" disabled={busy || gaps.length > 0}>
            {t('programme_save')}
          </button>
          {#if row?.status === 'draft'}
            <button
              type="button"
              class="button"
              disabled={busy}
              onclick={() => act('submit_programme', { p_id: row.id }, 'programme_submitted')}
            >
              {t('programme_submit')}
            </button>
          {/if}
        </p>
      </form>
    {/if}

    {#if smt}
      <h4>{t('programme_smt_title')}</h4>
      {#if toApprove.length === 0}<p class="muted">{t('programme_smt_none')}</p>{/if}
      {#each toApprove as r (r.id)}
        <div class="review">
          <p>
            <strong>{gradeName(r.grade)}</strong> · {r.saved_by_code ?? ''} ·
            {r.change_pending ? t('programme_change_pending') : statusLine(r)}
          </p>
          <ul>
            {#each r.slots as s (s.id)}
              <li>
                {fill(t('programme_term'), { term: s.term })} · {fill(t('programme_week_n'), {
                  week: s.week
                })} · {t(`programme_type_${s.type}`)}: {s.title}
              </li>
            {/each}
          </ul>
          <p class="actions">
            <button
              type="button"
              class="button"
              disabled={busy}
              onclick={() => act('approve_programme', { p_id: r.id }, 'programme_approved')}
            >
              {r.change_pending ? t('programme_acknowledge') : t('programme_approve')}
            </button>
          </p>
          <label for={`prog-note-${r.id}`}>{t('programme_return_note')}</label>
          <input id={`prog-note-${r.id}`} maxlength="300" bind:value={note[r.id]} />
          <button
            type="button"
            class="plain"
            disabled={busy || (note[r.id] ?? '').trim().length < 3}
            onclick={() =>
              act(
                'return_programme',
                { p_id: r.id, p_note: note[r.id] },
                'programme_returned_done'
              )}
          >
            {t('programme_return')}
          </button>
        </div>
      {/each}
      {#if toPublish.length}
        <p>{fill(t('programme_publish_reminder'), { n: toPublish.length })}</p>
        <button
          type="button"
          class="button"
          disabled={busy}
          onclick={() => act('publish_plan', { p_org: orgId, p_year: year }, 'programme_published')}
        >
          {t('programme_publish')}
        </button>
      {/if}
    {/if}
    {#if row && row.approved_slots}
      <TasksPanel
        {client}
        {labels}
        {orgId}
        programmeId={row.id}
        grade={row.grade}
        slots={row.approved_slots}
        {rubrics}
        {languages}
        {smt}
      />
    {/if}
    <p><a href="/plan/">{t('programme_see_plan')}</a></p>
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  .pick {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.25rem;
  }
  fieldset {
    min-inline-size: 0;
    margin-block: 0.75rem;
  }
  .slot {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.25rem;
    margin-block-end: 0.75rem;
  }
  .slot input,
  .slot select,
  .pick select {
    inline-size: 100%;
  }
  .what {
    margin: 0;
    font-weight: 600;
  }
  .review {
    border-block-start: 1px solid var(--color-border);
    padding-block: 0.5rem;
  }
  .note {
    font-style: italic;
  }
</style>
