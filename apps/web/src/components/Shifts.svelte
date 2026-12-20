<script lang="ts">
  // Event builder EV-58 (EV-k3b; migration 0297): an event's volunteer shifts on
  // /competitions/shifts/?c=<id>, for its organiser and staff only. Staff take a shift or give it
  // up (before it starts); the organiser adds shifts and puts staff on and off them, and is the
  // only one who sees who is on each. The database checks every change.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    cannotTake,
    emptyShiftForm,
    formFromShift,
    freeStaff,
    mayGiveUp,
    placesLeft,
    type Shift,
    type ShiftForm,
    shiftPayload,
    shiftProblems,
    type Shifts,
    shiftsByDay,
    shiftTimes
  } from '../competitions/shifts';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let id = $state('');
  let data = $state<Shifts | null>(null);
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let now = $state(Date.now());
  let form = $state<ShiftForm>(emptyShiftForm());
  let adding = $state<Record<string, string>>({});
  let problems = $state<string[]>([]);

  const days = $derived(shiftsByDay(data?.shifts ?? []));
  const mine = $derived((data?.shifts ?? []).filter((s) => s.mine));

  async function load() {
    try {
      if ((await client.session().catch(() => null)) === null) {
        error = t('comp_shift_sign_in');
        return;
      }
      data = await client.rpc<Shifts | null>('event_shifts', { p_comp: id });
      now = Date.now();
      if (!data) error = t('comp_shift_not_staff');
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
      return true;
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
      return false;
    } finally {
      busy = false;
    }
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    problems = shiftProblems(form);
    if (problems.length) return;
    const ok = await run(
      () => client.rpc('save_event_shift', { p_comp: id, p_id: form.id, p: shiftPayload(form) }),
      t('comp_shift_saved')
    );
    if (ok) form = emptyShiftForm(form.day);
  }

  const take = (s: Shift) =>
    run(() => client.rpc('take_shift', { p_shift: s.id }), t('comp_shift_taken'));
  const giveUp = (s: Shift) =>
    run(() => client.rpc('give_up_shift', { p_shift: s.id }), t('comp_shift_given_up'));
  const setPerson = (s: Shift, user: string, on: boolean) =>
    run(
      () => client.rpc('set_shift_person', { p_shift: s.id, p_user: user, p_on: on }),
      on ? t('comp_shift_put_on') : t('comp_shift_taken_off')
    );

  onMount(() => {
    const asked = new URLSearchParams(window.location.search).get('c') ?? '';
    if (!/^[0-9a-f-]{36}$/.test(asked)) {
      error = t('comp_tkt_no_event');
      return;
    }
    id = asked;
    void load();
  });
</script>

