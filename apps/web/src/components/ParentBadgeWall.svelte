<script lang="ts">
  // A child's badge wall for their parent (badge wall spec BW-4): every badge earned, newest first,
  // with dates; Save as picture (a PNG drawn on this phone) and Print poster (A4, printed from this
  // phone). Both carry the child's nickname only; nothing is sent to us or stored by us. Never
  // public, never compared with other children (BW-8, BW-9).
  // The poster with the certificate name (BW-b2) is a PDF made by the certificate service, the
  // only holder of the name key (ADR-0015); the account page asks for it, online only.
  import { wall } from '../learner/badge-wall';
  import { drawWall, pictureName } from '../account/badge-picture';
  import { badgeSwitchOn } from '../account/badge-switches';
  import { countPoster } from '../account/poster-count';

  interface Props {
    labels: Record<string, string>;
    nickname: string;
    awards: { id?: string; badge_id: string; awarded_at: string }[];
    /** Asks the certificate service for the poster with the certificate name (BW-b2). */
    onnamedposter?: (awards: string[]) => Promise<void>;
  }
  let { labels, nickname, awards, onnamedposter }: Props = $props();
  /** The award ids for the named poster, newest first (the service draws the newest 20). */
  const awardIds = $derived(
    [...awards]
      .sort((a, b) => b.awarded_at.localeCompare(a.awarded_at))
      .flatMap((a) => (a.id ? [a.id] : []))
      .slice(0, 60)
  );
  async function namedPoster() {
    if (!onnamedposter) return;
    busy = true;
    note = '';
    try {
      await onnamedposter(awardIds);
    } finally {
      busy = false;
    }
  }
  const t = (key: string) => labels[key] ?? key;
  const name = (id: string) => t(`badge_${id.replace(/-/g, '_')}_name`);
  const date = (iso: string) => new Date(iso).toLocaleDateString();
  const earned = $derived(wall(awards, null));
  const title = $derived(t('badge_wall_poster_title').replace('{name}', nickname));
  let busy = $state(false);
  let note = $state('');
  let printing = $state(false);

  async function savePicture() {
    busy = true;
    note = '';
    try {
      const png = await drawWall(
        title,
        t('badge_wall_poster_footer'),
        earned.map((b) => ({ id: b.badge_id, name: name(b.badge_id), date: date(b.awarded_at) }))
      );
      if (!png) {
        note = t('badge_wall_picture_failed');
        return;
      }
      const url = URL.createObjectURL(png);
      const a = document.createElement('a');
      a.href = url;
      a.download = pictureName(nickname);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      note = t('badge_wall_picture_saved');
    } finally {
      busy = false;
    }
  }

  function printPoster() {
    printing = true;
    document.body.classList.add('printing-poster');
    const done = () => {
      document.body.classList.remove('printing-poster');
      printing = false;
      removeEventListener('afterprint', done);
    };
    addEventListener('afterprint', done);
    // Let the poster render before the print dialog opens.
    requestAnimationFrame(() => {
      countPoster('badge-wall', 'A4');
      window.print();
    });
  }
</script>

{#if earned.length > 0 && badgeSwitchOn('badge-wall')}
  <section class="parent-wall" aria-label={t('badge_wall_child')}>
    <ul class="grid">
      {#each earned as b (b.badge_id)}
        <li>
          <img src={`/badges/${b.badge_id}.svg`} alt="" width="72" height="86" />
          <span class="name">{name(b.badge_id)}</span>
          <span class="date">{t('badge_wall_earned')} {date(b.awarded_at)}</span>
        </li>
      {/each}
    </ul>
    {#if badgeSwitchOn('posters')}
      <p class="actions">
        <button type="button" class="button" disabled={busy} onclick={savePicture}>
          {t('badge_wall_save_picture')}
        </button>
        <button type="button" class="button" disabled={busy} onclick={printPoster}>
          {t('badge_wall_print_poster')}
        </button>
        {#if onnamedposter && awardIds.length > 0}
          <button type="button" class="button" disabled={busy} onclick={namedPoster}>
            {t('badge_wall_poster_named')}
          </button>
        {/if}
      </p>
      {#if onnamedposter && awardIds.length > 0}
        <p class="note">{t('badge_wall_poster_named_note')}</p>
      {/if}
    {/if}
    {#if note}<p role="status">{note}</p>{/if}
  </section>
{/if}

{#if printing}
  <div class="poster" aria-hidden="true">
    <h2>{title}</h2>
    <ul>
      {#each earned as b (b.badge_id)}
        <li>
          <img src={`/badges/${b.badge_id}.svg`} alt="" width="140" height="168" />
          <strong>{name(b.badge_id)}</strong>
          <span>{date(b.awarded_at)}</span>
        </li>
      {/each}
    </ul>
    <p class="footer">{t('badge_wall_poster_footer')}</p>
  </div>
{/if}

<style>
  .note {
    font-size: 0.875rem;
  }
  .grid {
    list-style: none;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
    gap: var(--space-4);
  }
  .grid li {
    display: grid;
    justify-items: center;
    text-align: center;
    gap: 0.25rem;
  }
  .name {
    font-weight: 600;
  }
  .date {
    font-size: 0.875rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2, 0.5rem);
  }
  .poster {
    display: none;
  }
  /* The poster prints alone, on A4, the badges three to a row. */
  @media print {
    @page {
      size: A4;
      margin: 12mm;
    }
    :global(body.printing-poster *) {
      visibility: hidden;
    }
    :global(body.printing-poster .poster),
    :global(body.printing-poster .poster *) {
      visibility: visible;
    }
    :global(body.printing-poster .poster) {
      display: block;
      position: absolute;
      inset: 0;
      background: #fff; /* real colour: printed paper */
      color: #0b2e33; /* real colour: printed ink */
      text-align: center;
    }
    .poster h2 {
      color: var(--color-text);
      font-size: 28pt;
    }
    .poster ul {
      list-style: none;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8mm;
    }
    .poster li {
      display: grid;
      justify-items: center;
      break-inside: avoid;
    }
    .poster .footer {
      margin-top: 10mm;
      color: #087e8b; /* real colour: printed petrol (brand §2.5) */
      font-weight: 600;
    }
  }
</style>
