<script lang="ts">
  // Electronics lab EL-l1 (docs/specs/electronics-lab.md EL-43, EL-44, migration 0337): an adult
  // reports a board they use outside any school or club by typing its code (shown when they send a
  // program to it). Without the code there is nothing to report. If the board is used again in a
  // school or club, they see the month, never where. Hidden while the board register is closed.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import BoardReturn from './BoardReturn.svelte';

  interface Report {
    id: string;
    code: string;
    model: string | null;
    reason: 'lost' | 'stolen' | 'broken';
    reported_on: string;
    expires_on: string;
    held: boolean;
    seen_again: string | null;
    return_id: string | null;
    return_status: 'asked' | 'contacts' | 'courier' | 'declined' | 'done' | null;
  }
  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
  }
  let { client, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, n: string) => t(key).replace('{n}', n);
  const MODELS: Record<string, string> = {
    microbit: 'controller_microbit',
    pico: 'controller_pico',
    esp32: 'controller_esp'
  };
  const REASONS = ['lost', 'stolen', 'broken'] as const;

  let open = $state(false);
  let rows = $state<Report[] | null>(null);
  let code = $state('');
  let reason = $state<(typeof REASONS)[number]>('lost');
  let error = $state('');
  let notice = $state('');
  let busy = $state(false);

  async function load() {
    try {
      rows = await client.rpc<Report[]>('my_board_reports', {});
    } catch {
      error = t('account_error');
    }
  }
  onMount(async () => {
    try {
      open = await client.rpc<boolean>('board_register_open', {});
    } catch {
      open = false;
    }
    if (open) await load();
  });

  async function act(run: () => Promise<unknown>) {
    error = '';
    notice = '';
    busy = true;
    try {
      await run();
      await load();
    } catch (e) {
      const text = String(e);
      error = /no board with that code/.test(text)
        ? t('account_boards_no_code')
        : /already reported/.test(text)
          ? t('account_boards_already')
          : t('account_error');
    } finally {
      busy = false;
    }
  }
  const send = (e: SubmitEvent) => {
    e.preventDefault();
    return act(async () => {
      const held = await client.rpc<boolean>('report_board_by_code', {
        p_code: code,
        p_reason: reason
      });
      code = '';
      if (held) notice = t('account_boards_held_now');
    });
  };
  const update = (r: Report, back: boolean) =>
    act(() => client.rpc('update_my_board_report', { p_report: r.id, p_back: back }));
</script>

{#if open}
  <details class="boards" data-testid="my-boards">
    <summary>{t('account_boards_mine_title')}</summary>
    <p class="muted">{t('account_boards_mine_intro')}</p>
    <form onsubmit={send}>
      <label for="my-board-code">{t('account_boards_code')}</label>
      <input
        id="my-board-code"
        autocomplete="off"
        autocapitalize="characters"
        maxlength="12"
        minlength="6"
        placeholder="B-"
        required
        bind:value={code}
      />
      <label for="my-board-reason">{t('account_boards_what')}</label>
      <select id="my-board-reason" bind:value={reason}>
        {#each REASONS as r (r)}
          <option value={r}>{t(`account_boards_reason_${r}`)}</option>
        {/each}
      </select>
      <button class="button" type="submit" disabled={busy}>{t('account_boards_report')}</button>
    </form>
    {#if error}<p role="alert">{error}</p>{/if}
    {#if notice}<p role="status">{notice}</p>{/if}
    {#if rows !== null && rows.length === 0}
      <p class="muted">{t('account_boards_mine_none')}</p>
    {:else if rows !== null}
      <ul class="list">
        {#each rows as r (r.id)}
          <li>
            <strong>{r.code}</strong>
            {#if r.model}<span>{t(MODELS[r.model] ?? r.model)}</span>{/if}
            <span>{fill(`account_boards_reported_${r.reason}`, r.reported_on)}</span>
            <span class="muted">{fill('account_boards_report_ends', r.expires_on)}</span>
            {#if r.held}<span class="muted">{t('account_boards_held')}</span>{/if}
            {#if r.seen_again !== null}
              <span class="warn" role="status">
                {fill('account_boards_seen_month', r.seen_again)}
              </span>
            {/if}
            {#if r.return_id !== null}
              <BoardReturn
                {client}
                {labels}
                side="owner"
                status={r.return_status}
                returnId={r.return_id}
                onchange={load}
              />
            {/if}
            <span class="buttons">
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => update(r, true)}
              >
                {t('account_boards_back')}
              </button>
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => update(r, false)}
              >
                {t('account_boards_renew')}
              </button>
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  </details>
{/if}

<style>
  form {
    display: grid;
    gap: var(--space-2, 0.5rem);
    max-width: 24rem;
    margin-block: var(--space-3, 0.75rem);
  }
  input,
  select {
    font: inherit;
    padding: 0.6rem;
    min-height: 44px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
    background: var(--color-surface);
    color: var(--color-text);
  }
  .list {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .list li {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
    align-items: center;
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--color-surface-2);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .muted {
    color: var(--color-muted);
  }
  .warn {
    font-weight: 700;
  }
</style>
