<script lang="ts">
  // Report a problem in a live session (live sessions spec §8, FR-14; LS-7c1). Anyone in the
  // session can send one: a learner, an observer, the coach or a co-host. It goes to the
  // safeguarding team in the back office (LS-7b), never to the coach. The database allows three a
  // person a session and keeps the session's log until the report is closed (migration 0241).
  import { MAX_REPORT, REPORT_KINDS, report, reportError, type ReportKind } from '../live/safety';

  interface Props {
    labels: Record<string, string>;
    token: string | null;
    sessionId: string;
  }
  let { labels, token, sessionId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let open = $state(false);
  let kind = $state<ReportKind>('safety');
  let body = $state('');
  let busy = $state(false);
  let note = $state('');

  async function send(e: SubmitEvent) {
    e.preventDefault();
    if (!token || busy) return;
    busy = true;
    const r = await report(fetch, token, sessionId, kind, body);
    busy = false;
    if (r.ok) {
      note = t('live_report_sent');
      body = '';
      open = false;
    } else {
      note = t(reportError(r.error));
    }
  }
</script>

<div class="report">
  {#if open}
    <form onsubmit={(e) => void send(e)}>
      <fieldset>
        <legend>{t('live_report_title')}</legend>
        <p class="hint">{t('live_report_hint')}</p>
        {#each REPORT_KINDS as k (k)}
          <label class="choice">
            <input type="radio" name="live-report-kind" value={k} bind:group={kind} />
            {t(`live_report_kind_${k}`)}
          </label>
        {/each}
        <label for="live-report-body">{t('live_report_body')}</label>
        <textarea id="live-report-body" rows="3" maxlength={MAX_REPORT} bind:value={body}
        ></textarea>
        <p>
          <button type="submit" disabled={busy}>{t('live_report_send')}</button>
          <button type="button" class="secondary" onclick={() => (open = false)}>
            {t('live_report_cancel')}
          </button>
        </p>
      </fieldset>
    </form>
  {:else}
    <p>
      <button type="button" class="secondary" onclick={() => ((open = true), (note = ''))}>
        {t('live_report')}
      </button>
    </p>
  {/if}
  {#if note}<p class="note" role="status">{note}</p>{/if}
</div>

<style>
  .report {
    margin: var(--space-3) 0;
  }

  fieldset {
    border: 1px solid var(--color-border);
    padding: var(--space-2);
  }

  .choice {
    display: block;
    min-height: 2.75rem;
    padding: var(--space-1) 0;
  }

  textarea {
    width: 100%;
    box-sizing: border-box;
  }

  .hint,
  .note {
    margin: var(--space-1) 0;
  }
</style>
