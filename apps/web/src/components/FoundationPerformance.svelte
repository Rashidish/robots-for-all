<script lang="ts">
  // The performance report on demand (foundations FO-32, FO-34), for the foundation's admin: any
  // period, the whole foundation or one centre or programme. Counts and percentages only, never a
  // learner's name; learner counts under 10 come back empty and show as "fewer than 10".
  // Facilitators keep their own per-learner view of their classes. Saved as CSV or printed.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import { saveFile } from '../account/download';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    org: string;
    foundation: string;
  }
  let { client, labels, org, foundation }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  type Count = number | null;
  interface Report {
    totals: { classes: number; learners: Count; active: Count };
    centres: { centre: string; classes: number; learners: Count; active: Count }[];
    programmes: {
      programme: string;
      class: string;
      planned: number;
      learners: Count;
      done_pct: number | null;
    }[];
    learning: { improved: Count; badges: number; certificates: number };
    facilitators: { facilitators: number; classes_run: number; lessons_taught: number };
    own_lessons: {
      published: number;
      lessons_used: number;
      times_done: Count;
      problems_reported: number;
      taken_down: number;
    };
    ai_drafting: { drafts: number; cost_cents: number };
    paper: { on_paper: Count; on_screen: Count };
    kits: { requested: number; received: number };
    whole_foundation: boolean;
  }

  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const now = new Date();
  let from = $state(iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))));
  let to = $state(iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0))));
  let centre = $state('');
  let programme = $state('');
  let centres = $state<{ id: string; name: string }[]>([]);
  let programmes = $state<{ id: string; name: string }[]>([]);
  let report = $state<Report | null>(null);
  let period = $state('');
  let busy = $state(false);
  let message = $state('');

  onMount(async () => {
    try {
      centres = await client.select(
        'foundation_centres',
        'id,name',
        `organisation_id=eq.${org}&order=name`
      );
      programmes = await client.select(
        'foundation_programmes',
        'id,name',
        `organisation_id=eq.${org}&order=name`
      );
    } catch {
      // The report still runs for the whole foundation.
    }
  });

  const n = (v: Count) => (v === null ? t('foundation_impact_fewer') : String(v));
  const pct = (v: number | null) =>
    v === null ? t('foundation_performance_no_pct') : `${String(v)}%`;
  const rand = (cents: number) => `R${(cents / 100).toFixed(2)}`;

  async function run(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    message = '';
    try {
      report = await client.rpc<Report>('foundation_performance', {
        p_org: org,
        p_from: from,
        p_to: to,
        p_centre: centre || null,
        p_programme: programme || null
      });
      period = `${from} – ${to}`;
    } catch (err) {
      report = null;
      message =
        err instanceof AccountError && err.status < 500 && err.message
          ? err.message
          : t('account_error');
    } finally {
      busy = false;
    }
  }

  /** The report's lines, for the page's summary list and the CSV. */
  const lines = (r: Report): [string, string][] => {
    // Checks and paper use are counted for the whole foundation only (nightly counts).
    const whole = (v: Count) => (r.whole_foundation ? n(v) : '—');
    return [
      [t('foundation_performance_classes'), String(r.totals.classes)],
      [t('foundation_performance_learners'), n(r.totals.learners)],
      [t('foundation_performance_active'), n(r.totals.active)],
      [t('foundation_performance_improved'), whole(r.learning.improved)],
      [t('foundation_performance_badges'), String(r.learning.badges)],
      [t('foundation_performance_certificates'), String(r.learning.certificates)],
      [t('foundation_performance_facilitators'), String(r.facilitators.facilitators)],
      [t('foundation_performance_classes_run'), String(r.facilitators.classes_run)],
      [t('foundation_performance_lessons_taught'), String(r.facilitators.lessons_taught)],
      [t('foundation_performance_own_published'), String(r.own_lessons.published)],
      [t('foundation_performance_own_used'), String(r.own_lessons.lessons_used)],
      [t('foundation_performance_own_done'), n(r.own_lessons.times_done)],
      [t('foundation_performance_problems'), String(r.own_lessons.problems_reported)],
      [t('foundation_performance_taken_down'), String(r.own_lessons.taken_down)],
      [t('foundation_performance_drafts'), String(r.ai_drafting.drafts)],
      [t('foundation_performance_drafts_cost'), rand(r.ai_drafting.cost_cents)],
      [t('foundation_performance_on_paper'), whole(r.paper.on_paper)],
      [t('foundation_performance_on_screen'), whole(r.paper.on_screen)],
      [t('foundation_performance_kits_requested'), String(r.kits.requested)],
      [t('foundation_performance_kits_received'), String(r.kits.received)]
    ];
  };

  const quote = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  function csv() {
    if (!report) return;
    const r = report;
    const rows: string[][] = [
      [foundation, period],
      ...lines(r),
      [],
      [
        t('foundation_performance_centre'),
        t('foundation_performance_classes'),
        t('foundation_performance_learners'),
        t('foundation_performance_active')
      ],
      ...r.centres.map((c) => [c.centre, String(c.classes), n(c.learners), n(c.active)]),
      [],
      [
        t('foundation_performance_programme'),
        t('foundation_performance_class'),
        t('foundation_performance_planned'),
        t('foundation_performance_learners'),
        t('foundation_performance_done')
      ],
      ...r.programmes.map((p) => [
        p.programme,
        p.class,
        String(p.planned),
        n(p.learners),
        pct(p.done_pct)
      ])
    ];
    const text = rows.map((row) => row.map(quote).join(',')).join('\n') + '\n';
    saveFile(new Blob([text], { type: 'text/csv;charset=utf-8' }), `performance-${from}-${to}.csv`);
  }
