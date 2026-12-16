<script lang="ts">
  // Remote build challenges (submissions SUB-4d2): the chosen team's latest hand-in, beside the
  // judge's rubric. Photos through the files service (signed links for 10 minutes, only for
  // judges of this competition, sees_submission), notes as written. Videos are never shown here.
  import { browserClient } from '../account/client';

  interface Item {
    id: string;
    type: string;
    key: string | null;
    description: string | null;
    body: string | null;
  }
  interface HandIn {
    team_id: string;
    team: string;
    version: number;
    handed_in_at: string;
    items: Item[];
  }
  interface Props {
    labels: Record<string, string>;
    /** The competition. */
    id: string;
    /** The team being scored. */
    team: string;
  }
  let { labels, id, team }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let all = $state<HandIn[] | null>(null);
  let links = $state<Record<string, string>>({});
  let problem = $state('');
  const shown = $derived(all?.find((h) => h.team_id === team) ?? null);

  async function load() {
    try {
      all = await client.rpc<HandIn[]>('competition_hand_ins', { p_id: id });
    } catch {
      problem = t('comp_build_offline');
    }
  }

  async function photos(h: HandIn) {
    const keys = h.items
      .filter((i) => i.type === 'photo' && i.key && !links[i.key])
      .map((i) => i.key as string);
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
      problem = t('comp_build_offline');
    }
  }

  $effect(() => {
    if (all === null && id) void load();
  });
  $effect(() => {
    if (shown) void photos(shown);
  });
</script>

{#if team}
  <section class="build" aria-labelledby="build-title" data-testid="remote-build">
    <h3 id="build-title">{t('comp_build_title')}</h3>
    {#if problem}
      <p class="error" role="alert">{problem}</p>
    {:else if all === null}
      <p>{t('comp_build_loading')}</p>
    {:else if !shown}
      <p>{t('comp_build_none')}</p>
    {:else}
      <p class="note">
        {t('comp_build_latest')}: {shown.version} · {new Date(shown.handed_in_at).toLocaleString()}. {t(
          'comp_build_score_latest'
        )}
      </p>
      {#each shown.items as i (i.id)}
        {#if i.type === 'photo' && i.key}
          <figure>
            {#if links[i.key]}
              <img src={links[i.key]} alt={i.description ?? t('comp_build_photo')} />
            {/if}
            <figcaption>{i.description ?? ''}</figcaption>
          </figure>
        {:else if i.type === 'notes' && i.body}
          <blockquote>{i.body}</blockquote>
        {/if}
      {/each}
    {/if}
  </section>
{/if}

<style>
  .build {
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    padding: 0.75rem;
    margin-block: 1rem;
  }
  figure {
    margin: 0.5rem 0;
  }
  img {
    max-width: 100%;
    height: auto;
    display: block;
  }
  blockquote {
    margin: 0.5rem 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
