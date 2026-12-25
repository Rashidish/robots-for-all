<script lang="ts">
  // Event builder EV-91 (EV-SF-e; migration 0440) and EV-92 (EV-SF-f; migration 0441): an
  // event's table plan and judging times on /competitions/table-plan/?c=<id>. Anyone who can see
  // the event sees where each project stands and when a hall is learners and judges only; the
  // organiser lays out halls, rows and tables, gives projects a category (so a project ID like
  // ENG-012), places them by hand or by category, and sets the judging times. The database
  // checks every change.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    categoryChoice,
    categoryCode,
    categoryName,
    closedNow,
    closureForm,
    type ClosureForm,
    closuresPayload,
    type HallClosure,
    hallForm,
    type HallForm,
    hallsPayload,
    newRow,
    planCategories,
    type PlanProject,
    tableName,
    type TablePlan,
    timeSpan
  } from '../competitions/table-plan';
  import { dbCall } from '../competitions/tickets';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let id = $state('');
  let plan = $state<TablePlan | null>(null);
  let times = $state<HallClosure[] | null>(null);
  let halls = $state<HallForm[]>([]);
  let closures = $state<ClosureForm[]>([]);
  let cats = $state<Record<string, string>>({});
  // The picker's choice per project: '' none, a listed code, or 'other' (typed by hand).
  let picks = $state<Record<string, string>>({});
  const list = $derived(plan ? planCategories(plan) : []);
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let now = $state(Date.now());

  const free = $derived(
    (plan?.halls ?? []).flatMap((h) =>
      h.tables
        .filter((x) => !(plan?.projects ?? []).some((p) => p.table_id === x.id))
        .map((x) => ({ id: x.id, name: tableName({ hall: h.name, row: x.row, number: x.number }) }))
    )
  );

  async function load() {
    try {
      const signedIn = (await client.session().catch(() => null)) !== null;
      const ask = <T,>(fn: string) =>
        signedIn ? client.rpc<T>(fn, { p_comp: id }) : dbCall<T>(fn, { p_comp: id });
      const [p, c] = await Promise.all([
        ask<TablePlan | null>('table_plan'),
        ask<HallClosure[] | null>('hall_closures')
      ]);
      if (!p) {
        error = t('comp_prog_not_found');
        return;
      }
      plan = p;
      times = c;
      halls = hallForm(p.halls);
      closures = closureForm(c ?? []);
      cats = Object.fromEntries(p.projects.map((x) => [x.stand_id, x.category ?? '']));
      const offered = planCategories(p);
      picks = Object.fromEntries(
        p.projects.map((x) => [x.stand_id, categoryChoice(x.category ?? '', offered)])
      );
    } catch {
      error = t('comp_event_need_connection');
    }
  }

  async function run(fn: () => Promise<unknown>, done: string) {
    busy = true;
    error = '';
    message = '';
    try {
      await fn();
      message = done;
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  function saveHalls(e: SubmitEvent) {
    e.preventDefault();
    const p = hallsPayload(halls);
    if (!p) {
      error = t('comp_tp_halls_bad');
      return;
    }
    void run(
      () => client.rpc('save_table_plan_halls', { p_comp: id, p_halls: p }),
      t('comp_tp_halls_saved')
    );
  }

  function pick(p: PlanProject, choice: string) {
    picks[p.stand_id] = choice;
    if (choice !== 'other') cats[p.stand_id] = choice;
  }

  const subsOf = (code: string) => list.find((c) => c.code === code)?.subs ?? [];

  function saveCategory(p: PlanProject) {
    const typed = cats[p.stand_id] ?? '';
    const c = typed.trim() === '' ? null : categoryCode(typed);
    if (typed.trim() !== '' && c === null) {
      error = t('comp_tp_category_bad');
      return;
    }
    void run(
      () => client.rpc('set_project_category', { p_stand: p.stand_id, p_category: c }),
      t('comp_tp_category_saved')
    );
  }

  function place(p: PlanProject, table: string) {
    void run(
      () => client.rpc('place_project', { p_stand: p.stand_id, p_table: table || null }),
      t('comp_tp_placed')
    );
  }

  function saveTimes(e: SubmitEvent) {
    e.preventDefault();
    const p = closuresPayload(closures);
    if (!p) {
      error = t('comp_hr_times_bad');
      return;
    }
    void run(
      () => client.rpc('save_hall_closures', { p_comp: id, p_times: p }),
      t('comp_hr_times_saved')
    );
  }

  onMount(() => {
    id = new URLSearchParams(location.search).get('c') ?? '';
    void load();
    const tick = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(tick);
  });
</script>

<div class="stack" data-testid="table-plan">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if !plan}
    {#if !error}<p>{t('comp_loading')}</p>{/if}
  {:else}
    {#if times && times.length > 0}
      <section class="card" aria-labelledby="hr-title" data-testid="hr-times">
        <h2 id="hr-title">{t('comp_hr_title')}</h2>
        <p>{t('comp_hr_about')}</p>
        <ul>
          {#each times as c (c.id)}
            <li>
              <strong>{c.hall_name ?? t('comp_hr_every_hall')}</strong>
              {timeSpan(c.starts_at, c.ends_at)}
              {#if closedNow([c], c.hall, now)}<span class="chip">
                  {t('comp_hr_closed_now')}
                </span>{/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if !plan.on}
      <p>{t('comp_tp_off')}</p>
    {:else}
      <section class="card" aria-labelledby="tp-where-title" data-testid="tp-projects">
        <h2 id="tp-where-title">{t('comp_tp_where')}</h2>
        {#if plan.projects.length === 0}
          <p>{t('comp_tp_none')}</p>
        {:else}
          <ul class="plain projects">
            {#each plan.projects as p (p.stand_id)}
              <li class="project">
                <p>
                  {#if p.code}<strong class="code">{p.code}</strong>{/if}
                  {p.name}{#if p.team}<span class="muted"> · {p.team}</span>{/if}
                </p>
                {#if categoryName(p.category, list)}
                  <p class="muted">{categoryName(p.category, list)}</p>
                {/if}
                <p>{p.table ? tableName(p.table) : t('comp_tp_no_table')}</p>
                {#if plan.can_edit}
                  <div class="actions">
                    <label>
                      {t('comp_tp_category_pick')}
                      <select
                        disabled={busy}
                        value={picks[p.stand_id] ?? ''}
                        onchange={(e) => pick(p, e.currentTarget.value)}
                      >
                        <option value="">{t('comp_tp_category_none')}</option>
                        {#each list as c (c.code)}
                          <option value={c.code}>{c.code} · {c.name}</option>
                        {/each}
                        <option value="other">{t('comp_tp_category_other')}</option>
                      </select>
                    </label>
                    {#if picks[p.stand_id] === 'other'}
                      <label>
                        {t('comp_tp_category')}
                        <input
                          bind:value={cats[p.stand_id]}
                          maxlength="5"
                          autocapitalize="characters"
                          size="6"
                        />
                      </label>
                    {/if}
                    <button type="button" disabled={busy} onclick={() => saveCategory(p)}>
                      {t('comp_tp_category_save')}
                    </button>
                    {#if subsOf(picks[p.stand_id] ?? '').length > 0}
                      <p class="muted subs">
                        {t('comp_tp_category_subs').replace(
                          '{subs}',
                          subsOf(picks[p.stand_id] ?? '').join(', ')
                        )}
                      </p>
                    {/if}
                    {#if p.code}
                      <label>
                        {t('comp_tp_table')}
                        <select
                          disabled={busy}
                          value={p.table_id ?? ''}
                          onchange={(e) => place(p, e.currentTarget.value)}
                        >
                          <option value="">{t('comp_tp_no_table')}</option>
                          {#if p.table_id && p.table}
                            <option value={p.table_id}>{tableName(p.table)}</option>
                          {/if}
                          {#each free as f (f.id)}<option value={f.id}>{f.name}</option>{/each}
                        </select>
                      </label>
                    {/if}
                  </div>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
        {#if plan.can_edit}
          <button
            type="button"
            disabled={busy}
            onclick={() =>
              run(() => client.rpc('auto_place_projects', { p_comp: id }), t('comp_tp_auto_done'))}
          >
            {t('comp_tp_auto')}
          </button>
        {/if}
      </section>

      {#if plan.can_edit}
        <form
          class="card"
          onsubmit={saveHalls}
          aria-labelledby="tp-halls-title"
          data-testid="tp-halls"
        >
          <h2 id="tp-halls-title">{t('comp_tp_halls')}</h2>
          <p class="muted">{t('comp_tp_halls_about')}</p>
          {#each halls as h, i (h.id ?? `new-${i}`)}
            <fieldset>
              <legend>{h.name || t('comp_tp_hall_new')}</legend>
              <label class="field">
                {t('comp_tp_hall_name')}
                <input bind:value={h.name} maxlength="40" required />
              </label>
              {#each h.rows as r, j (j)}
                <div class="actions">
                  <label>
                    {t('comp_tp_row')}
                    <input bind:value={r.label} maxlength="2" size="3" />
                  </label>
                  <label>
                    {t('comp_tp_tables')}
                    <input bind:value={r.tables} inputmode="numeric" size="3" />
                  </label>
                  <label>
                    {t('comp_tp_width')}
                    <input bind:value={r.width} inputmode="numeric" size="4" />
                  </label>
                  <label>
                    {t('comp_tp_depth')}
                    <input bind:value={r.depth} inputmode="numeric" size="4" />
                  </label>
                  <button
                    type="button"
                    disabled={busy || h.rows.length === 1}
                    onclick={() => (h.rows = h.rows.filter((_, k) => k !== j))}
                  >
                    {t('comp_tp_row_remove')}
                  </button>
                </div>
              {/each}
              <div class="actions">
                <button type="button" onclick={() => (h.rows = [...h.rows, newRow(h.rows)])}>
                  {t('comp_tp_row_add')}
                </button>
                <button type="button" onclick={() => (halls = halls.filter((_, k) => k !== i))}>
                  {t('comp_tp_hall_remove')}
                </button>
              </div>
            </fieldset>
          {/each}
          <div class="actions">
            <button
              type="button"
              disabled={halls.length >= 10}
              onclick={() => (halls = [...halls, { id: null, name: '', rows: [newRow([])] }])}
            >
              {t('comp_tp_hall_add')}
            </button>
            <button type="submit" disabled={busy}>{t('comp_tp_halls_save')}</button>
          </div>
        </form>

        {#if times !== null}
          <form
            class="card"
            onsubmit={saveTimes}
            aria-labelledby="hr-set-title"
            data-testid="hr-form"
          >
            <h2 id="hr-set-title">{t('comp_hr_set')}</h2>
            <p class="muted">{t('comp_hr_set_about')}</p>
            {#each closures as c, i (i)}
              <fieldset>
                <label class="field">
                  {t('comp_hr_hall')}
                  <select bind:value={c.hall}>
                    <option value="">{t('comp_hr_every_hall')}</option>
                    {#each plan.halls as h (h.id)}<option value={h.id}>{h.name}</option>{/each}
                  </select>
                </label>
                <label class="field">
                  {t('comp_hr_from')}
                  <input type="datetime-local" bind:value={c.from} required />
                </label>
                <label class="field">
                  {t('comp_hr_to')}
                  <input type="datetime-local" bind:value={c.to} required />
                </label>
                <button
                  type="button"
                  onclick={() => (closures = closures.filter((_, k) => k !== i))}
                >
                  {t('comp_hr_remove')}
                </button>
              </fieldset>
            {/each}
            <div class="actions">
              <button
                type="button"
                disabled={closures.length >= 20}
                onclick={() => (closures = [...closures, { hall: '', from: '', to: '' }])}
              >
                {t('comp_hr_add')}
              </button>
              <button type="submit" disabled={busy}>{t('comp_hr_save')}</button>
            </div>
          </form>
        {/if}
      {/if}
    {/if}
  {/if}
</div>

<style>
  .plain {
    padding: 0;
    list-style: none;
  }
  .projects {
    display: grid;
    gap: var(--space-2);
  }
  .project {
    border-block-end: 1px solid var(--color-border);
    padding-block-end: var(--space-2);
  }
  .project p {
    margin-block: 0.25rem;
  }
  .code {
    font-variant-numeric: tabular-nums;
  }
  .subs {
    flex-basis: 100%;
  }
  .field {
    display: grid;
    gap: 0.25rem;
    margin-block: var(--space-2);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-2);
    margin-block: var(--space-2);
  }
  .actions label {
    display: grid;
    gap: 0.25rem;
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    margin: var(--space-2) 0;
    min-width: 0;
  }
  input,
  select,
  button {
    min-height: 44px;
    max-width: 100%;
    box-sizing: border-box;
  }
  .field input,
  .field select {
    width: 100%;
  }
  .chip {
    margin-inline-start: var(--space-1);
    padding: 0 var(--space-1);
    border-radius: var(--radius);
    background: var(--color-gold-tint);
    color: var(--color-text);
  }
</style>
