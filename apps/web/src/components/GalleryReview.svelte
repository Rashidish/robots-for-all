<script lang="ts">
  // Remote build challenges, the gallery (submissions SUB-4d4b): for a challenge's organisers.
  // Switch the gallery on (public challenges only), then, after hand-ins close, review each team's
  // latest hand-in: pick one to four photos and whether the notes show, tick that nothing in them
  // names or shows a person, a school or anything unsafe, and show it, or don't. Nothing shows
  // until the `remote_build_gallery` legal switch is on and every member's parent has said yes;
  // the database checks every rule.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';

  interface Props {
    id: string;
    labels: Record<string, string>;
    client: AccountClient;
  }
  let { id, labels, client }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface GalleryState {
    gallery_on: boolean;
    public_challenge: boolean;
    legal_on: boolean;
    closed: boolean;
  }
  interface Team {
    team_id: string;
    team: string;
    consent: boolean;
    photos: { id: string; key: string }[];
    notes: string[];
    reviewed: boolean;
    shown: boolean;
    photo_items: string[];
    show_notes: boolean;
    removed: boolean;
  }
  let info = $state<GalleryState | null>(null);
  let teams = $state<Team[]>([]);
  let picked = $state<Record<string, string[]>>({});
  let notes = $state<Record<string, boolean>>({});
  let checked = $state<Record<string, boolean>>({});
  let links = $state<Record<string, string>>({});
  let open = $state(false);
  let busy = $state(false);
  let error = $state('');

  async function load() {
    [info = null] = await client.rpc<GalleryState[]>('competition_gallery_state', { p_id: id });
    if (info?.closed) {
      teams = await client.rpc<Team[]>('competition_gallery_queue', { p_id: id });
      for (const team of teams) {
        picked[team.team_id] ??= team.shown ? [...team.photo_items] : [];
        notes[team.team_id] ??= team.show_notes;
      }
    }
  }

  // Photos through signed links from the files service (organisers judge their challenge).
  async function photos() {
    const keys = teams.flatMap((team) => team.photos.map((p) => p.key)).filter((k) => !links[k]);
    if (!keys.length) return;
    const s = await client.session().catch(() => null);
    if (!s) return;
    try {
      const res = await fetch('/files/links', {
        method: 'POST',
        headers: { authorization: `Bearer ${s.accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ keys })
      });
      const body = (await res.json()) as { links?: Record<string, string> };
      links = { ...links, ...(body.links ?? {}) };
    } catch {
      error = t('comp_build_offline');
    }
  }

  async function run(work: () => Promise<unknown>) {
    busy = true;
    error = '';
    try {
      await work();
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }
  const setOn = (on: boolean) =>
    run(() => client.rpc('set_competition_gallery', { p_id: id, p_on: on }));
  const review = (team: Team, show: boolean) =>
    run(async () => {
      await client.rpc('review_gallery_entry', {
        p_id: id,
        p_team: team.team_id,
        p_show: show,
        p_photos: show ? (picked[team.team_id] ?? []) : [],
        p_notes: show && (notes[team.team_id] ?? false),
        p_checked: checked[team.team_id] ?? false
      });
      checked[team.team_id] = false;
    });
  const takeDown = (team: Team) =>
    run(() => client.rpc('remove_gallery_entry', { p_id: id, p_team: team.team_id }));
  function toggle(team: Team, photo: string, on: boolean) {
    const now = picked[team.team_id] ?? [];
    picked[team.team_id] = on ? [...now, photo].slice(0, 4) : now.filter((p) => p !== photo);
  }

  onMount(() => {
    void load().catch(() => (error = t('comp_build_offline')));
  });
  $effect(() => {
    if (open && teams.length) void photos();
  });
</script>

{#if info}
  <section class="gallery" aria-labelledby={`gallery-${id}`} data-testid="gallery-review">
    <h4 id={`gallery-${id}`}>{t('comp_gallery_title')}</h4>
    <p class="muted">{t('comp_gallery_about')}</p>
    {#if !info.legal_on}
      <p class="muted" role="status">{t('comp_gallery_legal_off')}</p>
    {/if}
    {#if !info.public_challenge}
      <p class="muted">{t('comp_gallery_needs_public')}</p>
    {:else}
      <label class="check">
        <input
          type="checkbox"
          checked={info.gallery_on}
          disabled={busy}
          onchange={(e) => setOn(e.currentTarget.checked)}
        />
        {t('comp_gallery_on')}
      </label>
    {/if}
    {#if !info.closed}
      <p class="muted">{t('comp_gallery_after_close')}</p>
    {:else if teams.length === 0}
      <p class="muted">{t('comp_gallery_none')}</p>
    {:else}
      <details bind:open>
        <summary>{t('comp_gallery_review')} ({teams.length})</summary>
        {#each teams as team (team.team_id)}
          <article class="entry" data-testid="gallery-team">
            <h5>{team.team}</h5>
            <p>
              <strong>
                {team.removed
                  ? t('comp_gallery_status_removed')
                  : team.shown
                    ? t('comp_gallery_status_shown')
                    : team.reviewed
                      ? t('comp_gallery_status_declined')
                      : t('comp_gallery_status_waiting')}
              </strong>
            </p>
            {#if !team.consent}
              <p class="muted">{t('comp_gallery_no_consent')}</p>
            {/if}
            {#if team.photos.length === 0}
              <p class="muted">{t('comp_gallery_no_photos')}</p>
            {/if}
            <fieldset>
              <legend>{t('comp_gallery_pick')}</legend>
              <div class="photos">
                {#each team.photos as photo, i (photo.id)}
                  <label class="photo">
                    {#if links[photo.key]}
                      <img src={links[photo.key]} alt={`${t('comp_build_photo')} ${i + 1}`} />
                    {/if}
                    <span class="check">
                      <input
                        type="checkbox"
                        checked={(picked[team.team_id] ?? []).includes(photo.id)}
                        disabled={busy ||
                          (!(picked[team.team_id] ?? []).includes(photo.id) &&
                            (picked[team.team_id] ?? []).length >= 4)}
                        onchange={(e) => toggle(team, photo.id, e.currentTarget.checked)}
                      />
                      {t('comp_gallery_photo')}
                      {i + 1}
                    </span>
                  </label>
                {/each}
              </div>
            </fieldset>
            {#each team.notes as note, i (i)}
              <blockquote>{note}</blockquote>
            {/each}
            {#if team.notes.length}
              <label class="check">
                <input type="checkbox" bind:checked={notes[team.team_id]} disabled={busy} />
                {t('comp_gallery_show_notes')}
              </label>
            {/if}
            <label class="check">
              <input type="checkbox" bind:checked={checked[team.team_id]} disabled={busy} />
              {t('comp_gallery_checked')}
            </label>
            <div class="actions">
              <button
                class="button"
                type="button"
                disabled={busy ||
                  !team.consent ||
                  !checked[team.team_id] ||
                  !(picked[team.team_id] ?? []).length}
                onclick={() => review(team, true)}
              >
                {t('comp_gallery_show')}
              </button>
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => review(team, false)}
              >
                {t('comp_gallery_decline')}
              </button>
              {#if team.shown && !team.removed}
                <button
                  class="button secondary"
                  type="button"
                  disabled={busy}
                  onclick={() => takeDown(team)}
                >
                  {t('comp_gallery_take_down')}
                </button>
              {/if}
            </div>
          </article>
        {/each}
      </details>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
{/if}

<style>
  .gallery {
    margin-block: var(--space-3);
  }
  .entry {
    border-left: 4px solid var(--color-border);
    padding-left: var(--space-2);
    margin-block: var(--space-3);
  }
  .entry h5 {
    margin: 0;
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
  }
  .photos {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
    gap: var(--space-2);
  }
  .photo {
    display: grid;
    gap: 0.25rem;
  }
  img {
    max-width: 100%;
    height: auto;
    display: block;
  }
  .check {
    display: flex;
    gap: 0.5rem;
    align-items: flex-start;
    min-height: 44px;
    margin-block: var(--space-1);
  }
  .check input {
    min-width: 24px;
    min-height: 24px;
  }
  blockquote {
    margin: 0.5rem 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
