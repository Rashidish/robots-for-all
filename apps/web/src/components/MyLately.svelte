<script lang="ts">
  // "What I did lately" on My page (all pages revamp APR-18, APR-d2): the learner's last 10
  // things with their dates, only from records this phone already keeps for them (learner/
  // lately.ts). No new data, no other learners; works offline. Nugget titles come from
  // /nuggets-class.json (kept by the service worker), and only when there is a Nugget to name.
  import type { BadgeRecord } from '../../../../packages/badges/src/badge';
  import { sheetBoxes, type SheetSummary } from '../lessons/answers';
  import { lately, mergeRecords } from '../learner/lately';
  import { doneNuggets } from '../nuggets/sync';

  interface Props {
    labels: Record<string, string>;
    learnerId: string;
    /** The badges to show: fetched, else the badge wall's copy on this phone. */
    awards: readonly { badge_id: string; awarded_at: string }[];
    /** The recording sheets the badge wall keeps for this learner. */
    kept: readonly BadgeRecord[];
    /** Recording sheets still waiting in this learner's outbox. */
    waiting: readonly BadgeRecord[];
    sheets: Record<string, SheetSummary>;
    /** School tasks handed in. */
    handIns: readonly { id: string; title: string; at: string }[];
  }
  let { labels, learnerId, awards, kept, waiting, sheets, handIns }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const badgeName = (id: string) => t(`badge_${id.replace(/-/g, '_')}_name`);
  const date = (iso: string) => new Date(iso).toLocaleDateString();

  const storage = (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })();
  const nuggets = doneNuggets(storage, learnerId);
  let nuggetTitles = $state<Record<string, string>>({});
  if (nuggets.length > 0) {
    void (async () => {
      try {
        const res = await fetch('/nuggets-class.json');
        if (!res.ok) return;
        const list = ((await res.json()) as { nuggets?: { id: string; title: string }[] }).nuggets;
        nuggetTitles = Object.fromEntries((list ?? []).map((n) => [n.id, n.title]));
      } catch {
        // Offline with no copy: the Nugget is listed without its title.
      }
    })();
  }

  const boxes = $derived(
    Object.fromEntries(Object.entries(sheets).map(([c, s]) => [c, sheetBoxes(s)]))
  );
  const items = $derived(
    lately({ awards, records: mergeRecords(kept, waiting), boxes, nuggets, handIns })
  );

  const line = (i: (typeof items)[number]) => {
    switch (i.kind) {
      case 'badge':
        return t('learner_lately_badge').replace('{badge}', badgeName(i.id));
      case 'lesson':
        return t('learner_lately_lesson').replace('{lesson}', sheets[i.code]?.title ?? i.id);
      case 'nugget': {
        const title = nuggetTitles[i.id];
        return title
          ? t('learner_lately_nugget').replace('{nugget}', title)
          : t('learner_lately_nugget_plain');
      }
      case 'hand_in':
        return t('learner_lately_hand_in').replace('{task}', i.title);
    }
  };
</script>

<section class="card lately" aria-labelledby="lately-title">
  <h3 id="lately-title">{t('learner_lately_title')}</h3>
  {#if items.length === 0}
    <p>{t('learner_lately_empty')}</p>
  {:else}
    <ol>
      {#each items as i (`${i.kind} ${i.id} ${i.at}`)}
        <li>
          <span class="what">{line(i)}</span>
          <time class="muted" datetime={i.at}>{date(i.at)}</time>
        </li>
      {/each}
    </ol>
  {/if}
</section>

<style>
  .lately {
    margin-block: var(--space-4);
  }
  .lately h3 {
    margin-top: 0;
  }
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 var(--space-2);
    padding-block: var(--space-2);
    border-top: 1px solid var(--color-border);
  }
  li:first-child {
    border-top: 0;
  }
  .what {
    font-weight: 600;
  }
  time {
    font-size: 0.875rem;
  }
</style>
