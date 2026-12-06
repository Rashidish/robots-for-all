<script lang="ts">
  // Term and year marks for a class (assessment §5.5, FR-C1, FR-C2; ASM-5c2): each learner's
  // marks to date per term and for the year, worked out on the phone with the same engine the
  // server uses, with the %, the code and its description; what is still to be marked; and a
  // flag when a missing task blocks the examination. Kept on the phone from the last visit, so it
  // opens offline. Nicknames only here; the record sheet with full names (ASM-6b2, §4.6) is a PDF
  // from the certificate service, offered only while the `named_records` legal switch is on.
  import { levelKey, type Mark } from '../../../../packages/assess/src/calc';
  import { AccountError, type AccountClient } from '../account/client';
  import { saveFile } from '../account/download';
  import { pdfPages } from '../impact/prints';
  import { countSchoolPrint } from '../impact/school-prints';
  import AdmissionNumbers from './AdmissionNumbers.svelte';
  import {
    classMarks,
    type ClassMarks,
    type MarkRow,
    type PackMarks
  } from '../account/class-marks';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
  }
  let { client, labels, classId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  const CACHE = `rfa-class-marks:${classId}`;
  const local = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  let sets = $state<ClassMarks[] | null>(null);
  let saved = $state('');
  let message = $state('');

  let named = $state(false);
  let printing = $state(false);

  async function printSheet(sheet: 'record-sheet' | 'sa-sams') {
    printing = true;
    message = '';
    try {
      const pdf = await client.certPdf(sheet, {
        class: classId,
        language: document.documentElement.lang || 'en'
      });
      saveFile(pdf, sheet === 'sa-sams' ? 'sa-sams-sheet.pdf' : 'record-sheet.pdf');
      // Counted for the school's paper use (PU-1): the class and the pages, never who.
      countSchoolPrint((fn, args) => client.rpc(fn, args), {
        item: sheet,
        kind: sheet === 'sa-sams' ? 'sa_sams_sheet' : 'record_sheet',
        grades: [],
        sheets: pdfPages(new Uint8Array(await pdf.arrayBuffer())),
        copies: 1,
        class: classId
      });
    } catch (err) {
      message =
        err instanceof AccountError && err.message === 'recent sign-in needed'
          ? t('task_marks_record_recent')
          : t('task_marks_record_failed');
    } finally {
      printing = false;
    }
  }

  function show(rows: MarkRow[], packs: PackMarks[]) {
    sets = classMarks(packs, rows);
  }

  async function load() {
    try {
      const c = JSON.parse(local()?.getItem(CACHE) ?? 'null') as {
        rows: MarkRow[];
        packs: PackMarks[];
        at: string;
      } | null;
      if (c) {
        show(c.rows, c.packs);
        saved = c.at;
      }
    } catch {
      // Nothing kept: needs a connection.
    }
    // The server checks the switch again when the sheet is printed.
    client
      .rpc<boolean>('legal_switch_on', { p_key: 'named_records' })
      .then((on) => (named = on === true))
      .catch(() => (named = false));
    try {
      const [rows, packs] = await Promise.all([
        client.rpc<MarkRow[] | null>('class_marks', { p_class: classId }),
        fetch('/assessment-packs.json').then((r) => r.json() as Promise<{ packs: PackMarks[] }>)
      ]);
      show(rows ?? [], packs.packs);
      saved = '';
      try {
        local()?.setItem(
          CACHE,
          JSON.stringify({ rows: rows ?? [], packs: packs.packs, at: new Date().toISOString() })
        );
      } catch {
        // Full or blocked: opens online only.
      }
    } catch {
      if (!sets) message = t('task_marks_offline');
    }
  }

  const cell = (m: Mark) => (m.rounded === null ? '–' : `${m.rounded}% · ${m.level ?? ''}`.trim());
</script>

<details
  class="class-marks"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !sets && load()}
>
  <summary>{t('task_marks_title')}</summary>
  <p class="muted">{t('task_marks_about')}</p>
  {#if saved}<p class="muted">{fill(t('task_marks_saved_at'), { at: saved.slice(0, 10) })}</p>{/if}
  {#if sets && sets.length === 0}<p>{t('task_marks_empty')}</p>{/if}
  {#each sets ?? [] as s (`${s.year}:${s.grade}`)}
    <h4>{fill(t('task_marks_set'), { grade: s.grade, year: s.year })}</h4>
    {#if s.pack.pending}<p class="muted">{t('task_marks_pending_rule')}</p>{/if}
    <ul class="rows">
      {#each s.learners as l (l.learner_id)}
        <li>
          <p>
            <strong>{l.nickname}</strong> ·
            {fill(t('task_marks_year'), { mark: cell(l.year) })}
            {#if l.year.level}· {t(levelKey(l.year.level))}{/if}
          </p>
          <p class="terms">
            {#each l.terms as m, i (i)}
              <span>{fill(t('task_marks_term'), { n: i + 1, mark: cell(m) })}</span>
            {/each}
          </p>
          {#if l.year.pending.length > 0 || l.year.excused.length > 0 || l.year.missing.length > 0}
            <p class="muted">
              {[
                l.year.pending.length
                  ? fill(t('task_marks_to_mark'), { n: l.year.pending.length })
                  : '',
                l.year.excused.length
                  ? fill(t('task_marks_excused'), { n: l.year.excused.length })
                  : '',
                l.year.missing.length
                  ? fill(t('task_marks_missing'), { n: l.year.missing.length })
                  : ''
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          {/if}
          {#if !l.eligible}<p class="flag">{t('task_marks_not_eligible')}</p>{/if}
        </li>
      {/each}
    </ul>
  {/each}
  {#if named && sets && sets.length > 0}
    <p class="muted">{t('task_marks_record_about')}</p>
    <p class="print">
      <button type="button" disabled={printing} onclick={() => printSheet('record-sheet')}>
        {t('task_marks_record_sheet')}
      </button>
      <button type="button" disabled={printing} onclick={() => printSheet('sa-sams')}>
        {t('task_marks_sa_sams_sheet')}
      </button>
    </p>
    <AdmissionNumbers {client} {labels} {classId} />
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  .rows {
    list-style: none;
    padding: 0;
  }
  .rows li {
    border-block-start: 1px solid var(--color-border);
    padding-block: var(--space-1);
  }
  .rows p {
    margin-block: 0.25rem;
    overflow-wrap: anywhere;
  }
  .terms {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-2);
  }
  .print {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  .flag {
    font-weight: 600;
  }
</style>