<div class="shifts">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if data}
    <h2>{data.name}</h2>
    {#if !data.on}
      <p class="muted">{t('comp_shift_off')}</p>
    {:else}
      {#if data.on_staff}
        <section class="card" aria-labelledby="shift-mine-title" data-testid="my-shifts">
          <h3 id="shift-mine-title">{t('comp_shift_mine')}</h3>
          {#if mine.length}
            <ul class="plain">
              {#each mine as s (s.id)}
                <li>{s.name} · {shiftTimes(s)}{s.place ? ` · ${s.place}` : ''}</li>
              {/each}
            </ul>
          {:else}
            <p class="muted">{t('comp_shift_mine_none')}</p>
          {/if}
        </section>
      {/if}

      {#if data.shifts.length === 0}
        <p class="muted">{t('comp_shift_none')}</p>
      {/if}
      {#each days as d (d.day)}
        <section aria-labelledby={`shift-day-${d.day}`}>
          <h3 id={`shift-day-${d.day}`}>{d.day}</h3>
          <ul class="plain list" data-testid="shifts">
            {#each d.shifts as s (s.id)}
              {@const why = cannotTake(s, data.shifts, now)}
              <li class="card">
                <h4>{s.name}</h4>
                <p class="muted">{shiftTimes(s)}{s.place ? ` · ${s.place}` : ''}</p>
                <p data-testid="places">
                  {t('comp_shift_needed')}: {s.needed} · {t('comp_shift_free')}: {placesLeft(s)}
                </p>
                {#if data.on_staff}
                  {#if s.mine}
                    <p><strong>{t('comp_shift_you_are_on')}</strong></p>
                    {#if mayGiveUp(s, now)}
                      <button type="button" disabled={busy} onclick={() => giveUp(s)}>
                        {t('comp_shift_give_up')} ({s.name})
                      </button>
                    {/if}
                  {:else if why}
                    <p class="muted">{t(why)}</p>
                  {:else}
                    <button type="button" disabled={busy} onclick={() => take(s)}>
                      {t('comp_shift_take')} ({s.name})
                    </button>
                  {/if}
                {/if}

                {#if data.can_edit}
                  {@const free = freeStaff(s, data.shifts, data.staff)}
                  {#if s.people?.length}
                    <ul class="plain">
                      {#each s.people as p (p.user)}
                        <li class="row-item">
                          {p.name}
                          <button
                            type="button"
                            disabled={busy}
                            onclick={() => setPerson(s, p.user, false)}
                          >
                            {t('comp_shift_take_off')} ({p.name})
                          </button>
                        </li>
                      {/each}
                    </ul>
                  {/if}
                  {#if placesLeft(s) > 0 && free.length}
                    <div class="row-item">
                      <label class="field">
                        {t('comp_shift_put_who')} ({s.name})
                        <select bind:value={adding[s.id]}>
                          <option value="">—</option>
                          {#each free as p (p.user)}<option value={p.user}>{p.name}</option>{/each}
                        </select>
                      </label>
                      <button
                        type="button"
                        disabled={busy || !adding[s.id]}
                        onclick={() => setPerson(s, adding[s.id] ?? '', true)}
                      >
                        {t('comp_shift_put')}
                      </button>
                    </div>
                  {/if}
                  <div class="actions">
                    <button type="button" disabled={busy} onclick={() => (form = formFromShift(s))}>
                      {t('comp_prog_edit')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onclick={() =>
                        run(
                          () => client.rpc('delete_event_shift', { p_comp: id, p_id: s.id }),
                          t('comp_prog_deleted')
                        )}
                    >
                      {t('comp_prog_delete')}
                    </button>
                  </div>
                {/if}
              </li>
            {/each}
          </ul>
        </section>
      {/each}

      {#if data.can_edit}
        <form class="card" onsubmit={save} aria-labelledby="shift-form-title">
          <h3 id="shift-form-title">
            {form.id ? t('comp_shift_change') : t('comp_shift_add')}
          </h3>
          <label class="field">
            {t('comp_shift_name')}
            <input bind:value={form.name} maxlength="60" required />
          </label>
          <label class="field">
            {t('comp_shift_place')}
            <input bind:value={form.place} maxlength="40" />
          </label>
          <label class="field">
            {t('comp_prog_day')}
            <input type="date" bind:value={form.day} required />
          </label>
          <label class="field">
            {t('comp_prog_starts')}
            <input type="time" bind:value={form.starts} required />
          </label>
          <label class="field">
            {t('comp_prog_ends')}
            <input type="time" bind:value={form.ends} required />
          </label>
          <label class="field">
            {t('comp_shift_needed')}
            <input type="number" min="1" max="50" inputmode="numeric" bind:value={form.needed} />
          </label>
          {#if problems.length}
            <ul class="error" role="alert">
              {#each problems as p (p)}<li>{t(p)}</li>{/each}
            </ul>
          {/if}
          <div class="actions">
            <button type="submit" disabled={busy}>{t('comp_shift_save')}</button>
            {#if form.id}
              <button type="button" onclick={() => (form = emptyShiftForm(form.day))}>
                {t('comp_prog_cancel')}
              </button>
            {/if}
          </div>
        </form>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .plain {
    padding: 0;
    list-style: none;
  }
  .list {
    display: grid;
    gap: var(--space-2);
  }
  .list h4 {
    margin-block: 0 0.25rem;
  }
  .field {
    display: grid;
    gap: 0.25rem;
    margin-block: var(--space-2);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-block: var(--space-2);
  }
  input,
  select,
  button {
    min-height: 44px;
    max-width: 100%;
    box-sizing: border-box;
  }
  input,
  select {
    width: 100%;
  }
  .row-item {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: end;
  }
</style>
