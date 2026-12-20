<script lang="ts">
  // Electronics lab EL-k2b1 and EL-l1 (docs/specs/electronics-lab.md EL-40 to EL-44, migration
  // 0337): the organisation's admin sees its boards by their code, model and dates, and reports one
  // lost, stolen or broken. A report lasts 12 months unless renewed; five or more in a week wait for
  // a check by support. A reported board seen again elsewhere shows the month only. Hidden while the
  // board register is closed (the `board_register` legal switch); the database checks everything.
  // EL-l2 (EL-45, EL-46, migration 0338): a board listed as lost by someone else shows a neutral
  // note with a way to return it through Robots For All; the list opens by itself the first time.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import BoardReturn from './BoardReturn.svelte';

  interface Board {
    id: string;
    code: string;
    model: string;
    first_seen: string;
    last_seen: string;
    reason: 'lost' | 'stolen' | 'broken' | null;
    reported_on: string | null;
    expires_on: string | null;
    held: boolean | null;
    seen_again: string | null;
    lost_elsewhere: boolean;
    finding: 'asked' | 'contacts' | 'courier' | 'declined' | 'done' | null;
    return_id: string | null;
    return_status: 'asked' | 'contacts' | 'courier' | 'declined' | 'done' | null;
  }
  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
  }
  let { client, labels, orgId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, n: string) => t(key).replace('{n}', n);
  const MODELS: Record<string, string> = {
    microbit: 'controller_microbit',
    pico: 'controller_pico',
    esp32: 'controller_esp'
  };
  const REASONS = ['lost', 'stolen', 'broken'] as const;

  let open = $state(false);
  let rows = $state<Board[] | null>(null);
  let error = $state('');
  let notice = $state('');
  let busy = $state(false);
  let picking = $state<string | null>(null);
  let shown = $state(false);

  // Shown once (EL-45): the list opens by itself for a found board this phone hasn't seen yet.
  const SEEN = 'rfa-found-boards';
  function firstTime(found: string[]): boolean {
    try {
      const seen = JSON.parse(localStorage.getItem(SEEN) ?? '[]') as unknown;
      const known = Array.isArray(seen) ? seen.filter((x) => typeof x === 'string') : [];
      const fresh = found.filter((id) => !known.includes(id));
      if (fresh.length > 0) localStorage.setItem(SEEN, JSON.stringify([...known, ...fresh]));
      return fresh.length > 0;
    } catch {
      return false;
    }
  }

  async function load() {
    try {
      rows = await client.rpc<Board[]>('org_boards', { p_org: orgId });
      const found = rows.filter((b) => b.lost_elsewhere && b.finding === null).map((b) => b.id);
      if (firstTime(found)) shown = true;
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
      picking = null;
      await load();
    } catch (e) {
      error = /already reported/.test(String(e)) ? t('account_boards_already') : t('account_error');
    } finally {
      busy = false;
    }
  }
  const report = (b: Board, reason: (typeof REASONS)[number]) =>
    act(async () => {
      const held = await client.rpc<boolean>('report_org_board', {
        p_org: orgId,
        p_board: b.id,
        p_reason: reason
      });
      if (held) notice = t('account_boards_held_now');
    });
  const update = (b: Board, back: boolean) =>
    act(() => client.rpc('update_org_board_report', { p_org: orgId, p_board: b.id, p_back: back }));
</script>

{#if open}
  <details class="boards" data-testid="org-boards" open={shown}>
    <summary>{t('account_boards_title')}</summary>
    <p class="muted">{t('account_boards_intro')}</p>
    {#if error}<p role="alert">{error}</p>{/if}
    {#if notice}<p role="status">{notice}</p>{/if}
    {#if rows === null}
      <p>{t('module_list_loading')}</p>
    {:else if rows.length === 0}
      <p>{t('account_boards_none')}</p>
    {:else}
      <ul class="list">
        {#each rows as b (b.id)}
          <li class:lost={b.reason !== null}>
            <strong class="code">{b.code}</strong>
            <span>{t(MODELS[b.model] ?? b.model)}</span>
            <span class="muted">{fill('account_boards_last_seen', b.last_seen)}</span>
            {#if b.lost_elsewhere}
              <BoardReturn
                {client}
                {labels}
                side="finder"
                status={b.finding}
                {orgId}
                boardId={b.id}
                onchange={load}
              />
            {/if}
            {#if b.reason !== null}
              <span>{fill(`account_boards_reported_${b.reason}`, b.reported_on ?? '')}</span>
              <span class="muted">{fill('account_boards_report_ends', b.expires_on ?? '')}</span>
              {#if b.held}<span class="muted">{t('account_boards_held')}</span>{/if}
              {#if b.seen_again !== null}
                <span class="warn" role="status">
                  {fill('account_boards_seen_month', b.seen_again)}
                </span>
              {/if}
              {#if b.return_id !== null}
                <BoardReturn
                  {client}
                  {labels}
                  side="owner"
                  status={b.return_status}
                  returnId={b.return_id}
                  onchange={load}
                />
              {/if}
              <span class="buttons">
                <button
                  class="button secondary"
                  type="button"
                  disabled={busy}
                  onclick={() => update(b, true)}
                >
                  {t('account_boards_back')}
                </button>
                <button
                  class="button secondary"
                  type="button"
                  disabled={busy}
                  onclick={() => update(b, false)}
                >
                  {t('account_boards_renew')}
                </button>
              </span>
            {:else if picking === b.id}
              <fieldset>
                <legend>{t('account_boards_what')}</legend>
                <span class="buttons">
                  {#each REASONS as r (r)}
                    <button
                      class="button secondary"
                      type="button"
                      disabled={busy}
                      onclick={() => report(b, r)}
                    >
                      {t(`account_boards_reason_${r}`)}
                    </button>
                  {/each}
                  <button class="button plain" type="button" onclick={() => (picking = null)}>
                    {t('account_boards_cancel')}
                  </button>
                </span>
              </fieldset>
            {:else if !b.lost_elsewhere}
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => (picking = b.id)}
              >
                {t('account_boards_mark_lost')}
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </details>
{/if}

<style>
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
  .code {
    letter-spacing: 0.05em;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
  }
  .muted {
    color: var(--color-muted);
  }
  .warn {
    font-weight: 700;
  }
</style>
