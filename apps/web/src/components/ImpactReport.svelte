<script lang="ts">
  // Event builder EV-58 (EV-k3d; migration 0299): an event's post-event impact report on
  // /competitions/impact/?c=<id>. Anyone who can see the event sees the published report (frozen
  // when published); the organiser sees today's figures, writes the story and publishes. People are
  // counted only in groups of the minimum size; never a name. The database checks every change.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    type FigureRow,
    figureRows,
    type ImpactReport,
    type PublicImpact,
    STORY_MAX,
    storyLeft
  } from '../competitions/impact';
  import { dbCall } from '../competitions/tickets';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let id = $state('');
  let mine = $state<ImpactReport | null>(null);
  let shown = $state<PublicImpact | null>(null);
  let story = $state('');
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let loaded = $state(false);

  const published = $derived(shown ? figureRows(shown.figures) : []);
  const today = $derived(mine?.figures ? figureRows(mine.figures) : []);
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString('en-ZA', {
      timeZone: 'Africa/Johannesburg',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  const valueOf = (r: FigureRow) => (r.value === null ? t('comp_imp_withheld') : String(r.value));

  async function load() {
    try {
      const signedIn = (await client.session().catch(() => null)) !== null;
      shown = signedIn
        ? await client.rpc<PublicImpact | null>('event_impact_public', { p_comp: id })
        : await dbCall<PublicImpact | null>('event_impact_public', { p_comp: id });
      mine = signedIn
        ? await client.rpc<ImpactReport | null>('event_impact', { p_comp: id })
        : null;
      story = mine?.story ?? '';
      if (!shown && !mine) error = t('comp_imp_none');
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

  async function saveStory(e: SubmitEvent) {
    e.preventDefault();
    if (storyLeft(story) < 0) {
      error = t('comp_imp_story_long');
      return;
    }
    await run(
      () => client.rpc('save_impact_story', { p_comp: id, p_story: story }),
      t('comp_imp_story_saved')
    );
  }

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

<div class="impact">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if loaded && (shown || mine)}
    <h2>{shown?.name ?? mine?.name}</h2>

    {#if shown}
      <section class="card" aria-labelledby="imp-pub-title" data-testid="imp-published">
        <h3 id="imp-pub-title">{t('comp_imp_published_title')}</h3>
        <p class="muted">{t('comp_imp_published_on')} {day(shown.published_at)}</p>
        {#if shown.story}<p class="story">{shown.story}</p>{/if}
        <dl class="figures">
          {#each published as r (r.key)}
            <div>
              <dt>{t(r.label)}</dt>
              <dd>{valueOf(r)}</dd>
            </div>
          {/each}
        </dl>
        {#if published.some((r) => r.value === null)}
          <p class="muted">{t('comp_imp_withheld_note')}</p>
        {/if}
      </section>
    {/if}

    {#if mine}
      {#if !mine.on}
        <p class="muted">{t('comp_imp_off')}</p>
      {:else}
        <section class="card" aria-labelledby="imp-today-title" data-testid="imp-today">
          <h3 id="imp-today-title">{t('comp_imp_today')}</h3>
          <p class="muted">{t('comp_imp_today_about')}</p>
          <dl class="figures">
            {#each today as r (r.key)}
              <div>
                <dt>{t(r.label)}</dt>
                <dd>{valueOf(r)}</dd>
              </div>
            {/each}
          </dl>
        </section>

        <form class="card" onsubmit={saveStory} aria-labelledby="imp-story-title">
          <h3 id="imp-story-title">{t('comp_imp_story')}</h3>
          <label class="field">
            {t('comp_imp_story_label')}
            <textarea bind:value={story} maxlength={STORY_MAX} rows="5" aria-describedby="imp-left"
            ></textarea>
          </label>
          <p class="muted" id="imp-left">{t('comp_imp_story_left')}: {storyLeft(story)}</p>
          <button type="submit" disabled={busy}>{t('comp_imp_story_save')}</button>
        </form>

        <section class="card" aria-labelledby="imp-publish-title">
          <h3 id="imp-publish-title">{t('comp_imp_publish_title')}</h3>
          <p>{mine.published_at ? t('comp_imp_is_published') : t('comp_imp_not_published')}</p>
          <div class="actions">
            <button
              type="button"
              disabled={busy}
              onclick={() =>
                run(
                  () => client.rpc('publish_event_impact', { p_comp: id, p_on: true }),
                  t('comp_imp_published')
                )}
            >
              {mine.published_at ? t('comp_imp_republish') : t('comp_imp_publish')}
            </button>
            {#if mine.published_at}
              <button
                type="button"
                disabled={busy}
                onclick={() =>
                  run(
                    () => client.rpc('publish_event_impact', { p_comp: id, p_on: false }),
                    t('comp_imp_unpublished')
                  )}
              >
                {t('comp_imp_unpublish')}
              </button>
            {/if}
          </div>
        </section>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .figures {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
    gap: var(--space-2);
    margin: var(--space-2) 0;
  }
  .figures div {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2);
  }
  .figures dt {
    font-size: 0.9rem;
  }
  .figures dd {
    margin: 0.25rem 0 0;
    font-size: 1.5rem;
    font-weight: 700;
  }
  .story {
    white-space: pre-line;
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
  textarea,
  button {
    min-height: 44px;
    max-width: 100%;
    box-sizing: border-box;
  }
  textarea {
    width: 100%;
  }
</style>
