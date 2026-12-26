<script lang="ts">
  // The public newsletter archive (newsletter spec NL-9): one month's issues, adult edition, for
  // anyone. The last copy of each month opened stays on the phone for reading with no signal.
  import { onMount } from 'svelte';
  import { safeHref, sponsorLast } from '../news/news';
  import SponsorBlock from './SponsorBlock.svelte';
  import { type Archive, archiveHref, loadArchive, monthFrom } from '../newsletter/archive';
  import { flipbookHref, stemBriefHref } from '../newsletter/flipbook';

  interface Props {
    labels: Record<string, string>;
    lang: string;
  }
  let { labels, lang }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const prefix = lang === 'en' ? '' : `/${lang}`;

  let month = $state<string | null>(null);
  let archive = $state<Archive | null>(null);
  let offline = $state(false);
  let failed = $state(false);

  onMount(async () => {
    month = monthFrom(location.pathname, location.search);
    if (!month) {
      failed = true;
      return;
    }
    let store: Storage | null;
    try {
      store = window.localStorage;
    } catch {
      store = null;
    }
    const got = await loadArchive(fetch, store, month, lang);
    if (!got) failed = true;
    else {
      archive = got.archive;
      offline = got.offline;
    }
  });

  const monthName = (m: string) => {
    const [y, mo] = m.split('-').map(Number);
    return new Date(Date.UTC(y ?? 2000, (mo ?? 1) - 1, 1)).toLocaleDateString(
      lang === 'en' ? 'en-ZA' : lang,
      { month: 'long', year: 'numeric', timeZone: 'UTC' }
    );
  };
</script>

{#if failed}
  <p>{t('newsletter_archive_missing')}</p>
{:else if archive === null || month === null}
  <p>{t('newsletter_archive_loading')}</p>
{:else}
  {#if offline}<p class="muted">{t('newsletter_archive_offline')}</p>{/if}
  <p class="muted">{monthName(month)}</p>
  {#if archive.issues.length === 0}
    <p>{t('newsletter_archive_empty')}</p>
  {/if}
  {#each archive.issues as issue, i (i)}
    <article class="issue" aria-labelledby={`issue-${String(i)}`}>
      {#if issue.special > 0}<p class="muted">{t('news_special')}</p>{/if}
      <h2 id={`issue-${String(i)}`}>{issue.title}</h2>
      {#each sponsorLast(issue.blocks) as block, j (j)}
        {#if block.type === 'headline'}
          <h3>{block.text}</h3>
        {:else if block.type === 'text'}
          <p>{block.text}</p>
        {:else if block.type === 'items'}
          <ul class="items">
            {#each block.items ?? [] as item, k (k)}
              {@const href = safeHref(item.href, false, prefix)}
              <li>
                {#if item.title}
                  {#if href}<a {href}><strong>{item.title}</strong></a>{:else}<strong>
                      {item.title}
                    </strong>{/if}
                {/if}
                {#if item.text}<span>{item.text}</span>{/if}
              </li>
            {/each}
          </ul>
        {:else if block.type === 'button'}
          {@const href = safeHref(block.href, false, prefix)}
          {#if href}<p><a class="button" {href}>{block.text}</a></p>{/if}
        {:else if block.type === 'sponsor'}
          <SponsorBlock {block} label={t('news_sponsor_label')} />
        {/if}
      {/each}
      <p class="booklet">
        <a href={flipbookHref(month, issue.special, lang)}>{t('newsletter_archive_flipbook')}</a>
        ·
        <a href={`${archiveHref(month, lang)}?view=booklet&issue=${String(issue.special)}`}>
          {t('newsletter_archive_booklet')}
        </a>
        {#if issue.brief?.title}
          ·
          <!-- NL-49: the STEM Brief's open address, the link to share. -->
          <a href={stemBriefHref(month, issue.special, lang)}>
            {t('newsletter_archive_stem_brief')}
          </a>
        {/if}
      </p>
    </article>
  {/each}
  <p><a href={`${prefix}/newsletter/`}>{t('newsletter_archive_subscribe')}</a></p>
  {#if archive.months.length > 1}
    <h2 class="older">{t('newsletter_archive_months')}</h2>
    <ul class="months">
      {#each archive.months as m (m)}
        <li>
          {#if m === month}
            <span aria-current="page">{monthName(m)}</span>
          {:else}
            <a href={archiveHref(m, lang)}>{monthName(m)}</a>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
{/if}

<style>
  .issue {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2) var(--space-3);
    margin-block: var(--space-2);
  }
  .issue h2 {
    margin-top: 0;
  }
  .items {
    padding-left: 1.25rem;
  }
  .items li {
    margin-block: var(--space-1, 0.25rem);
  }
  .items span {
    display: block;
  }
  .older {
    font-size: 1.125rem;
  }
  .months li {
    min-height: 2.75rem;
    display: flex;
    align-items: center;
  }
</style>
