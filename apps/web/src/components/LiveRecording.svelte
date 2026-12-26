<script lang="ts">
  // The recording sign and the record button (live sessions spec §4b, FR-24, FR-27; LS-REC3):
  // the same on every screen of a session. The sign is a red dot with a fixed line of text (never
  // colour alone), announced to screen readers when it appears.
  import { buttonKind, noticeKind, type RecordingNotice } from '../live/recording';

  interface Props {
    labels: Record<string, string>;
    notice: RecordingNotice | null;
    /** The screen before joining: also says when the session may be recorded. */
    beforeJoining?: boolean;
    /** The record button; left out where nobody may press it. */
    onToggle?: ((on: boolean) => void) | undefined;
    busy?: boolean;
  }
  let { labels, notice, beforeJoining = false, onToggle, busy = false }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const kind = $derived(noticeKind(notice, beforeJoining));
  const button = $derived(onToggle ? buttonKind(notice) : null);
</script>

<div class="recording" role="status">
  {#if kind === 'on'}
    <p class="on"><span class="dot" aria-hidden="true"></span>{t('live_recording_on')}</p>
  {:else if kind === 'may'}
    <p class="may">{t('live_recording_may')}</p>
  {/if}
</div>
{#if onToggle && notice?.recording && notice.always && notice.may_record}
  <p class="always">{t('live_recording_always')}</p>
{/if}
{#if button}
  <button
    type="button"
    class={button === 'stop' ? 'secondary' : ''}
    disabled={busy}
    onclick={() => onToggle?.(button === 'start')}
  >
    {button === 'start' ? t('live_recording_start') : t('live_recording_stop')}
  </button>
{/if}

<style>
  .on {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0.5rem 0;
    padding: 0.5rem 0.75rem;
    border: 2px solid var(--color-error);
    border-radius: 0.5rem;
    color: var(--color-error);
    font-weight: 700;
  }
  .dot {
    flex: none;
    width: 0.85rem;
    height: 0.85rem;
    border-radius: 50%;
    background: var(--color-error);
  }
  .may,
  .always {
    margin: 0.5rem 0;
  }
</style>
