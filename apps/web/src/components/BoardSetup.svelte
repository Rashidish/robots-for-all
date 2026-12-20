<script lang="ts">
  // Putting MicroPython on a Pico or ESP32 once (electronics lab EL-j2d, ADR-0030 point 4), under
  // the code editor's Send to the board button. The Pico: the UF2 drive steps and our .uf2 file.
  // The ESP32: from a computer with esptool (our .bin and the two commands), or from this phone with
  // esptool-js, which loads only when the person taps the button. Until a board's firmware file is on
  // our domain, the panel says so and offers no download.
  import type { ControllerProfile } from '../lab/controllers';
  import {
    esptoolCommands,
    firmwareName,
    SetupError,
    setUpFromPhone,
    type SetupStep,
    type SetupWay,
    setupWays
  } from '../lab/firmware';
  import { cancelled } from '../lab/port';

  interface Props {
    labels: Record<string, string>;
    profile: ControllerProfile;
  }
  let { labels, profile }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, n: string) => t(key).replaceAll('{n}', n);

  const name = $derived(t(profile.name));
  const firmware = $derived(profile.flash.firmware);
  const ways = $derived(setupWays(profile));
  let picked = $state<SetupWay | null>(null);
  const way = $derived(picked && ways.includes(picked) ? picked : (ways[0] ?? null));
  const commands = $derived(firmware ? esptoolCommands(firmware) : null);

  let busy = $state(false);
  let progress = $state<number | null>(null);
  let message = $state('');

  const STEP_KEYS: Record<SetupStep, string> = {
    loading: 'code_setup_loading',
    connecting: 'code_setup_connecting',
    writing: 'code_setup_writing',
    done: 'code_setup_done'
  };

  async function fromPhone() {
    if (!firmware || busy) return;
    busy = true;
    message = '';
    try {
      await setUpFromPhone(firmware, (step, done) => {
        progress = step === 'writing' ? (done ?? 0) : null;
        message = fill(STEP_KEYS[step], name);
      });
    } catch (error) {
      progress = null;
      if (cancelled(error)) message = '';
      else if (error instanceof SetupError && error.kind !== 'board')
        message = t('code_setup_bad_file');
      else message = t('code_setup_failed');
    } finally {
      busy = false;
    }
  }
</script>

{#if ways.length > 0}
  <details class="setup" data-testid="board-setup">
    <summary>{fill('code_setup_title', name)}</summary>
    <p>{t('code_setup_about')}</p>
    {#if !firmware}
      <p class="note" data-testid="board-setup-no-file">{t('code_setup_no_file')}</p>
    {:else}
      {#if ways.length > 1}
        <fieldset>
          <legend>{t('code_setup_way')}</legend>
          {#each ways as w (w)}
            <label>
              <input
                type="radio"
                name="setup-way"
                value={w}
                checked={way === w}
                onchange={() => (picked = w)}
              />
              {t(w === 'phone' ? 'code_setup_way_phone' : 'code_setup_way_computer')}
            </label>
          {/each}
        </fieldset>
      {/if}
      {#if way === 'uf2-drive'}
        <ol data-testid="board-setup-steps">
          <li>{t('code_setup_drive_one')}</li>
          <li>{fill('code_setup_drive_two', name)}</li>
          <li>{t('code_setup_drive_three')}</li>
          <li>{fill('code_setup_drive_four', name)}</li>
        </ol>
      {:else if way === 'computer' && commands}
        <ol data-testid="board-setup-steps">
          <li>{t('code_setup_computer_one')}</li>
          <li>{t('code_setup_computer_two')} <code>pip install esptool</code></li>
          <li>{fill('code_setup_computer_three', name)} <code>{commands.erase}</code></li>
          <li>{t('code_setup_computer_four')} <code class="long">{commands.write}</code></li>
          <li>{fill('code_setup_computer_five', name)}</li>
        </ol>
      {:else if way === 'phone'}
        <ol data-testid="board-setup-steps">
          <li>{fill('code_setup_phone_one', name)}</li>
          <li>{fill('code_setup_phone_two', name)}</li>
          <li>{t('code_setup_phone_three')}</li>
        </ol>
        <button type="button" class="secondary" disabled={busy} onclick={fromPhone}>
          {fill('code_setup_start', name)}
        </button>
      {/if}
      {#if way !== 'phone'}
        <a class="download" href={firmware.file} download={firmwareName(firmware)}>
          {fill('code_setup_download', firmware.version)}
        </a>
      {/if}
      {#if progress !== null}
        <progress max="100" value={progress} aria-label={t('code_progress')}>{progress}%</progress>
      {/if}
      <p class="status" role="status">{message}</p>
    {/if}
  </details>
{/if}

<style>
  .setup {
    margin: 0.75rem 0;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--color-border);
    border-radius: 12px;
    background: var(--color-surface);
  }
  summary {
    min-height: 2.75rem;
    display: flex;
    align-items: center;
    cursor: pointer;
    font-weight: 600;
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 0.5rem 0;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  fieldset label {
    min-height: 2.75rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  ol {
    padding-left: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
  }
  code {
    overflow-wrap: anywhere;
  }
  code.long {
    display: block;
    margin-top: 0.25rem;
  }
  .download {
    display: inline-flex;
    align-items: center;
    min-height: 2.75rem;
  }
  progress {
    width: 100%;
  }
  .secondary {
    min-block-size: 44px;
    padding-inline: var(--space-4, 1rem);
    border: 1px solid var(--color-accent);
    border-radius: 6px;
    background: var(--color-surface);
    color: var(--color-link);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .secondary:hover {
    background: var(--color-surface-2);
  }
  .secondary:disabled {
    opacity: 0.6;
    cursor: default;
  }
</style>
