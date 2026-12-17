<script lang="ts">
  // The class badge wall in the teacher's console (badge wall spec BW-5 to BW-9, BW-11): each badge
  // the class earned with how many learners earned it, and the class total this term. Nicknames
  // are off by default and never full names; no ranking and no list of who has not earned a badge.
  // Projector mode (full screen, large, high contrast) and an A4 or A3 class poster printed from
  // this phone. The class's teachers and coaches or the organisation's admin can switch the wall
  // off for the class (set_class_badge_wall). Never public: nothing here is stored or shared.
  import type { AccountClient } from '../account/client';
  import { type ClassAward, classWall, nicknames, termTotal } from '../account/class-wall';
  import { badgeSwitchOn } from '../account/badge-switches';
  import { countPoster } from '../account/poster-count';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
    className: string;
    awards: ClassAward[];
    nicknameOf: (id: string) => string;
    off: boolean;
  }
  let { client, labels, classId, className, awards, nicknameOf, off }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const name = (id: string) => t(`badge_${id.replace(/-/g, '_')}_name`);

  // Starts from the class's setting; the switch below changes it here and in the database.
  let wallOff = $derived(off);
  let showNames = $state(false);
  let projector = $state(false);
  let printing = $state(false);
  let size = $state<'A4' | 'A3'>('A4');
  let busy = $state(false);
  let error = $state('');
  let panel = $state<HTMLElement | null>(null);

  const badges = $derived(classWall(awards));
  const total = $derived(termTotal(awards, new Date().toISOString()));
  const today = new Date().toLocaleDateString();
  const posterTitle = $derived(t('badge_class_wall_poster_title').replace('{name}', className));

  async function setOff(value: boolean) {
    busy = true;
    error = '';
    try {
      await client.rpc('set_class_badge_wall', { p_class: classId, p_off: value });
      wallOff = value;
      if (value) showNames = false;
    } catch (err) {
      error = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }

  async function openProjector() {
    projector = true;
    try {
      await panel?.requestFullscreen();
    } catch {
      // Some phones have no full screen: the large view still shows on the page.
    }
  }
  function closeProjector() {
    projector = false;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }
  function onFullscreenChange() {
    if (!document.fullscreenElement) projector = false;
  }

  function printPoster() {
    printing = true;
    document.body.classList.add('printing-class-poster');
    const done = () => {
      document.body.classList.remove('printing-class-poster');
      printing = false;
      removeEventListener('afterprint', done);
    };
    addEventListener('afterprint', done);
    requestAnimationFrame(() => {
      countPoster('class-badge-wall', size);
      window.print();
    });
  }
</script>

<svelte:document onfullscreenchange={onFullscreenChange} />

{#if badgeSwitchOn('class-wall')}
  <section class="class-wall" aria-labelledby={`cw-${classId}`}>
    <h4 id={`cw-${classId}`}>{t('badge_class_wall_title')}</h4>
    <label class="check">
      <input
        type="checkbox"
        checked={!wallOff}
        disabled={busy}
        onchange={(e) => setOff(!(e.currentTarget as HTMLInputElement).checked)}
      />
      {t('badge_class_wall_on')}
    </label>
    {#if wallOff}
      <p class="muted">{t('badge_class_wall_off_note')}</p>
    {:else if badges.length === 0}
      <p class="muted">{t('badge_class_wall_empty')}</p>
    {:else}
      <label class="check">
        <input type="checkbox" bind:checked={showNames} />
        {t('badge_class_wall_names')}
      </label>
      <p class="muted">{t('badge_class_wall_names_note')}</p>
      <div class="wall" class:projector bind:this={panel}>
        {#if projector}<h2>{className}</h2>{/if}
        <p class="total">
          {t('badge_class_wall_term').replace('{n}', String(total))}
        </p>
        <ul>
          {#each badges as b (b.badge_id)}
            <li>
              <img src={`/badges/${b.badge_id}.svg`} alt="" width="72" height="86" />
              <span class="name">{name(b.badge_id)}</span>
              <span class="count">
                {t('badge_class_wall_count').replace('{n}', String(b.count))}
              </span>
              {#if showNames}
                <span class="names">{nicknames(b.learners, nicknameOf).join(', ')}</span>
              {/if}
            </li>
          {/each}
        </ul>
        {#if projector}
          <button type="button" class="button" onclick={closeProjector}>
            {t('badge_class_wall_projector_close')}
          </button>
        {/if}
      </div>
      <p class="actions">
        <button type="button" class="button" onclick={openProjector}>
          {t('badge_class_wall_projector')}
        </button>
        {#if badgeSwitchOn('posters')}
          <label for={`cws-${classId}`}>{t('badge_class_wall_size')}</label>
          <select id={`cws-${classId}`} bind:value={size}>
            <option value="A4">A4</option>
            <option value="A3">A3</option>
          </select>
          <button type="button" class="button" onclick={printPoster}>
            {t('badge_class_wall_print')}
          </button>
        {/if}
      </p>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
{/if}

{#if printing}
  <div class="class-poster" class:a3={size === 'A3'} aria-hidden="true">
    <h2>{posterTitle}</h2>
    <p>{today} · {t('badge_class_wall_term').replace('{n}', String(total))}</p>
    <ul>
      {#each badges as b (b.badge_id)}
        <li>
          <img src={`/badges/${b.badge_id}.svg`} alt="" width="120" height="144" />
          <strong>{name(b.badge_id)}</strong>
          <span>{t('badge_class_wall_count').replace('{n}', String(b.count))}</span>
          {#if showNames}<span class="names">
              {nicknames(b.learners, nicknameOf).join(', ')}
            </span>{/if}
        </li>
      {/each}
    </ul>
    <p class="footer">{t('badge_wall_poster_footer')}</p>
  </div>
{/if}

<style>
  .class-wall {
    margin: var(--space-4) 0;
  }
  .wall ul,
  .class-poster ul {
    list-style: none;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
    gap: var(--space-4);
  }
  .wall li,
  .class-poster li {
    display: grid;
    justify-items: center;
    text-align: center;
    gap: 0.25rem;
  }
  .name {
    font-weight: 600;
  }
  .count {
    font-size: 0.875rem;
  }
  .names {
    font-size: 0.875rem;
    overflow-wrap: anywhere;
  }
  .total {
    font-weight: 600;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2, 0.5rem);
  }
  /* Projector mode (BW-6): large, high contrast, readable from the back of the classroom. */
  .wall.projector {
    position: fixed;
    inset: 0;
    z-index: 50;
    overflow: auto;
    padding: 2rem;
    background: #fff; /* real colour: the projected page stays white */
    color: #0b2e33; /* real colour: dark ink, readable from the back */
    font-size: 1.75rem;
  }
  .wall.projector h2 {
    color: var(--color-text);
    font-size: 3rem;
    margin: 0 0 1rem;
  }
  .wall.projector ul {
    grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
    gap: 2rem;
  }
  .wall.projector img {
    width: 10rem;
    height: auto;
  }
  .wall.projector .count,
  .wall.projector .names {
    font-size: 1.5rem;
  }
  .class-poster {
    display: none;
  }
  /* The class poster prints alone, on A4 or A3 (BW-7). */
  @media print {
    @page {
      size: A4;
      margin: 12mm;
    }
    @page class-a3 {
      size: A3;
      margin: 15mm;
    }
    :global(body.printing-class-poster *) {
      visibility: hidden;
    }
    :global(body.printing-class-poster .class-poster),
    :global(body.printing-class-poster .class-poster *) {
      visibility: visible;
    }
    :global(body.printing-class-poster .class-poster) {
      display: block;
      position: absolute;
      inset: 0;
      background: #fff; /* real colour: printed paper */
      color: #0b2e33; /* real colour: printed ink */
      text-align: center;
    }
    .class-poster.a3 {
      page: class-a3;
    }
    .class-poster h2 {
      color: var(--color-text);
      font-size: 28pt;
    }
    .class-poster ul {
      grid-template-columns: repeat(4, 1fr);
      gap: 8mm;
    }
    .class-poster li {
      break-inside: avoid;
    }
    .class-poster .footer {
      margin-top: 10mm;
      color: #087e8b; /* real colour: printed petrol (brand §2.5) */
      font-weight: 600;
    }
  }
</style>
