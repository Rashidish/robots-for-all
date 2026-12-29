<script lang="ts">
  // Allowances AL-c (docs/specs/allowances.md AL-9, AL-10): what the school or club reached, in
  // plain words, with Upgrade for its admins and Ask a sponsor for anyone on its staff. Each
  // records a request for Robots For All (migration 0566); no price is shown (MOD-19). Nothing
  // already running is touched (AL-9): only the new thing waits.
  import type { AccountClient } from '../account/client';
  import { refusalWords, type Refusal } from '../account/allowance';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
    admin: boolean;
    refusal: Refusal;
  }
  let { client, labels, orgId, admin, refusal }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let busy = $state(false);
  let sent = $state('');
  let error = $state('');

  async function ask(kind: 'upgrade' | 'sponsor') {
    busy = true;
    error = '';
    try {
      const [row] = await client.rpc<{ id: string; asked_at: string; already: boolean }[]>(
        'request_allowance',
        { p_org: orgId, p_kind: kind, p_allowance: refusal.allowance }
      );
      sent = row?.already
        ? t('account_allowance_already').replace(
            '{date}',
            new Date(row.asked_at).toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'long'
            })
          )
        : t(
            kind === 'upgrade' ? 'account_allowance_upgrade_sent' : 'account_allowance_sponsor_sent'
          );
    } catch (err) {
      error = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

<div class="allowance" role="alert" data-allowance={refusal.allowance}>
  <p>{refusalWords(refusal, t)}</p>
  {#if sent}
    <p role="status">{sent}</p>
  {:else}
    <div class="asks">
      {#if admin}
        <button type="button" class="button" disabled={busy} onclick={() => ask('upgrade')}>
          {t('account_allowance_upgrade')}
        </button>
      {/if}
      <button type="button" class="button" disabled={busy} onclick={() => ask('sponsor')}>
        {t('account_allowance_sponsor')}
      </button>
    </div>
    {#if !admin}<p class="muted">{t('account_allowance_admin_note')}</p>{/if}
  {/if}
  {#if error}<p class="error">{error}</p>{/if}
</div>

<style>
  .allowance {
    border: 1px solid var(--color-surface-2);
    border-radius: 0.5rem;
    padding: 0.75rem;
    margin: 0.5rem 0;
  }
  .allowance p {
    margin: 0 0 0.5rem;
  }
  .asks {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .muted {
    color: var(--color-muted);
  }
  .error {
    color: var(--color-error);
  }
</style>
