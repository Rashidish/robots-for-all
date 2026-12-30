<script lang="ts">
  // My certificates on My page (all pages revamp APR-18, APR-d2): each certificate the learner
  // has earned (one for every badge) with its name and date, and "Ask a grown-up to download
  // them". The child can't download: certificates carry the certificate name, so they come only
  // from the parent's account through the certificate service, the only holder of names
  // (ADR-0015). No full name is ever shown here. Works offline from the badge wall's copy.
  import { wall } from '../learner/badge-wall';

  interface Props {
    labels: Record<string, string>;
    awards: readonly { badge_id: string; awarded_at: string }[];
  }
  let { labels, awards }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const badgeName = (id: string) => t(`badge_${id.replace(/-/g, '_')}_name`);
  const date = (iso: string) => new Date(iso).toLocaleDateString();
  const earned = $derived(wall(awards, null));
</script>

{#if earned.length > 0}
  <section class="card certs" aria-labelledby="certs-title">
    <h3 id="certs-title">{t('learner_certs_title')}</h3>
    <ul>
      {#each earned as b (b.badge_id)}
        <li>
          <img src={`/badges/${b.badge_id}.svg`} alt="" width="40" height="48" />
          <span class="what">
            {t('learner_certs_item').replace('{badge}', badgeName(b.badge_id))}
          </span>
          <time class="muted" datetime={b.awarded_at}>{date(b.awarded_at)}</time>
        </li>
      {/each}
    </ul>
    <p class="ask">{t('learner_certs_ask')}</p>
  </section>
{/if}

<style>
  .certs {
    margin-block: var(--space-4);
  }
  .certs h3 {
    margin-top: 0;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: var(--space-2);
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
  .ask {
    margin-bottom: 0;
    padding: var(--space-2) var(--space-4);
    border-radius: var(--radius-button);
    background: var(--color-gold-wash);
    color: var(--color-text);
    font-weight: 600;
  }
</style>
