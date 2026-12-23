<script lang="ts">
  // The text-only view (docs/specs/the-build.md TB-18, hand-off §3c): every story of the issue
  // as plain text, page by page, in the phone's own colours; no pictures, no page layout, and
  // under 100 KB. Linked from the flipbook's first focus stop. The quiz answers stay folded.
  import RegisterWays from '../RegisterWays.svelte';
  import { onMount } from 'svelte';
  import { type BuildIssue, edition } from '../../thebuild/reader';
  import { magazineAddress, openIssue } from '../../thebuild/open';
  import { readingStories } from '../../thebuild/stories';

  interface Props {
    labels: Record<string, string>;
    lang: string;
  }
  let { labels, lang }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t(key));
  const prefix = lang === 'en' ? '' : `/${lang}`;
  const TITLES = [
    'build_cover_story',
    'build_inside',
    'build_did',
    'build_cover_story',
    'build_how',
    'build_robot',
    'build_missions',
    'build_back'
  ];

  let issue = $state<BuildIssue | null>(null);
  let status = $state<'loading' | 'ready' | 'signed-out' | 'missing' | 'forbidden'>('loading');
  let offline = $state(false);
  let back = $state('');
  const SPECIAL_TITLES = [
    'build_special_cover',
    'build_special_story',
    'build_special_run',
    'build_back'
  ];
  const ed = $derived(issue ? edition(issue.learners) : null);
  const stories = $derived(issue ? readingStories(issue.learners, t, fill) : []);
  const pageName = (n: number) =>
    ed?.special
      ? fill('build_page_special', { n, title: t(SPECIAL_TITLES[n - 1] ?? '') })
      : fill('build_page', { n, title: t(TITLES[n - 1] ?? '') });
  const pages = $derived(
    Array.from({ length: ed?.pages ?? 8 }, (_, i) => i + 1)
      .map((n) => ({ n, stories: stories.filter((s) => s.page === n) }))
      .filter((p) => p.stories.length)
  );
  const answers = $derived(
    ed && !ed.special
      ? `${ed.monthly.back.quiz.map((q, i) => `${i + 1}. ${q.a}`).join(' · ')} · ${t('build_answer_bug')} ${ed.monthly.back.bug.answer}`
      : ''
  );

  onMount(async () => {
    back = magazineAddress();
    const got = await openIssue(lang);
    issue = got.issue;
    offline = got.offline;
    status = got.state;
  });
</script>

{#if status === 'loading'}
  <p>{t('build_flip_loading')}</p>
{:else if status === 'signed-out'}
  <!-- The Build needs registering (access and profile AP-3, AP-a2c2). -->
  <RegisterWays
    reason={t('build_flip_signed_out')}
    {labels}
    learnerHref={`${prefix}/class/`}
    adultHref={`${prefix}/account/`}
  />
{:else if status === 'forbidden'}
  <p>{t('build_flip_forbidden')}</p>
{:else if status === 'missing' || !issue}
  <p>{t('build_flip_missing')}</p>
  <p><a href={`${prefix}/build/`}>{t('build_flip_shelf')}</a></p>
{:else}
  <div class="text-view" lang={issue.lang}>
    <p><a href={back}>{t('build_text_back')}</a></p>
    {#if offline}<p>{t('build_flip_offline')}</p>{/if}
    {#each pages as page (page.n)}
      <section aria-labelledby={`text-page-${page.n}`}>
        <h2 id={`text-page-${page.n}`}>
          {pageName(page.n)}
        </h2>
        {#each page.stories as story (story.id)}
          <article>
            {#if story.kicker}<p class="kicker">{story.kicker}</p>{/if}
            <h3>{story.title}</h3>
            {#each story.paragraphs as p, i (i)}<p>{p}</p>{/each}
            {#if story.code}<pre><code>{story.code}</code></pre>{/if}
            {#if story.id === 'quiz' && answers}
              <details>
                <summary>{t('build_show_answers')}</summary>
                <p>{answers}</p>
              </details>
            {/if}
          </article>
        {/each}
      </section>
    {/each}
    <p><a href={`${prefix}/build/`}>{t('build_flip_shelf')}</a></p>
  </div>
{/if}

<style>
  .text-view {
    max-inline-size: var(--content-width);
    line-height: 1.6;
  }
  h2 {
    margin-block: 2rem 0.5rem;
  }
  h3 {
    margin-block: 1.25rem 0.25rem;
  }
  .kicker {
    margin: 1rem 0 0;
    font-size: 0.85rem;
    font-weight: 700;
    color: var(--color-muted);
  }
  pre {
    padding: 0.75rem;
    border-radius: 8px;
    background: var(--color-surface-2);
    overflow-x: auto;
  }
  summary {
    min-block-size: var(--tap);
    display: flex;
    align-items: center;
    cursor: pointer;
    color: var(--color-link);
    font-weight: 700;
  }
</style>
