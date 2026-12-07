<script lang="ts">
  // Competitions CPT-3 (spec §2, §3): teachers and coaches make teams from their classes for
  // competitions that take teams. A team's name goes through the word filter; one with a blocked
  // word shows as "Team from <school>" until a moderator checks it. The database checks every rule
  // (team size, one team per learner, members fixed once the team has entered).
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import { acceptShown, type EventTerms as Terms, loadTerms } from '../competitions/terms';
  import EventTerms from './EventTerms.svelte';

  interface Props {
    labels: Record<string, string>;
    client: AccountClient;
  }
  let { labels, client }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Slot {
    id: string;
    name: string;
    format: string;
    team_min: number;
    team_max: number;
    closes_at: string;
    class_id: string;
    class_name: string;
  }
  interface Team {
    id: string;
    class_id: string;
    name: string;
    needs_check: boolean;
    members: string[];
    nicknames: string[];
    entered: boolean;
  }

  let slots = $state<Slot[]>([]);
  let teams = $state<Record<string, Team[]>>({});
  let roster = $state<Record<string, { id: string; nickname: string }[]>>({});
  let draftName = $state<Record<string, string>>({});
  let draftMembers = $state<Record<string, string[]>>({});
  // Event terms (EV-f part 3d): per competition, and whether the teacher ticked to accept them.
  let terms = $state<Record<string, Terms | null>>({});
  let agreed = $state<Record<string, boolean>>({});
  let busy = $state(false);
  let error = $state('');
  let message = $state('');

  // Real-robot events take teams of one; simulator teams have two or more (the database checks).
  const smallest = (s: Slot) =>
    s.format.startsWith('robot_') ? s.team_min : Math.max(2, s.team_min);
  const key = (s: Slot) => `${s.id}:${s.class_id}`;
  const taken = (s: Slot) => new Set((teams[s.id] ?? []).flatMap((x) => x.members));

  async function load() {
    slots = await client.rpc<Slot[]>('team_competitions');
    for (const s of slots) {
      draftName[key(s)] ??= '';
      draftMembers[key(s)] ??= [];
    }
    for (const id of new Set(slots.map((s) => s.id))) {
      teams[id] = await client.rpc<Team[]>('competition_teams_list', { p_id: id });
      terms[id] = await loadTerms(client, id);
    }
    for (const cls of new Set(slots.map((s) => s.class_id))) {
      const rows = await client.select<{
        learner_id: string;
        learners: { nickname: string } | null;
      }>('class_learners', 'learner_id,learners(nickname)', `class_id=eq.${cls}`);
      roster[cls] = rows
        .map((r) => ({ id: r.learner_id, nickname: r.learners?.nickname ?? '' }))
        .sort((a, b) => a.nickname.localeCompare(b.nickname));
    }
  }

  async function run(work: () => Promise<void>, done: string) {
    busy = true;
    error = '';
    message = '';
    try {
      await work();
      message = done;
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  const save = (e: SubmitEvent, s: Slot) => {
    e.preventDefault();
    const k = key(s);
    void run(async () => {
      await acceptShown(client, s.id, terms[s.id] ?? null);
      await client.rpc('save_competition_team', {
        p_team: null,
        p_competition: s.id,
        p_class: s.class_id,
        p_name: draftName[k] ?? '',
        p_members: draftMembers[k] ?? []
      });
      draftName[k] = '';
      draftMembers[k] = [];
    }, t('comp_team_saved'));
  };
  const remove = (team: Team) =>
    run(() => client.rpc('remove_competition_team', { p_team: team.id }), t('comp_team_removed'));

  onMount(() => {
    load().catch(() => (error = t('comp_error')));
  });
</script>

{#if slots.length > 0}
  <h2>{t('comp_teams_title')}</h2>
  <p class="muted">{t('comp_teams_intro')}</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#each slots as s (key(s))}
    {@const k = key(s)}
    {@const mine = (teams[s.id] ?? []).filter((x) => x.class_id === s.class_id)}
    <section class="card" aria-labelledby={`teams-${k}`}>
      <h3 id={`teams-${k}`}>{s.name} · {s.class_name}</h3>
      {#if mine.length === 0}
        <p class="muted">{t('comp_teams_none')}</p>
      {:else}
        <ul role="list">
          {#each mine as team (team.id)}
            <li>
              <strong>{team.name}</strong>: {team.nicknames.join(', ')}
              {#if team.needs_check}· <em>{t('comp_team_waiting')}</em>{/if}
              {#if team.entered}
                · {t('comp_team_entered')}
              {:else}
                <button type="button" disabled={busy} onclick={() => remove(team)}>
                  {t('comp_team_remove')}
                </button>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
      <form onsubmit={(e) => save(e, s)}>
        <label for={`team-name-${k}`}>{t('comp_team_name')}</label>
        <input
          id={`team-name-${k}`}
          bind:value={draftName[k]}
          minlength="2"
          maxlength="30"
          required
          autocomplete="off"
        />
        <fieldset>
          <legend>
            {t('comp_team_members')} ({smallest(s) === s.team_max
              ? s.team_max
              : `${smallest(s)}–${s.team_max}`})
          </legend>
          {#each (roster[s.class_id] ?? []).filter((l) => !taken(s).has(l.id)) as l (l.id)}
            <label class="check">
              <input type="checkbox" value={l.id} bind:group={draftMembers[k]} />
              {l.nickname}
            </label>
          {/each}
        </fieldset>
        <EventTerms terms={terms[s.id] ?? null} {t} id={`terms-${k}`} bind:agreed={agreed[s.id]} />
        <div class="actions">
          <button type="submit" disabled={busy}>{t('comp_team_save')}</button>
        </div>
      </form>
    </section>
  {/each}
{/if}

<style>
  form {
    display: grid;
    gap: var(--space-2);
    max-width: 28rem;
    margin-block: var(--space-2);
  }
  input:not([type='checkbox']) {
    font: inherit;
    padding: 0.6rem;
    min-height: 44px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  button {
    min-height: 44px;
  }
  .card {
    margin-block: var(--space-2);
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
