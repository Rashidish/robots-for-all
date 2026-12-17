<script lang="ts">
  // Remote build challenges, the gallery (submissions SUB-4d4b): the builds a person reviewed,
  // for anyone who can see the challenge. Photos and the notes the reviewer chose; never a team
  // name, a member or a school. The database decides what shows (its legal switch, the
  // organiser's choice, every member's parent's consent), and photos come from our own files
  // service, cached for five minutes.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';

  interface Props {
    id: string;
    labels: Record<string, string>;
    client: AccountClient;
  }
  let { id, labels, client }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Entry {
    entry: string;
    photos: string[];
    notes: string[];
  }
  let entries = $state<Entry[] | null>(null);
  let problem = $state(false);

  onMount(async () => {
    // Signed out too: the session, when there is one, only widens what the challenge shows.
    const s = await client.session().catch(() => null);
    try {
      const res = await fetch('/db/rest/v1/rpc/competition_gallery_public', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(s ? { authorization: `Bearer ${s.accessToken}` } : {})
        },
        body: JSON.stringify({ p_id: id })
      });
      if (!res.ok) throw new Error(res.statusText);
      entries = (await res.json()) as Entry[];
    } catch {
      problem = true;
    }
  });
</script>

<section class="gallery" aria-labelledby={`build-gallery-${id}`} data-testid="build-gallery">
  <h3 id={`build-gallery-${id}`}>{t('comp_gallery_public_title')}</h3>
  {#if problem}
    <p class="muted" role="status">{t('comp_build_offline')}</p>
  {:else if entries === null}
    <p class="muted">{t('comp_build_loading')}</p>
  {:else if entries.length === 0}
    <p class="muted">{t('comp_gallery_public_none')}</p>
  {:else}
    <ul role="list">
      {#each entries as e, n (e.entry)}
        <li class="entry">
          <h4>{t('comp_gallery_entry')} {n + 1}</h4>
          <div class="photos">
            {#each e.photos as photo, i (photo)}
              <img
                src={`/files/gallery/${e.entry}/${photo}`}
                alt={`${t('comp_gallery_entry')} ${n + 1}, ${t('comp_gallery_photo')} ${i + 1}`}
                loading="lazy"
                decoding="async"
              />
            {/each}
          </div>
          {#each e.notes as note, i (i)}
            <blockquote>{note}</blockquote>
          {/each}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .gallery {
    margin-block: var(--space-3);
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .entry {
    margin-block: var(--space-3);
  }
  .entry h4 {
    margin: 0 0 var(--space-1);
  }
  .photos {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
    gap: var(--space-2);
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
