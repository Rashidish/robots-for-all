<script lang="ts">
  // Paper and online (paper use PU-7, PU-6): for the school's SMT, this year's formal prints in
  // pages by kind, the share of formal work done on paper, and what moving it online would save;
  // trees, water and CO₂ only once the owner has set those factors, each with its source. The
  // school's own counts, never a person. Needs a connection.
  import type { AccountClient } from '../account/client';
  import { estimate, type Factor, type PaperRow, shareOnPaper, totalPages } from '../impact/paper';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
  }
  let { client, labels, orgId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  let rows = $state<PaperRow[] | null>(null);
  let factors = $state<Factor[]>([]);
  let message = $state('');
  const year = new Date().getFullYear();

  async function load() {
    try {
      const [r, f] = await Promise.all([
        client.rpc<PaperRow[] | null>('school_paper', { p_org: orgId, p_from: `${year}-01-01` }),
        client.rpc<Factor[] | null>('paper_factor_list', {})
      ]);
      rows = r ?? [];
      factors = f ?? [];
    } catch {
      message = t('account_error');
    }
  }

  const printed = $derived((rows ?? []).filter((r) => (r.sheets ?? 0) > 0));
  const work = $derived((rows ?? []).filter((r) => r.on_paper != null || r.on_screen != null));
  const all = $derived(estimate(totalPages(rows ?? []), factors));
  const kind = (k: string) => labels[`task_paper_kind_${k}`] ?? k;
</script>

<details ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !rows && load()}>
  <summary>{t('task_paper_title')}</summary>
  <p class="muted">{fill(t('task_paper_about'), { year })}</p>
  {#if rows && printed.length === 0 && work.length === 0}
    <p>{t('task_paper_none')}</p>
  {:else if rows}
    {#if printed.length > 0}
      <h4>{t('task_paper_printed')}</h4>
      <ul class="rows">
        {#each printed as r (r.kind)}
          <li>{fill(t('task_paper_pages'), { kind: kind(r.kind), n: r.sheets ?? 0 })}</li>
        {/each}
      </ul>
      <p>{fill(t('task_paper_online'), { n: all.pages, sheets: all.sheets })}</p>
      {#if all.trees != null}<p>{fill(t('task_paper_trees'), { n: all.trees })}</p>{/if}
      {#if all.litres != null}<p>{fill(t('task_paper_litres'), { n: all.litres })}</p>{/if}
      {#if all.co2Kg != null}<p>{fill(t('task_paper_carbon'), { n: all.co2Kg })}</p>{/if}
      {#if factors.length > 0}
        <p class="muted">
          {fill(t('task_paper_sources'), {
            sources: factors.map((f) => `${f.source} (${f.as_of})`).join('; ')
          })}
        </p>
      {/if}
    {/if}
    {#if work.length > 0}
      <h4>{t('task_paper_work')}</h4>
      <ul class="rows">
        {#each work as r (r.kind)}
          {@const share = shareOnPaper(r)}
          <li>
            {fill(t('task_paper_work_line'), {
              kind: kind(r.kind),
              paper: r.on_paper ?? 0,
              screen: r.on_screen ?? 0
            })}
            {#if share != null}
              · {fill(t('task_paper_share'), { percent: Math.round(share * 100) })}
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>
