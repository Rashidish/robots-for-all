<script lang="ts">
  // The training record (teacher PD spec PD-12, TPD-3): every module passed, with its course and
  // date, from this phone and, for a signed-in adult, from their account (other phones too).
  // Repeats add rows and nothing is removed. Downloadable as a spreadsheet file (CSV).
  import { onMount } from 'svelte';
  import { browserClient } from '../account/client';
  import { saveFile } from '../account/download';
  import { mergeRecord, readRecord, type RecordEntry } from '../courses/progress';

  interface Props {
    labels: Record<string, string>;
    courses: Record<string, string>;
    modules: Record<string, string>;
  }
  let { labels, courses, modules }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let rows = $state<RecordEntry[]>([]);

  const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  function download() {
    const lines = [
      [t('course_record_date'), t('course_record_module'), t('course_record_course')],
      ...rows.map((r) => [r.on, modules[r.module] ?? r.module, courses[r.course] ?? r.course])
    ].map((l) => l.map(csvCell).join(','));
    saveFile(new Blob([`${lines.join('\n')}\n`], { type: 'text/csv' }), 'training-record.csv');
  }

  onMount(() => {
    const storage = (() => {
      try {
        return window.localStorage;
      } catch {
        return null;
      }
    })();
    const local = readRecord(storage);
    rows = mergeRecord(local, []);
    const client = browserClient();
    void (async () => {
      try {
        if ((await client.session()) === null) return;
        const account = await client.select<{
          id: string;
          course_id: string;
          module_id: string;
          passed_on: string;
        }>('course_module_passes', 'id,course_id,module_id,passed_on');
        rows = mergeRecord(
          local,
          account.map((a) => ({
            id: a.id,
            course: a.course_id,
            module: a.module_id,
            on: a.passed_on
          }))
        );
      } catch {
        // Offline: this phone's record only.
      }
    })();
  });
</script>

{#if rows.length === 0}
  <p class="muted">{t('course_record_none')}</p>
{:else}
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th scope="col">{t('course_record_date')}</th>
          <th scope="col">{t('course_record_module')}</th>
          <th scope="col">{t('course_record_course')}</th>
        </tr>
      </thead>
      <tbody>
        {#each rows as r (r.id)}
          <tr>
            <td>{r.on}</td>
            <td>{modules[r.module] ?? r.module}</td>
            <td>{courses[r.course] ?? r.course}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <p>
    <button type="button" class="button secondary" onclick={download}>
      {t('course_record_download')}
    </button>
  </p>
{/if}

<style>
  .scroll {
    overflow-x: auto;
  }
  table {
    border-collapse: collapse;
    width: 100%;
  }
  th,
  td {
    text-align: left;
    padding: var(--space-1) var(--space-2);
    border-bottom: 1px solid var(--color-border);
    vertical-align: top;
  }
  .button {
    border: 0;
    font: inherit;
    font-weight: 600;
    min-height: 48px;
    cursor: pointer;
  }
</style>