</script>

<section aria-labelledby="fo-performance" class="fperf">
  <h2 id="fo-performance">{t('foundation_performance')}</h2>
  <p>{t('foundation_performance_about')}</p>
  <form onsubmit={run} class="noprint">
    <label>
      {t('foundation_impact_from')}
      <input type="date" bind:value={from} required />
    </label>
    <label>
      {t('foundation_impact_to')}
      <input type="date" bind:value={to} required />
    </label>
    <label>
      {t('foundation_performance_centre')}
      <select bind:value={centre}>
        <option value="">{t('foundation_performance_all')}</option>
        {#each centres as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
      </select>
    </label>
    <label>
      {t('foundation_performance_programme')}
      <select bind:value={programme}>
        <option value="">{t('foundation_performance_all')}</option>
        {#each programmes as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
      </select>
    </label>
    <button type="submit" class="button" disabled={busy}>{t('foundation_impact_run')}</button>
  </form>
  {#if message}<p role="alert">{message}</p>{/if}

  {#if report}
    {@const r = report}
    <div class="report">
      <h3>{foundation}: {period}</h3>
      <dl>
        {#each lines(r) as [label, value] (label)}
          <div>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        {/each}
      </dl>
      {#if r.centres.length}
        <h4>{t('foundation_performance_by_centre')}</h4>
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">{t('foundation_performance_centre')}</th>
                <th scope="col">{t('foundation_performance_classes')}</th>
                <th scope="col">{t('foundation_performance_learners')}</th>
                <th scope="col">{t('foundation_performance_active')}</th>
              </tr>
            </thead>
            <tbody>
              {#each r.centres as c (c.centre)}
                <tr>
                  <th scope="row">{c.centre}</th>
                  <td>{c.classes}</td>
                  <td>{n(c.learners)}</td>
                  <td>{n(c.active)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
      {#if r.programmes.length}
        <h4>{t('foundation_performance_by_programme')}</h4>
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">{t('foundation_performance_programme')}</th>
                <th scope="col">{t('foundation_performance_class')}</th>
                <th scope="col">{t('foundation_performance_planned')}</th>
                <th scope="col">{t('foundation_performance_done')}</th>
              </tr>
            </thead>
            <tbody>
              {#each r.programmes as p, i (i)}
                <tr>
                  <th scope="row">{p.programme}</th>
                  <td>{p.class}</td>
                  <td>{p.planned}</td>
                  <td>{pct(p.done_pct)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
      <p class="hint">{t('foundation_performance_privacy')}</p>
      {#if !r.whole_foundation}<p class="hint">{t('foundation_performance_part')}</p>{/if}
      <div class="actions noprint">
        <button type="button" class="button" onclick={csv}>{t('foundation_impact_csv')}</button>
        <button type="button" class="button" onclick={() => window.print()}>
          {t('foundation_impact_print')}
        </button>
      </div>
    </div>
  {/if}
</section>

<style>
  .fperf form {
    display: grid;
    gap: var(--space-2);
    max-width: 32rem;
  }
  .fperf label {
    display: grid;
    gap: var(--space-1);
  }
  .fperf input,
  .fperf select,
  .fperf button {
    min-height: 44px;
    max-width: 100%;
  }
  .fperf dl {
    display: grid;
    gap: var(--space-1);
  }
  .fperf dl div {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
    border-bottom: 1px solid var(--color-border);
  }
  .fperf dd {
    margin: 0;
    font-weight: bold;
  }
  .fperf .scroll {
    overflow-x: auto;
    max-width: 100%;
  }
  .fperf table {
    border-collapse: collapse;
    margin-block: var(--space-2);
  }
  .fperf th,
  .fperf td {
    border: 1px solid var(--color-border);
    padding: var(--space-1) var(--space-2);
    text-align: left;
  }
  .fperf .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .fperf .hint {
    font-size: 0.9em;
  }
  @media print {
    .fperf .noprint {
      display: none;
    }
  }
</style>
