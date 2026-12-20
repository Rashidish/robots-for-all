<script lang="ts">
  // Electronics lab EL-l2 (docs/specs/electronics-lab.md EL-45, EL-46, migration 0338): one side of
  // returning a lost board through Robots For All. The owner answers a finder's request (yes or no,
  // no reason asked); the finder asks, waits or withdraws. Email addresses show only once both
  // sides chose to share them; otherwise support arranges the return. A no tells the other side
  // nothing more than "not taken up". Nothing here says where the board is.
  import type { AccountClient } from '../account/client';

  type Status = 'asked' | 'contacts' | 'courier' | 'declined' | 'done';
  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    /** owner: answers by return id; finder: asks by organisation and board. */
    side: 'owner' | 'finder';
    status: Status | null;
    returnId?: string | null;
    orgId?: string;
    boardId?: string;
    onchange: () => Promise<void>;
  }
  let { client, labels, side, status, returnId = null, orgId, boardId, onchange }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let share = $state(true);
  let busy = $state(false);
  let error = $state('');
  let contact = $state<{ name: string | null; email: string } | null>(null);

  async function act(run: () => Promise<unknown>) {
    error = '';
    busy = true;
    try {
      await run();
      await onchange();
    } catch {
      error = t('account_error');
    } finally {
      busy = false;
    }
  }
  const answer = (yes: boolean) =>
    act(() =>
      client.rpc('answer_board_return', { p_return: returnId, p_yes: yes, p_share: yes && share })
    );
  const ask = () =>
    act(() => client.rpc('ask_board_return', { p_org: orgId, p_board: boardId, p_share: share }));
  const withdraw = () =>
    act(() => client.rpc('withdraw_board_return', { p_org: orgId, p_board: boardId }));
  async function show() {
    error = '';
    try {
      const id =
        side === 'owner'
          ? returnId
          : await client.rpc<string | null>('board_return_id', { p_org: orgId, p_board: boardId });
      const rows = await client.rpc<{ name: string | null; email: string }[]>(
        'board_return_contact',
        { p_return: id }
      );
      contact = rows[0] ?? null;
    } catch {
      error = t('account_error');
    }
  }
</script>

<div class="return" data-testid="board-return-{side}">
  {#if side === 'finder' && status === null}
    <p class="note">{t('account_boards_found_note')}</p>
  {:else if side === 'owner' && status === 'asked'}
    <p class="note">{t('account_boards_return_asked')}</p>
  {/if}
  {#if status === null || (side === 'owner' && status === 'asked')}
    <label class="share">
      <input type="checkbox" bind:checked={share} />
      {t('account_boards_return_share')}
    </label>
    <span class="buttons">
      {#if side === 'finder'}
        <button class="button secondary" type="button" disabled={busy} onclick={ask}>
          {t('account_boards_return_ask')}
        </button>
      {:else}
        <button class="button secondary" type="button" disabled={busy} onclick={() => answer(true)}>
          {t('account_boards_return_yes')}
        </button>
        <button class="button plain" type="button" disabled={busy} onclick={() => answer(false)}>
          {t('account_boards_return_no')}
        </button>
      {/if}
    </span>
  {:else if status === 'asked'}
    <p>{t('account_boards_return_waiting')}</p>
  {:else if status === 'contacts'}
    <p>{t('account_boards_return_contacts')}</p>
    {#if contact}
      <p data-testid="board-return-contact">
        {#if contact.name}{contact.name}:{/if}
        <a href="mailto:{contact.email}">{contact.email}</a>
      </p>
    {:else}
      <button class="button secondary" type="button" onclick={show}>
        {t('account_boards_return_show')}
      </button>
    {/if}
  {:else if status === 'courier'}
    <p>{t('account_boards_return_courier')}</p>
  {:else if status === 'declined'}
    <p class="muted">
      {t(
        side === 'owner' ? 'account_boards_return_you_said_no' : 'account_boards_return_not_taken'
      )}
    </p>
  {/if}
  {#if side === 'finder' && (status === 'asked' || status === 'contacts' || status === 'courier')}
    <button class="button plain" type="button" disabled={busy} onclick={withdraw}>
      {t('account_boards_return_withdraw')}
    </button>
  {/if}
  {#if error}<p role="alert">{error}</p>{/if}
</div>

<style>
  .return {
    flex-basis: 100%;
    display: grid;
    gap: 0.5rem;
  }
  .return p {
    margin: 0;
  }
  .note {
    font-weight: 700;
  }
  .share {
    display: flex;
    gap: 0.5rem;
    align-items: flex-start;
  }
  .share input {
    min-width: 24px;
    min-height: 24px;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .muted {
    color: var(--color-muted);
  }
  a {
    overflow-wrap: anywhere;
  }
</style>
