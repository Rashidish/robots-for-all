<script lang="ts">
  // The school's archive of formal records (assessment ASM-6e2b; FR-X2, migration 0134): for the
  // principal, while the `formal_retention` legal switch is on, the formal records over 5 years
  // old, each with the date it is deleted (90 days later), downloaded as CSV by Learner ID only.
  // Each download is in the audit log. Needs a connection.
  import type { AccountClient } from '../account/client';
  import { saveFile } from '../account/download';
  import { archiveCsv, type ArchiveRow, firstDeletion } from '../account/archive';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
  }
  let { client, labels, orgId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  let rows = $state<ArchiveRow[] | null>(null);
  let message = $state('');

  async function load() {
    try {
      rows = (await client.rpc<ArchiveRow[] | null>('formal_archive', { p_org: orgId })) ?? [];
    } catch {
      message = t('task_archive_off');
    }
  }
  function download() {
    if (!rows) return;
    saveFile(
      new Blob([archiveCsv(rows)], { type: 'text/csv' }),
      `formal-records-archive-${new Date().toISOString().slice(0, 10)}.csv`
    );
  }
  const first = $derived(rows ? firstDeletion(rows) : null);
</script>

<details ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !rows && load()}>
  <summary>{t('task_archive_title')}</summary>
  <p class="muted">{t('task_archive_about')}</p>
  {#if rows && rows.length === 0}
    <p>{t('task_archive_none')}</p>
  {:else if rows}
    <p>{fill(t('task_archive_count'), { n: rows.length, date: first ?? '' })}</p>
    <button type="button" class="button secondary" onclick={download}>
      {t('task_archive_download')}
    </button>
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>
