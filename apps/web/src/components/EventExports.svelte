<script lang="ts">
  // Event builder EV-27: the organiser's exports after an event: the team list, results, winners,
  // judging panel and participation counts, each to download as CSV or print, and the outside
  // body's post-event report. The database decides who may export (the organiser only), writes
  // each export to the audit log and withholds counts of people below the minimum group size.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    COLUMNS,
    cell,
    type ExportFile,
    type Exports,
    type GuestName,
    hasGuestWinners,
    listCsv,
    participationCsv,
    reportValue,
    withGuestNames
  } from '../competitions/exports';
  import { namedList } from '../competitions/event-names';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let data = $state<Exports | null>(null);
  let error = $state('');
  let namesNote = $state('');
  // Children's names on the printed sheets (EN-b2): only where the approval lists printed sheets
  // and the parent said Yes; on the page and its print only, in memory. The CSV downloads keep
  // nicknames, because a file that leaves the platform is a name sent on (EN-7, EN-c).
  let childNames = $state<Map<string, string>>(new Map());
  const NAMED: Record<string, string> = { team_list: 'nicknames', winners: 'members' };
  const shownCell = (file: string, row: Record<string, unknown>, c: string) =>
    cell(
      NAMED[file] === c && typeof row['guest_team'] !== 'string'
        ? namedList(row[c], childNames)
        : row[c]
    );
  const fewer = $derived(data ? `${t('comp_exports_fewer')} ${data.min_group}` : '');

  onMount(() => {
    const id = new URLSearchParams(location.search).get('c') ?? '';
    if (!id) {
      error = t('comp_event_which');
      return;
    }
    void (async () => {
      try {
        const d = await client.rpc<Exports>('competition_event_exports', { p_id: id });
        // Guest winners' names (EV-f part 3c): opened by the certificate service for the
        // organiser, only for members whose consent lets them go to the outside body.
        if (hasGuestWinners(d.winners)) {
          try {
            const r = await client.cert<{ names: GuestName[] }>('guest-names', {
              competition: id
            });
            d.winners = withGuestNames(d.winners ?? [], r.names, t('comp_exports_not_shared'));
          } catch (err) {
            namesNote =
              err instanceof AccountError && err.status === 401
                ? t('comp_exports_names_sign_in')
                : t('comp_exports_names_failed');
          }
        }
        data = d;
        try {
          const r = await client.cert<{ names: { nickname: string; name: string }[] }>(
            'event-names',
            { competition: id, place: 'sheets' }
          );
          childNames = new Map(r.names.map((n) => [n.nickname, n.name]));
        } catch {
          // Signed out, offline or no names at this event: the sheets keep nicknames.
        }
      } catch (err) {
        error = err instanceof AccountError ? err.message : t('comp_exports_failed');
      }
    })();
  });

  function download(file: ExportFile) {
    if (!data) return;
    const text =
      file === 'participation'
        ? participationCsv(data.participation ?? {}, fewer)
        : listCsv(file, data[file] ?? []);
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${file.replace(/_/g, '-')}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const lists = (d: Exports) =>
    d.files.filter((f): f is Exclude<ExportFile, 'participation'> => f !== 'participation');
  const counts = (p: Record<string, unknown>) =>
    Object.entries(p).filter(([k]) => k !== 'by_category');
  const cats = (p: Record<string, unknown>) =>
    (p['by_category'] as Record<string, unknown>[] | undefined) ?? [];
  const shown = (v: unknown) => (v === null || v === undefined ? fewer : cell(v));
</script>

{#if error}
  <p role="alert">{error}</p>
{:else if !data}
  <p>{t('comp_loading')}</p>
{:else}
  <h2>{data.name}</h2>
  <p class="screen-only">
    <button type="button" onclick={() => window.print()}>{t('comp_exports_print')}</button>
  </p>

  {#if data.report.length > 0}
    <section>
      <h3>{t('comp_exports_report')}</h3>
      <dl class="report">
        {#each data.report as r, i (i)}
          <dt>{r.heading}</dt>
          <dd>{reportValue(r.value, fewer)}</dd>
        {/each}
      </dl>
    </section>
  {/if}

  {#if namesNote}
    <p role="status">{namesNote}</p>
  {/if}

  {#each lists(data) as file (file)}
    {@const rows = data[file] ?? []}
    <section>
      <h3>{t(`comp_exports_file_${file}`)}</h3>
      <p class="screen-only">
        <button type="button" onclick={() => download(file)}>
          {t('comp_exports_download')}: {t(`comp_exports_file_${file}`)}
        </button>
      </p>
      {#if rows.length === 0}
        <p>{t('comp_exports_none')}</p>
      {:else}
        <div class="wide">
          <table>
            <thead>
              <tr>
                {#each COLUMNS[file] as c (c)}<th scope="col">
                    {t(`comp_exports_col_${c}`)}
                  </th>{/each}
              </tr>
            </thead>
            <tbody>
              {#each rows as row, i (i)}
                <tr>
                  {#each COLUMNS[file] as c (c)}<td>{shownCell(file, row, c)}</td>{/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </section>
  {/each}

  {#if data.participation}
    {@const p = data.participation}
    <section>
      <h3>{t('comp_exports_file_participation')}</h3>
      <p class="screen-only">
        <button type="button" onclick={() => download('participation')}>
          {t('comp_exports_download')}: {t('comp_exports_file_participation')}
        </button>
      </p>
      <p class="muted">{t('comp_exports_small')} {data.min_group}.</p>
      <dl class="report">
        {#each counts(p) as [k, v] (k)}
          <dt>{t(`comp_exports_col_${k}`)}</dt>
          <dd>{shown(v)}</dd>
        {/each}
      </dl>
      {#if cats(p).length > 0}
        <div class="wide">
          <table>
            <thead>
              <tr>
                {#each ['category', 'participants', 'female', 'male'] as c (c)}
                  <th scope="col">{t(`comp_exports_col_${c}`)}</th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each cats(p) as c, i (i)}
                <tr>
                  <td>{cell(c['category'])}</td>
                  <td>{shown(c['participants'])}</td>
                  <td>{shown(c['female'])}</td>
                  <td>{shown(c['male'])}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </section>
  {/if}
{/if}

<style>
  section {
    margin-block: var(--space-4, 1.5rem);
    break-inside: avoid-page;
  }
  .wide {
    max-width: 100%;
    overflow-x: auto;
  }
  table {
    border-collapse: collapse;
    width: 100%;
  }
  th,
  td {
    border: 1px solid var(--color-border, currentColor);
    padding: 0.3rem 0.4rem;
    text-align: start;
    vertical-align: top;
  }
  .report {
    display: grid;
    grid-template-columns: auto auto;
    justify-content: start;
    gap: 0.25rem 1rem;
  }
  .report dd {
    margin: 0;
    font-weight: 700;
  }
  @media print {
    .screen-only {
      display: none;
    }
  }
</style>
