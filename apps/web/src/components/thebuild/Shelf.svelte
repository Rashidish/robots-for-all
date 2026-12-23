<script lang="ts">
  // My magazines (docs/specs/the-build.md TB-11): every published issue as a cover on a night
  // shelf (night in both modes, hand-off §3d), the issues opened on this device marked as kept,
  // "n issues collected", and empty slots for the months still to come this year. With no signal
  // the shelf shows the issues kept on this device.
  import { onMount } from 'svelte';
  import { whoEnters } from '../../competitions/entrant';
  import RegisterAsk from '../RegisterAsk.svelte';
  import { registerAsks } from '../../access/register-ask';
  import {
    type ShelfIssue,
    collected,
    comingSlots,
    fetchShelf,
    issueHref
  } from '../../thebuild/reader';

  interface Props {
    labels: Record<string, string>;
    lang: string;
  }
  let { labels, lang }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  /** Registration-only area: ask to register in the try gate's words (AP-a2c). */
  const asks = registerAsks(t);
  const fill = (key: string, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t(key));
  const prefix = lang === 'en' ? '' : `/${lang}`;

  let issues = $state<ShelfIssue[]>([]);
  let kept = $state<string[]>([]);
  let status = $state<'loading' | 'ready' | 'signed-out' | 'forbidden'>('loading');
  let offline = $state(false);
  const coming = $derived(comingSlots(issues.find((i) => !i.special)?.month, new Date()));
  const keyOf = (i: { month: string; special: number }) =>
    `${i.month}${i.special ? `-s${i.special}` : ''}`;

  const monthName = (month: string) =>
    new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
      new Date(`${month}-01T12:00:00Z`)
    );

  onMount(async () => {
    try {
      kept = collected(window.localStorage);
    } catch {
      kept = [];
    }
    const reader = await whoEnters();
    if (!reader) {
      status = 'signed-out';
      return;
    }
    try {
      issues = await fetchShelf(fetch, reader.token, lang);
      status = 'ready';
    } catch (e) {
      if (e instanceof Error && e.message === 'not-for-you') {
        status = 'forbidden';
        return;
      }
      // No signal: the issues opened on this device.
      offline = true;
      issues = kept.map((k) => ({
        month: k.slice(0, 7),
        special: k.length > 7 ? Number(k.slice(9)) : 0,
        number: null,
        published_at: '',
        lang,
        cover_line: null,
        cover: null,
        cover_alt: null
      }));
      status = 'ready';
    }
  });
</script>

{#if status === 'loading'}
  <p>{t('build_flip_loading')}</p>
{:else if status === 'signed-out'}
  {#if asks}
    <RegisterAsk
      {t}
      lead={t('build_flip_signed_out')}
      learnerHref={`${prefix}/class/`}
      adultHref={`${prefix}/account/`}
    />
  {:else}
    <p>{t('build_flip_signed_out')}</p>
    <p>
      <a href={`${prefix}/class/`}>{t('news_signin_learner')}</a> ·
      <a href={`${prefix}/account/`}>{t('news_signin_adult')}</a>
    </p>
  {/if}
{:else if status === 'forbidden'}
  <p>{t('build_flip_forbidden')}</p>
{:else}
  <section class="shelf" aria-labelledby="shelf-count">
    <p id="shelf-count" class="count">
      {kept.length === 1
        ? t('build_shelf_collected_one')
        : fill('build_shelf_collected', { n: kept.length })}
    </p>
    {#if offline}<p class="note">{t('build_shelf_offline')}</p>{/if}
    {#if issues.length === 0}
      <p>{t('build_shelf_empty')}</p>
    {/if}
    <ul class="covers">
      {#each issues as issue (keyOf(issue))}
        <li>
          <a class="cover" href={issueHref(prefix, issue.month, issue.special)}>
            {#if issue.cover}
              <img src={issue.cover} alt={issue.cover_alt ?? ''} loading="lazy" />
            {:else}
              <span class="blank" aria-hidden="true"></span>
            {/if}
            <span class="title">
              {issue.special
                ? t('build_shelf_special')
                : issue.number
                  ? fill('build_issue', { number: issue.number, month: monthName(issue.month) })
                  : monthName(issue.month)}
            </span>
            {#if issue.cover_line}<span class="line">{issue.cover_line}</span>{/if}
            {#if kept.includes(keyOf(issue))}
              <span class="kept">{t('build_shelf_kept')}</span>
            {/if}
          </a>
        </li>
      {/each}
      {#if !offline}
        {#each Array.from({ length: coming }, (_, i) => i) as i (i)}
          <li class="slot"><span>{t('build_shelf_coming')}</span></li>
        {/each}
      {/if}
    </ul>
  </section>
{/if}

<style>
  .shelf {
    background: var(--color-build-night-1);
    color: var(--color-build-on-night);
    border-radius: var(--radius-card, 12px);
    padding: 1rem;
  }
  .count {
    margin: 0 0 0.5rem;
    font-weight: 700;
    font-size: 1.1rem;
  }
  .note {
    margin: 0 0 0.5rem;
    color: var(--color-build-on-night-muted);
  }
  .covers {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
    gap: 0.75rem;
  }
  .cover {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    color: var(--color-build-on-night);
    text-decoration: none;
    border-radius: 8px;
    padding: 0.25rem;
  }
  .cover:focus-visible {
    outline: 3px solid var(--color-build-gold);
    outline-offset: 2px;
  }
  .cover img,
  .blank {
    display: block;
    inline-size: 100%;
    aspect-ratio: 148 / 210;
    object-fit: cover;
    border-radius: 6px;
    background: var(--color-build-night-2);
  }
  .title {
    font-weight: 700;
    text-decoration: underline;
  }
  .line {
    font-size: 0.85rem;
  }
  .kept {
    align-self: flex-start;
    font-size: 0.8rem;
    font-weight: 700;
    padding: 0.1rem 0.5rem;
    border-radius: 999px;
    background: var(--color-build-gold);
    color: var(--color-build-on-gold);
  }
  .slot {
    display: flex;
    align-items: center;
    justify-content: center;
    aspect-ratio: 148 / 210;
    border: 2px dashed var(--color-build-night-3);
    border-radius: 6px;
    color: var(--color-build-on-night-muted);
    font-size: 0.85rem;
    text-align: center;
    padding: 0.5rem;
  }
</style>
