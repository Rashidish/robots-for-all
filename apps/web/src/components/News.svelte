<script lang="ts">
  // The News page (newsletter spec NL-0): this month's issue open, older ones folded. A learner's
  // session reads the child edition, an adult the adult one. The last list is kept on the phone
  // for each reader, so it opens with no signal. The dot in the bottom menu can be switched off.
  import { onMount } from 'svelte';
  import { whoEnters } from '../competitions/entrant';
  import RegisterWays from './RegisterWays.svelte';
  import SponsorBlock from './SponsorBlock.svelte';
  import {
    fetchIssues,
    type Issue,
    markSeen,
    MUTE,
    type Reader,
    safeHref,
    visibleBlocks
  } from '../news/news';

  interface Props {
    labels: Record<string, string>;
    lang: string;
    /** The child edition's sub-switch (MOD-g4q); off, a learner is told and nothing is fetched. */
    childEdition?: boolean;
  }
  let { labels, lang, childEdition = true }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const prefix = lang === 'en' ? '' : `/${lang}`;

  let reader = $state<Reader | null>(null);
  let issues = $state<Issue[] | null>(null);
  let offline = $state(false);
  let signedOut = $state(false);
  let muted = $state(false);
  let childOff = $state(false);

  const cacheKey = (r: Reader) => `rfa-news-cache:${r.owner}`;
  function store(): Storage | null {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  onMount(async () => {
    const s = store();
    muted = !!s?.getItem(MUTE);
    reader = await whoEnters();
    if (!reader) {
      signedOut = true;
      return;
    }
    if (!childEdition && reader.owner.startsWith('learner:')) {
      // The phone's kept list is left alone, so switching it back on shows it again.
      childOff = true;
      delete document.documentElement.dataset['news'];
      return;
    }
    try {
      issues = await fetchIssues(fetch, reader, lang);
      s?.setItem(cacheKey(reader), JSON.stringify(issues));
    } catch {
      offline = true;
      try {
        issues = JSON.parse(s?.getItem(cacheKey(reader)) ?? '[]') as Issue[];
      } catch {
        issues = [];
      }
    }
    if (s) markSeen(s, issues);
    delete document.documentElement.dataset['news'];
  });

  function setMuted(on: boolean) {
    muted = on;
    const s = store();
    if (on) s?.setItem(MUTE, '1');
    else s?.removeItem(MUTE);
  }

  const monthName = (issue: Issue) => {
    const [y, mo] = issue.month.split('-').map(Number);
    return new Date(Date.UTC(y ?? 2000, (mo ?? 1) - 1, 1)).toLocaleDateString(
      lang === 'en' ? 'en-ZA' : lang,
      { month: 'long', year: 'numeric', timeZone: 'UTC' }
    );
  };
  const child = (issue: Issue) => issue.edition === 'child';
</script>

{#snippet body(issue: Issue)}
  {#each visibleBlocks(issue) as block, i (i)}
    {#if block.type === 'headline'}
      <h3>{block.text}</h3>
    {:else if block.type === 'text'}
      <p>{block.text}</p>
    {:else if block.type === 'items'}
      <ul class="items">
        {#each block.items ?? [] as item, j (j)}
          {@const href = safeHref(item.href, child(issue), prefix)}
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
      {@const href = safeHref(block.href, child(issue), prefix)}
      {#if href}<p><a class="button" {href}>{block.text}</a></p>{/if}
    {:else if block.type === 'sponsor'}
      <SponsorBlock {block} label={t('news_sponsor_label')} />
    {/if}
  {/each}
{/snippet}

{#if signedOut}
  <!-- The newsletter needs registering (access and profile AP-3, AP-a2c2). -->
  <RegisterWays
    reason={t('news_signed_out')}
    {labels}
    learnerHref={`${prefix}/class/`}
    adultHref={`${prefix}/account/`}
  />
{:else if childOff}
  <p>{t('news_child_off')}</p>
{:else if issues === null}
  <p>{t('news_loading')}</p>
{:else}
  {#if offline}<p class="muted">{t('news_offline')}</p>{/if}
  {#if issues.length === 0}
    <p class="muted">{t('news_empty')}</p>
  {:else}
    {#each issues as issue, i (issue.id)}
      {#if i === 0}
        <article class="issue" aria-labelledby={`issue-${issue.id}`}>
          <p class="muted">
            {monthName(issue)}{#if issue.special > 0}
              · {t('news_special')}{/if}
          </p>
          <h2 id={`issue-${issue.id}`}>{issue.title}</h2>
          {@render body(issue)}
        </article>
        {#if issues.length > 1}<h2 class="older">{t('news_older')}</h2>{/if}
      {:else}
        <details class="issue">
          <summary>
            <span class="muted">{monthName(issue)}</span>
            <strong>{issue.title}</strong>
          </summary>
          {@render body(issue)}
        </details>
      {/if}
    {/each}
  {/if}
  <label class="mute">
    <input
      type="checkbox"
      checked={muted}
      onchange={(e) => setMuted((e.currentTarget as HTMLInputElement).checked)}
    />
    {t('news_mute')}
  </label>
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
  summary {
    display: flex;
    flex-direction: column;
    cursor: pointer;
    min-height: 2.75rem;
    justify-content: center;
  }
  .older {
    font-size: 1.125rem;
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
  .mute {
    display: flex;
    gap: var(--space-1, 0.25rem);
    align-items: center;
    min-height: 2.75rem;
  }
</style>
