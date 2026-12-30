<script lang="ts">
  // My badge wall (badge wall spec BW-1 to BW-3, BW-10, BW-12): every badge this learner earned,
  // big, newest first, with the date; those earned since the last visit glow once; up to 6 next
  // badges as grey outlines with what is still to do, each opening the lesson that leads there.
  // Grades R–2 get the Junior wall: pictures only, large, each name spoken when tapped. Works
  // offline from the copy kept on this phone. Never ranks or compares learners (BW-8).
  // APR-18 (APR-d2): every other badge later, in grey with how to earn it (the first 12, then
  // See all), and Print poster with the nickname only (the parent's view keeps the certificate
  // name); printed from this phone, nothing stored.
  import { BONA, entrance } from '../character/bona';
  import { onMount, untrack } from 'svelte';
  import type { BadgeRecord, LessonFacts, Rule } from '../../../../packages/badges/src/badge';
  import { sheetBoxes, type SheetSummary } from '../lessons/answers';
  import {
    type Award,
    isJunior,
    LATER_SHOWN,
    type LaterBadge,
    laterBadges,
    type NextBadge,
    nextBadges,
    readCopy,
    saveCopy,
    shownAwards,
    todoKey,
    type WallCopy,
    wall
  } from '../learner/badge-wall';
  import { browserSpeaker } from '../junior/one-voice';
  import { badgeSwitchOn } from '../account/badge-switches';
  import { printPoster } from '../account/print-poster';
  import BadgePoster from './BadgePoster.svelte';

  interface Props {
    labels: Record<string, string>;
    learnerId: string;
    /** The learner's nickname: the only name on their poster. */
    nickname: string;
    token: string;
    /** The awards My page fetched; empty while offline. */
    awards: Award[];
    /** Told each time the phone's copy changes (My page's timeline and certificates read it). */
    oncopy?: (copy: WallCopy) => void;
  }
  let { labels, learnerId, nickname, token, awards, oncopy }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const name = (id: string) => t(`badge_${id.replace(/-/g, '_')}_name`);
  const about = (id: string) => t(`badge_${id.replace(/-/g, '_')}_about`);
  const date = (iso: string) => new Date(iso).toLocaleDateString();

  const storage = (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })();
  let copy = $state<WallCopy>(readCopy(storage, learnerId));
  // The last visit decides what glows this time; this visit is saved for next time.
  const seenBefore = copy.seenAt;
  let rules = $state<{ id: string; rule: Rule }[]>([]);
  let lessons = $state<LessonFacts[]>([]);
  let boxes = $state<Record<string, number>>({});
  let open = $state<string | null>(null);

  // With the Badge wall switch off (BW-11), earned badges are listed plainly: no glow, no next.
  const full = badgeSwitchOn('badge-wall');
  const shown = $derived(shownAwards(awards, copy));
  const earned = $derived(wall(shown, full ? seenBefore : null));
  const junior = $derived(isJunior(copy.grade));
  const next = $derived<NextBadge[]>(
    junior || !full
      ? []
      : nextBadges(rules, new Set(shown.map((a) => a.badge_id)), copy.records, boxes, lessons)
  );

  const later = $derived<LaterBadge[]>(
    junior || !full
      ? []
      : laterBadges(
          rules,
          new Set(shown.map((a) => a.badge_id)),
          next,
          copy.records,
          boxes,
          lessons
        )
  );
  let allLater = $state(false);
  const laterShown = $derived(allLater ? later : later.slice(0, LATER_SHOWN));
  /** How to earn a later badge: what is still to do when lessons lead there, else its own words. */
  const howTo = (b: LaterBadge) => (b.left === null ? about(b.id) : todo({ ...b, left: b.left }));
  let printing = $state(false);
  const posterOn = badgeSwitchOn('posters');

  const todo = (n: Pick<NextBadge, 'kind' | 'left' | 'phase' | 'stage'>) =>
    t(todoKey(n.kind))
      .replace('{left}', String(n.left))
      .replace('{phase}', String(n.phase ?? ''))
      .replace('{stage}', String(n.stage ?? ''));

  const speaker = browserSpeaker(
    (typeof document !== 'undefined' && document.documentElement.lang) || 'en'
  );
  const say = (id: string) => {
    speaker.cancel();
    speaker.speak(name(id), () => undefined);
  };

  const keep = (change: Partial<WallCopy>) => {
    copy = { ...copy, ...change };
    saveCopy(storage, learnerId, copy);
    oncopy?.(copy);
  };

  $effect(() => {
    const now = awards;
    if (now.length > 0) untrack(() => keep({ awards: now }));
  });

  onMount(() => {
    keep({ seenAt: new Date().toISOString() });
    const get = async (url: string, auth: boolean) => {
      try {
        const res = await fetch(url, {
          headers: auth
            ? { authorization: `Bearer ${token}`, accept: 'application/json' }
            : { accept: 'application/json' }
        });
        return res.ok ? ((await res.json()) as unknown) : null;
      } catch {
        return null;
      }
    };
    void (async () => {
      const [index, sheets, me, records] = await Promise.all([
        get('/badges.json', false),
        get('/sheets.json', false),
        get(`/db/rest/v1/learners?select=grade&id=eq.${encodeURIComponent(learnerId)}`, true),
        get(
          '/db/rest/v1/sheet_records?select=lesson_id,sheet_code,steps_done,i_can,built_working,recorded_at&revoked_at=is.null',
          true
        )
      ]);
      if (index && typeof index === 'object') {
        const i = index as { badges?: { id: string; rule: Rule }[]; lessons?: LessonFacts[] };
        rules = i.badges ?? [];
        lessons = i.lessons ?? [];
      }
      const byCode = (sheets as { sheets?: Record<string, SheetSummary> } | null)?.sheets;
      if (byCode && typeof byCode === 'object') {
        boxes = Object.fromEntries(Object.entries(byCode).map(([c, s]) => [c, sheetBoxes(s)]));
      }
      const grade = Array.isArray(me) ? (me[0] as { grade?: unknown } | undefined)?.grade : null;
      keep({
        ...(typeof grade === 'number' ? { grade } : {}),
        ...(Array.isArray(records) ? { records: records as BadgeRecord[] } : {})
      });
    })();
  });
