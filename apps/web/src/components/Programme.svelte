<script lang="ts">
  // Event builder EV-58 (EV-k2a; migration 0294): an event's programme on
  // /competitions/programme/?c=<id>. Anyone who can see the event reads the agenda by day and the
  // link to its live stream (opens the stream's own site, never embedded). The event's organiser
  // also adds rooms and sessions and sets the stream link here; the database checks every change.
  // EV-k2b (migration 0295): an adult with tickets books a seat per ticket in a session with seats.
  // EV-SF-g2b (migration 0456): the organiser makes interview slots (10 minutes, one seat each, to
  // start) and the public viewing in one go.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    byDay,
    clock,
    emptySessionForm,
    emptySlotsForm,
    formFromSession,
    type MyBookings,
    noBookings,
    type Programme,
    seatsLeft,
    type Session,
    type SessionForm,
    sessionPayload,
    sessionProblems,
    slotCount,
    type SlotsForm,
    slotsPayload,
    slotsProblems,
    streamOk,
    ticketChoices
  } from '../competitions/programme';
  import { dbCall } from '../competitions/tickets';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let id = $state('');
  let prog = $state<Programme | null>(null);
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let form = $state<SessionForm>(emptySessionForm());
  let problems = $state<string[]>([]);
  const freshSlots = (day = '') =>
    emptySlotsForm(t('comp_prog_slots_default_title'), t('comp_prog_slots_viewing_default'), day);
  let slots = $state<SlotsForm>(freshSlots());
  let slotProblems = $state<string[]>([]);
  const slotsFit = $derived(slotCount(slots));
  let room = $state({ name: '', capacity: '' });
  let stream = $state('');
  let mine = $state<MyBookings>(noBookings());
  let signedIn = $state(false);

  const days = $derived(byDay(prog?.sessions ?? []));
  const dayName = (day: string) =>
    new Date(`${day}T12:00:00+02:00`).toLocaleDateString('en-ZA', {
      weekday: 'long',
      day: 'numeric',
      month: 'long'
    });

  async function load() {
    try {
      // Signed out too: anyone who can see the event reads its programme.
      signedIn = (await client.session().catch(() => null)) !== null;
      prog = signedIn
        ? await client.rpc<Programme | null>('event_programme', { p_comp: id })
        : await dbCall<Programme | null>('event_programme', { p_comp: id });
      if (!prog) error = t('comp_prog_not_found');
      else stream = prog.stream_url ?? '';
      mine = signedIn
        ? ((await client.rpc<MyBookings | null>('my_session_bookings', { p_comp: id })) ??
          noBookings())
        : noBookings();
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

  async function saveSession(e: SubmitEvent) {
    e.preventDefault();
    problems = sessionProblems(form);
    if (problems.length) return;
    const ok = await run(
      () =>
        client.rpc('save_event_session', {
          p_comp: id,
          p_id: form.id,
          p: sessionPayload(form)
        }),
      t('comp_prog_saved')
    );
    if (ok) form = emptySessionForm(form.day);
  }

  async function makeSlots(e: SubmitEvent) {
    e.preventDefault();
    slotProblems = slotsProblems(slots);
    if (slotProblems.length) return;
    const ok = await run(
      () => client.rpc('make_event_slots', { p_comp: id, p: slotsPayload(slots) }),
      t('comp_prog_slots_made')
    );
    if (ok) slots = freshSlots(slots.day);
  }

  async function addRoom(e: SubmitEvent) {
    e.preventDefault();
    const ok = await run(
      () =>
        client.rpc('save_event_room', {
          p_comp: id,
          p_id: null,
          p_name: room.name,
          p_capacity: room.capacity === '' ? null : Number(room.capacity)
        }),
      t('comp_prog_room_saved')
    );
    if (ok) room = { name: '', capacity: '' };
  }

  async function saveStream(e: SubmitEvent) {
    e.preventDefault();
    if (!streamOk(stream)) {
      error = t('comp_prog_stream_bad');
      return;
    }
    await run(
      () => client.rpc('set_event_stream', { p_comp: id, p_url: stream.trim() || null }),
      t('comp_prog_stream_saved')
    );
  }

  const edit = (s: Session) => {
    form = formFromSession(s);
    problems = [];
  };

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

<div class="programme">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if prog}
    <h2>{prog.name}</h2>
    {#if prog.stream_url}
      <p class="card" data-testid="stream">
        <a href={prog.stream_url} rel="noopener noreferrer external">{t('comp_prog_watch')}</a>
        <span class="muted">{t('comp_prog_watch_note')}</span>
      </p>
    {/if}
    {#if !prog.programme_on}
      <p class="muted">{t('comp_prog_off')}</p>
    {:else if days.length === 0}
      <p class="muted">{t('comp_prog_none')}</p>
    {:else}
      {#each days as d (d.day)}
        <section aria-label={dayName(d.day)}>
          <h3>{dayName(d.day)}</h3>
          <ol class="agenda" data-testid="agenda">
            {#each d.sessions as s (s.id)}
              <li class="card">
                <p><strong>{clock(s.starts_at)}–{clock(s.ends_at)}</strong> {s.title}</p>
                {#if s.room}<p class="muted">{t('comp_prog_room')}: {s.room}</p>{/if}
                {#if s.speakers.length}
                  <p class="muted">{t('comp_prog_speakers')}: {s.speakers.join(', ')}</p>
                {/if}
                {#if s.capacity !== null}
                  {@const choices = ticketChoices(s, mine, Date.now())}
                  <p class="muted" data-testid="seats">
                    {t('comp_prog_capacity')}: {s.capacity} · {t('comp_prog_seats_left')}: {seatsLeft(
                      s
                    )}
                  </p>
                  {#if choices.length}
                    <div class="actions">
                      {#each choices as c (c.pass)}
                        <button
                          type="button"
                          disabled={busy || !c.can}
                          aria-pressed={c.booked}
                          onclick={() =>
                            run(
                              () =>
                                client.rpc(
                                  c.booked ? 'cancel_session_booking' : 'book_event_session',
                                  { p_session: s.id, p_pass: c.pass }
                                ),
                              c.booked ? t('comp_prog_unbooked') : t('comp_prog_booked')
                            )}
                        >
                          {c.booked ? t('comp_prog_unbook') : t('comp_prog_book')}
                          ({c.label})
                        </button>
                      {/each}
                    </div>
                  {:else if !prog.can_edit && Date.parse(s.ends_at) > Date.now()}
                    <p class="muted">
                      {signedIn ? t('comp_prog_book_need_ticket') : t('comp_prog_book_sign_in')}
                    </p>
                  {/if}
                {/if}
                {#if s.about}<p>{s.about}</p>{/if}
                {#if prog.can_edit}
                  <div class="actions">
                    <button type="button" onclick={() => edit(s)} disabled={busy}>
                      {t('comp_prog_edit')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onclick={() =>
                        run(
                          () => client.rpc('delete_event_session', { p_comp: id, p_id: s.id }),
                          t('comp_prog_deleted')
                        )}
                    >
                      {t('comp_prog_delete')}
                    </button>
                  </div>
                {/if}
              </li>
            {/each}
          </ol>
        </section>
      {/each}
    {/if}

    {#if prog.can_edit && prog.programme_on}
      <form class="card" onsubmit={saveSession} aria-labelledby="prog-form-title">
        <h3 id="prog-form-title">{form.id ? t('comp_prog_change') : t('comp_prog_add')}</h3>
        {#if problems.length}
          <ul class="error" role="alert">
            {#each problems as p (p)}<li>{t(p)}</li>{/each}
          </ul>
        {/if}
        <label class="field">
          {t('comp_prog_title_label')}
          <input bind:value={form.title} maxlength="100" required />
        </label>
        <label class="field">
          {t('comp_prog_day')}
          <input type="date" bind:value={form.day} required />
        </label>
        <div class="row">
          <label class="field">
            {t('comp_prog_starts')}
            <input type="time" bind:value={form.starts} required />
          </label>
          <label class="field">
            {t('comp_prog_ends')}
            <input type="time" bind:value={form.ends} required />
          </label>
        </div>
        <label class="field">
          {t('comp_prog_room')}
          <select bind:value={form.room}>
            <option value="">{t('comp_prog_no_room')}</option>
            {#each prog.rooms as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
          </select>
        </label>
        <label class="field">
          {t('comp_prog_capacity')}
          <input type="number" min="1" inputmode="numeric" bind:value={form.capacity} />
        </label>
        <label class="field">
          {t('comp_prog_speakers')}
          <input bind:value={form.speakers} aria-describedby="prog-speakers-hint" />
        </label>
        <p class="muted" id="prog-speakers-hint">{t('comp_prog_speakers_hint')}</p>
        <label class="field">
          {t('comp_prog_about')}
          <textarea bind:value={form.about} maxlength="500" rows="3"></textarea>
        </label>
        <div class="actions">
          <button type="submit" disabled={busy}>{t('comp_prog_save')}</button>
          {#if form.id}
            <button type="button" onclick={() => (form = emptySessionForm(form.day))}>
              {t('comp_prog_cancel')}
            </button>
          {/if}
        </div>
      </form>

      <form class="card" onsubmit={makeSlots} aria-labelledby="prog-slots-title">
        <h3 id="prog-slots-title">{t('comp_prog_slots')}</h3>
        <p class="muted">{t('comp_prog_slots_about')}</p>
        {#if slotProblems.length}
          <div class="error" role="alert">
            <ul>
              {#each slotProblems as p (p)}<li>{t(p)}</li>{/each}
            </ul>
          </div>
        {/if}
        <label class="field">
          {t('comp_prog_slots_title_label')}
          <input bind:value={slots.title} maxlength="90" required />
        </label>
        <label class="field">
          {t('comp_prog_slots_day')}
          <input type="date" bind:value={slots.day} required />
        </label>
        <div class="row">
          <label class="field">
            {t('comp_prog_slots_first')}
            <input type="time" bind:value={slots.starts} required />
          </label>
          <label class="field">
            {t('comp_prog_slots_last')}
            <input type="time" bind:value={slots.ends} required />
          </label>
        </div>
        <div class="row">
          <label class="field">
            {t('comp_prog_slots_minutes')}
            <input type="number" min="5" max="60" inputmode="numeric" bind:value={slots.minutes} />
          </label>
          <label class="field">
            {t('comp_prog_slots_gap')}
            <input type="number" min="0" max="30" inputmode="numeric" bind:value={slots.gap} />
          </label>
        </div>
        <div class="row">
          <label class="field">
            {t('comp_prog_slots_seats')}
            <input type="number" min="1" inputmode="numeric" bind:value={slots.seats} />
          </label>
          <label class="field">
            {t('comp_prog_slots_room')}
            <select bind:value={slots.room}>
              <option value="">{t('comp_prog_no_room')}</option>
              {#each prog.rooms as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
            </select>
          </label>
        </div>
        <p class="muted" data-testid="slots-fit">
          {t('comp_prog_slots_fit').replace('{count}', String(slotsFit))}
        </p>
        <label class="check">
          <input type="checkbox" bind:checked={slots.viewing} />
          {t('comp_prog_slots_viewing')}
        </label>
        {#if slots.viewing}
          <label class="field">
            {t('comp_prog_slots_viewing_title')}
            <input bind:value={slots.viewingTitle} maxlength="100" required />
          </label>
          <div class="row">
            <label class="field">
              {t('comp_prog_slots_viewing_starts')}
              <input type="time" bind:value={slots.viewingStarts} />
            </label>
            <label class="field">
              {t('comp_prog_slots_viewing_ends')}
              <input type="time" bind:value={slots.viewingEnds} />
            </label>
          </div>
          <label class="field">
            {t('comp_prog_slots_viewing_room')}
            <select bind:value={slots.viewingRoom}>
              <option value="">{t('comp_prog_no_room')}</option>
              {#each prog.rooms as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
            </select>
          </label>
        {/if}
        <button type="submit" disabled={busy}>{t('comp_prog_slots_make')}</button>
      </form>

      <section class="card" aria-labelledby="prog-rooms-title">
        <h3 id="prog-rooms-title">{t('comp_prog_rooms')}</h3>
        {#if prog.rooms.length}
          <ul class="rooms" role="list">
            {#each prog.rooms as r (r.id)}
              <li>
                {r.name}{r.capacity ? ` (${r.capacity})` : ''}
                <button
                  type="button"
                  disabled={busy}
                  onclick={() =>
                    run(
                      () => client.rpc('delete_event_room', { p_comp: id, p_id: r.id }),
                      t('comp_prog_deleted')
                    )}
                >
                  {t('comp_prog_delete')}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
        <form onsubmit={addRoom}>
          <label class="field">
            {t('comp_prog_room_name')}
            <input bind:value={room.name} maxlength="60" required />
          </label>
          <label class="field">
            {t('comp_prog_capacity')}
            <input type="number" min="1" inputmode="numeric" bind:value={room.capacity} />
          </label>
          <button type="submit" disabled={busy}>{t('comp_prog_room_add')}</button>
        </form>
      </section>
    {/if}

    {#if prog.can_edit && prog.stream_on}
      <form class="card" onsubmit={saveStream} aria-labelledby="prog-stream-title">
        <h3 id="prog-stream-title">{t('comp_prog_stream')}</h3>
        <p class="muted">{t('comp_prog_stream_about')}</p>
        <label class="field">
          {t('comp_prog_stream_label')}
          <input type="url" bind:value={stream} maxlength="300" inputmode="url" />
        </label>
        <button type="submit" disabled={busy}>{t('comp_prog_stream_save')}</button>
      </form>
    {/if}
  {/if}
</div>

<style>
  .agenda,
  .rooms {
    padding: 0;
    display: grid;
    gap: var(--space-2);
    list-style: none;
  }
  .agenda p {
    margin-block: 0.25rem;
  }
  .field {
    display: grid;
    gap: 0.25rem;
    margin-block: var(--space-2);
  }
  .row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  .check input {
    width: auto;
    min-height: 0;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  input,
  select,
  textarea,
  button {
    min-height: 44px;
    max-width: 100%;
    box-sizing: border-box;
  }
  input,
  select,
  textarea {
    width: 100%;
  }
  .rooms li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
</style>
