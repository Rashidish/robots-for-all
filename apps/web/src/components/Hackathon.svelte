<script lang="ts">
  // Event builder EV-58 (EV-k3e; migration 0300): an event's hackathon on
  // /competitions/hackathon/?c=<id>. The organiser writes the brief and sets the hand-in window; a
  // learner picks what they like doing most and hands in their team's project on /remote-build/;
  // a teacher sees their class's picks and makes teams from a suggested split that mixes strengths,
  // inside the class only. The database checks every change.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { browserStore, currentLearner } from '../learner/sessions';
  import {
    BRIEF_MAX,
    formFromHackathon,
    HACKATHON_STRENGTHS,
    type HackClass,
    type HackForm,
    type Hackathon,
    hackPayload,
    hackProblems,
    suggestTeams,
    type DemoSlots,
    emptySlotForm,
    type SlotForm,
    slotPayload,
    slotProblems,
    slotsByDay,
    slotTimes
  } from '../competitions/hackathon';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let id = $state('');
  let hack = $state<Hackathon | null>(null);
  let form = $state<HackForm>({ brief: '', day_from: '', from: '', day_until: '', until: '' });
  let learnerToken = $state<string | null>(null);
  let teamNames = $state<Record<string, string[]>>({});
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let loaded = $state(false);
  // EV-k3f: the demo slots, the organiser's slot form and the team each teacher picked per slot.
  let demo = $state<DemoSlots | null>(null);
  let slotForm = $state<SlotForm>(emptySlotForm());
  let picked = $state<Record<string, string>>({});
  const freeTeams = $derived(demo ? demo.teams.filter((x) => !x.booked) : []);
  const slotDays = $derived(demo ? slotsByDay(demo.slots) : []);
  const dayName = (day: string) =>
    new Date(`${day}T12:00:00+02:00`).toLocaleDateString('en-ZA', {
      timeZone: 'Africa/Johannesburg',
      weekday: 'long',
      day: 'numeric',
      month: 'long'
    });

  const when = (iso: string) =>
    new Date(iso).toLocaleString('en-ZA', {
      timeZone: 'Africa/Johannesburg',
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit'
    });

  /** Learners call with their own session; adults through the account client. */
  async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    if (!learnerToken) return client.rpc<T>(fn, args);
    const res = await fetch(`/db/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${learnerToken}`, 'content-type': 'application/json' },
      body: JSON.stringify(args)
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      throw new AccountError(body?.message ?? '', res.status);
    }
    return (await res.json()) as T;
  }

  const suggestion = (k: HackClass) =>
    hack ? suggestTeams(k.learners, hack.team_min, hack.team_max) : [];

  async function load() {
    try {
      if (!learnerToken && (await client.session().catch(() => null)) === null) {
        error = t('comp_hack_sign_in');
        return;
      }
      hack = await call<Hackathon | null>('event_hackathon', { p_comp: id });
      if (!hack) {
        error = t('comp_hack_none');
        return;
      }
      form = formFromHackathon(hack);
      const names: Record<string, string[]> = {};
      for (const k of hack.classes)
        names[k.id] = suggestion(k).map(
          (_, i) => `${k.name.slice(0, 18)} ${t('comp_hack_team')} ${String(i + 1)}`
        );
      teamNames = names;
      demo = hack.on ? await call<DemoSlots | null>('event_demo_slots', { p_comp: id }) : null;
    } catch {
      error = t('comp_event_need_connection');
    } finally {
      loaded = true;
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

  async function saveBrief(e: SubmitEvent) {
    e.preventDefault();
    if (!hack) return;
    const problems = hackProblems(form, hack);
    if (problems.length > 0) {
      error = problems.map(t).join(' ');
      return;
    }
    await run(() => call('save_hackathon', hackPayload(id, form)), t('comp_hack_saved'));
  }

  async function makeSlots(e: SubmitEvent) {
    e.preventDefault();
    const problems = slotProblems(slotForm);
    if (problems.length > 0) {
      error = problems.map(t).join(' ');
      return;
    }
    await run(() => call('make_demo_slots', slotPayload(id, slotForm)), t('comp_hack_slots_made'));
  }

  async function makeTeams(k: HackClass) {
    const teams = suggestion(k);
    const names = teamNames[k.id] ?? [];
    await run(async () => {
      for (const [i, team] of teams.entries())
        await call('save_competition_team', {
          p_team: null,
          p_competition: id,
          p_class: k.id,
          p_name: names[i] ?? `${t('comp_hack_team')} ${String(i + 1)}`,
          p_members: team.map((l) => l.id)
        });
    }, t('comp_hack_teams_made'));
  }

  onMount(() => {
    const asked = new URLSearchParams(window.location.search).get('c') ?? '';
    if (!/^[0-9a-f-]{36}$/.test(asked)) {
      error = t('comp_tkt_no_event');
      return;
    }
    id = asked;
    void (async () => {
      try {
        const me = currentLearner(window.sessionStorage, Date.now());
        const s = me ? (await browserStore().all()).find((x) => x.learnerId === me) : undefined;
        if (s && s.expiresAt * 1000 > Date.now()) learnerToken = s.token;
      } catch {
        learnerToken = null;
      }
      await load();
    })();
  });
</script>

<div class="hackathon">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if loaded && hack}
    <h2>{hack.name}</h2>
    {#if !hack.on}
      <p class="muted">{t('comp_hack_off')}</p>
    {:else}
      <section class="card" aria-labelledby="hack-brief-title" data-testid="hack-brief">
        <h3 id="hack-brief-title">{t('comp_hack_brief')}</h3>
        {#if hack.brief}<p class="brief">{hack.brief}</p>{:else}<p class="muted">
            {t('comp_hack_no_brief')}
          </p>{/if}
        {#if hack.opens_at && hack.closes_at}
          <p>
            {t('comp_hack_window')}: {when(hack.opens_at)} – {when(hack.closes_at)}
          </p>
          <p>{hack.hand_in_open ? t('comp_hack_open_now') : t('comp_hack_closed_now')}</p>
        {/if}
      </section>

      {#if hack.is_learner}
        <fieldset class="card" data-testid="hack-strength">
          <legend>{t('comp_hack_strength_q')}</legend>
          {#each HACKATHON_STRENGTHS as s (s)}
            <label class="choice">
              <input
                type="radio"
                name="strength"
                value={s}
                checked={hack.my_strength === s}
                disabled={busy}
                onchange={() =>
                  run(
                    () => call('set_hackathon_strength', { p_comp: id, p_strength: s }),
                    t('comp_hack_strength_saved')
                  )}
              />
              {t(`comp_hack_strength_${s}`)}
            </label>
          {/each}
        </fieldset>
        <section class="card" aria-labelledby="hack-team-title">
          <h3 id="hack-team-title">{t('comp_hack_my_team')}</h3>
          {#if hack.my_team}
            <p>{hack.my_team.name}</p>
            <p>{t('comp_hack_handed_in')}: {hack.my_team.handed_in}</p>
            {#if hack.hand_in_open}
              <p><a href={`/remote-build/#t=${hack.my_team.id}`}>{t('comp_hack_hand_in')}</a></p>
            {/if}
          {:else}
            <p class="muted">{t('comp_hack_no_team')}</p>
          {/if}
        </section>
      {/if}

      {#each hack.classes as k (k.id)}
        {@const split = suggestion(k)}
        <section class="card" aria-labelledby={`hack-class-${k.id}`} data-testid="hack-class">
          <h3 id={`hack-class-${k.id}`}>{k.name}</h3>
          <ul class="plain">
            {#each k.learners as l (l.id)}
              <li>
                {l.nickname}:
                {l.strength ? t(`comp_hack_strength_${l.strength}`) : t('comp_hack_no_pick')}
                {#if l.team}({l.team}){/if}
              </li>
            {/each}
          </ul>
          {#if split.length > 0}
            <h4>{t('comp_hack_suggested')}</h4>
            <p class="muted">{t('comp_hack_suggested_about')}</p>
            {#each split as team, i (i)}
              <div class="team">
                <label class="field">
                  {t('comp_hack_team_name')}
                  {i + 1}
                  <input
                    type="text"
                    maxlength="30"
                    bind:value={
                      () => teamNames[k.id]?.[i] ?? '',
                      (v) => {
                        const list = [...(teamNames[k.id] ?? [])];
                        list[i] = v;
                        teamNames = { ...teamNames, [k.id]: list };
                      }
                    }
                  />
                </label>
                <p>
                  {team
                    .map(
                      (l) =>
                        `${l.nickname} (${l.strength ? t(`comp_hack_strength_${l.strength}`) : t('comp_hack_no_pick')})`
                    )
                    .join(', ')}
                </p>
              </div>
            {/each}
            <button type="button" disabled={busy} onclick={() => makeTeams(k)}>
              {t('comp_hack_make_teams')}
            </button>
          {:else}
            <p class="muted">{t('comp_hack_no_split')}</p>
          {/if}
        </section>
      {/each}

      {#if demo}
        <section class="card" aria-labelledby="hack-slots-title" data-testid="hack-slots">
          <h3 id="hack-slots-title">{t('comp_hack_slots')}</h3>
          {#if demo.slots.length === 0}
            <p class="muted">{t('comp_hack_no_slots')}</p>
          {/if}
          {#each slotDays as d (d.day)}
            <h4>{dayName(d.day)}</h4>
            <ul class="plain slots">
              {#each d.slots as s (s.id)}
                <li class:mine={s.mine}>
                  <p>
                    <strong>{slotTimes(s)}</strong>{#if s.place}, {s.place}{/if}:
                    {s.team ?? t('comp_hack_slot_free')}
                    {#if s.mine && hack.is_learner}({t('comp_hack_slot_yours')}){/if}
                  </p>
                  {#if s.team_id}
                    <button
                      type="button"
                      disabled={busy}
                      onclick={() =>
                        run(
                          () => call('book_demo_slot', { p_slot: s.id, p_team: null }),
                          t('comp_hack_slot_released')
                        )}
                    >
                      {t('comp_hack_slot_release')}
                    </button>
                  {:else if !s.team && freeTeams.length > 0}
                    <div class="actions">
                      <label class="field">
                        {t('comp_hack_slot_team')}
                        <select
                          bind:value={
                            () => picked[s.id] ?? '',
                            (v) => {
                              picked = { ...picked, [s.id]: v };
                            }
                          }
                        >
                          <option value="">{t('comp_hack_slot_pick')}</option>
                          {#each freeTeams as team (team.id)}
                            <option value={team.id}>{team.name}</option>
                          {/each}
                        </select>
                      </label>
                      <button
                        type="button"
                        disabled={busy || !picked[s.id]}
                        onclick={() =>
                          run(
                            () => call('book_demo_slot', { p_slot: s.id, p_team: picked[s.id] }),
                            t('comp_hack_slot_booked')
                          )}
                      >
                        {t('comp_hack_slot_book')}
                      </button>
                    </div>
                  {/if}
                  {#if demo.can_edit}
                    <button
                      type="button"
                      class="link"
                      disabled={busy}
                      onclick={() =>
                        run(
                          () => call('delete_demo_slot', { p_slot: s.id }),
                          t('comp_hack_slot_deleted')
                        )}
                    >
                      {t('comp_hack_slot_delete')}
                    </button>
                  {/if}
                </li>
              {/each}
            </ul>
          {/each}
        </section>
        {#if demo.can_edit}
          <form class="card" onsubmit={makeSlots} aria-labelledby="hack-make-title">
            <h3 id="hack-make-title">{t('comp_hack_make_slots')}</h3>
            <label class="field">
              {t('comp_hack_slot_day')}
              <input type="date" bind:value={slotForm.day} />
            </label>
            <label class="field">
              {t('comp_hack_slot_first')}
              <input type="time" bind:value={slotForm.first} />
            </label>
            <label class="field">
              {t('comp_hack_slot_minutes')}
              <input type="number" min="2" max="60" bind:value={slotForm.minutes} />
            </label>
            <label class="field">
              {t('comp_hack_slot_gap')}
              <input type="number" min="0" max="60" bind:value={slotForm.gap} />
            </label>
            <label class="field">
              {t('comp_hack_slot_count')}
              <input type="number" min="1" max="60" bind:value={slotForm.count} />
            </label>
            <label class="field">
              {t('comp_hack_slot_place')}
              <input type="text" maxlength="40" bind:value={slotForm.place} />
            </label>
            <button type="submit" disabled={busy}>{t('comp_hack_make_slots')}</button>
          </form>
        {/if}
      {/if}

      {#if hack.can_edit}
        <form class="card" onsubmit={saveBrief} aria-labelledby="hack-edit-title">
          <h3 id="hack-edit-title">{t('comp_hack_edit')}</h3>
          {#if hack.teams !== null}
            <p>
              {t('comp_hack_teams_count')}: {hack.teams} · {t('comp_hack_handed_in_teams')}: {hack.handed_in_teams ??
                0}
            </p>
          {/if}
          <label class="field">
            {t('comp_hack_brief')}
            <textarea bind:value={form.brief} maxlength={BRIEF_MAX} rows="5"></textarea>
          </label>
          <fieldset>
            <legend>{t('comp_hack_window')}</legend>
            <label class="field">
              {t('comp_hack_from_day')}
              <input type="date" bind:value={form.day_from} />
            </label>
            <label class="field">
              {t('comp_hack_from_time')}
              <input type="time" bind:value={form.from} />
            </label>
            <label class="field">
              {t('comp_hack_until_day')}
              <input type="date" bind:value={form.day_until} />
            </label>
            <label class="field">
              {t('comp_hack_until_time')}
              <input type="time" bind:value={form.until} />
            </label>
          </fieldset>
          <button type="submit" disabled={busy}>{t('comp_hack_save')}</button>
        </form>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .brief {
    white-space: pre-line;
  }
  .field {
    display: grid;
    gap: 0.25rem;
    margin-block: var(--space-2);
  }
  .choice {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
  .slots li {
    border-top: 1px solid var(--color-border);
    padding-block: var(--space-2);
  }
  .slots li.mine {
    font-weight: 700;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-2);
  }
  select {
    min-height: 44px;
    max-width: 100%;
  }
  .team {
    border-top: 1px solid var(--color-border);
    padding-top: var(--space-2);
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    min-width: 0;
  }
  input,
  textarea,
  button {
    min-height: 44px;
    max-width: 100%;
    box-sizing: border-box;
  }
  input[type='text'],
  textarea {
    width: 100%;
  }
</style>