</script>

<section class="wall" class:junior aria-labelledby="wall-title">
  <h3 id="wall-title">{t('badge_wall_title')}</h3>
  {#if earned.length === 0}
    <p>{t('badge_wall_empty')}</p>
  {:else if junior}
    <ul class="grid">
      {#each earned as b (b.badge_id)}
        <li>
          <button
            type="button"
            class:fresh={b.fresh}
            aria-label={`${name(b.badge_id)}, ${t('badge_wall_earned')} ${date(b.awarded_at)}`}
            onclick={() => say(b.badge_id)}
          >
            <img src={`/badges/${b.badge_id}.svg`} alt="" width="120" height="144" />
            {#if b.fresh}<span
                class="char-ent seen bona-ent"
                aria-hidden="true"
                use:entrance={'badge-new'}
              >
                <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own art file -->
                {@html BONA}
              </span>{/if}
          </button>
        </li>
      {/each}
    </ul>
  {:else}
    <ul class="grid">
      {#each earned as b (b.badge_id)}
        <li>
          <button
            type="button"
            class="badge"
            class:fresh={b.fresh}
            aria-expanded={open === b.badge_id}
            onclick={() => (open = open === b.badge_id ? null : b.badge_id)}
          >
            <span class="ring">
              <img src={`/badges/${b.badge_id}.svg`} alt="" width="96" height="115" />
            </span>
            <span class="name">{name(b.badge_id)}</span>
            <span class="date">{t('badge_wall_earned')} {date(b.awarded_at)}</span>
            {#if b.fresh}<span class="new">
                <span class="char-ent seen bona-ent" aria-hidden="true" use:entrance={'badge-new'}>
                  <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own art file -->
                  {@html BONA}
                </span>{t('badge_wall_new')}
              </span>{/if}
          </button>
          {#if open === b.badge_id}<p class="about">{about(b.badge_id)}</p>{/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if next.length > 0}
    <h4>{t('badge_wall_next')}</h4>
    <ul class="grid next">
      {#each next as n (n.id)}
        <li>
          <a href={`/lessons/${n.lesson}/`}>
            <span class="ring">
              <img src={`/badges/${n.id}.svg`} alt="" width="72" height="86" />
            </span>
            <span class="name">{name(n.id)}</span>
            <span class="date">{todo(n)}</span>
          </a>
        </li>
      {/each}
    </ul>
  {/if}

  {#if later.length > 0}
    <h4>{t('badge_wall_later')}</h4>
    <ul class="grid later" id="later-badges">
      {#each laterShown as b (b.id)}
        <li>
          <img src={`/badges/${b.id}.svg`} alt="" width="56" height="67" />
          <span class="name">{name(b.id)}</span>
          <span class="date">{howTo(b)}</span>
        </li>
      {/each}
    </ul>
    {#if later.length > LATER_SHOWN}
      <p>
        <button
          type="button"
          class="see-all"
          aria-expanded={allLater}
          aria-controls="later-badges"
          onclick={() => (allLater = !allLater)}
        >
          {allLater
            ? t('badge_wall_see_fewer')
            : t('badge_wall_see_all').replace('{n}', String(later.length))}
        </button>
      </p>
    {/if}
  {/if}

  {#if earned.length > 0 && posterOn}
    <p class="actions">
      <button type="button" class="button" onclick={() => printPoster((p) => (printing = p))}>
        {t('badge_wall_print_poster')}
      </button>
    </p>
  {/if}
</section>

{#if printing}
  <BadgePoster
    title={t('badge_wall_poster_title').replace('{name}', nickname)}
    footer={t('badge_wall_poster_footer')}
    badges={earned.map((b) => ({
      id: b.badge_id,
      name: name(b.badge_id),
      date: date(b.awarded_at)
    }))}
  />
{/if}

<style>
  /* Bona beside the words (CHAR-ENT, character/bona.ts). */
  .bona-ent {
    flex: none;
    display: inline-block;
    inline-size: 34px;
  }
  .bona-ent :global(svg) {
    display: block;
    inline-size: 100%;
    block-size: auto;
    overflow: visible;
  }

  .grid {
    list-style: none;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
    gap: var(--space-4);
  }
  .grid li {
    display: grid;
    justify-items: center;
    text-align: center;
  }
  .badge,
  .junior button,
  .next a {
    display: grid;
    justify-items: center;
    gap: 0.25rem;
    min-height: 44px;
    padding: 0.5rem;
    border: 2px solid transparent;
    border-radius: 0.75rem;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
    text-decoration: none;
  }
  .junior .grid {
    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
  }
  .junior button {
    padding: 0.75rem;
    border-color: var(--color-border);
  }
  .name {
    font-weight: 600;
  }
  .date {
    font-size: 0.875rem;
  }
  .new {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    background: var(--color-gold-tint);
    color: var(--color-on-gold);
    border-radius: 999px;
    padding: 0 0.5rem;
    font-size: 0.875rem;
    font-weight: 600;
  }
  .about {
    margin: 0;
    font-size: 0.875rem;
  }
  .fresh {
    border-color: var(--color-gold);
    animation: glow 1.2s ease-in-out 2;
  }
  @keyframes glow {
    50% {
      box-shadow: 0 0 0 6px var(--color-gold-tint);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .fresh {
      animation: none;
    }
  }
  /* Earned badges in gold rings (all pages revamp APR-18), as on the signed-in Home (APR-12). */
  .ring {
    display: grid;
    place-items: center;
    width: 5.5rem;
    height: 5.5rem;
    border: 3px solid var(--color-gold);
    border-radius: 50%;
    background: var(--color-ticket);
  }
  .ring img {
    width: 3.5rem;
    height: auto;
  }
  /* Next badges: grey pictures in dashed rings until earned (BW-2, APR-18). */
  .next img {
    filter: grayscale(1);
    opacity: 0.45;
  }
  .next .ring {
    border: 2px dashed var(--color-accent);
    background: transparent;
  }
  .next .date {
    color: var(--color-text);
  }
  /* Later badges (APR-18): grey pictures, smaller, no ring, with how to earn them. */
  .later li {
    gap: 0.25rem;
    padding: 0.5rem;
  }
  .later img {
    filter: grayscale(1);
    opacity: 0.45;
  }
  .later .name {
    color: var(--color-muted);
  }
  .later .date {
    color: var(--color-muted);
  }
  .see-all {
    min-height: var(--tap);
    padding: var(--space-2) var(--space-4);
    border: 2px solid var(--color-accent);
    border-radius: var(--radius-button);
    color: var(--color-accent);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
</style>
