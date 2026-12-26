<script lang="ts">
  // Event builder EV-PAY-d2 (EV-79; migration 0491): on an event organiser's settings, its admin
  // sees our invoices to it: fixed services (prepaid), the monthly invoice of our sales-based fees
  // and any deposit, each with its due date, plus its payment terms and credit limit. Paying by
  // EFT is marked by us; paying through our payment link comes later (EV-PAY-d3).
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import { rand } from '../competitions/tickets';

  interface Invoice {
    number: string;
    kind: 'prepay' | 'sales' | 'deposit';
    period: string | null;
    event: string | null;
    total_cents: number;
    issued_on: string;
    due_on: string;
    status: 'open' | 'paid';
    overdue: boolean;
  }
  interface Mine {
    invoices: Invoice[];
    terms_days: number;
    credit_limit_cents: number | null;
    open_cents: number;
    blocked: boolean;
  }
  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
  }
  let { client, labels, orgId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let mine = $state<Mine | null>(null);
  onMount(async () => {
    try {
      mine = await client.rpc<Mine>('my_host_invoices', { p_org: orgId });
    } catch {
      mine = null;
    }
  });
  const what = (i: Invoice) =>
    i.kind === 'sales'
      ? `${t('account_invoices_sales')} ${i.period?.slice(0, 7) ?? ''}`
      : i.kind === 'deposit'
        ? `${t('account_invoices_deposit')} ${i.event ?? ''}`
        : `${t('account_invoices_services')} ${i.event ?? ''}`;
</script>

{#if mine && mine.invoices.length > 0}
  <details class="host-invoices">
    <summary>{t('account_invoices_title')}</summary>
    <p>
      {`${t('account_invoices_terms')} ${mine.terms_days}.`}
      {#if mine.credit_limit_cents !== null}
        {`${t('account_invoices_limit')} ${rand(mine.credit_limit_cents)} (${t('account_invoices_open')} ${rand(mine.open_cents)}).`}
      {/if}
    </p>
    {#if mine.blocked}<p class="error" role="alert">{t('account_invoices_blocked')}</p>{/if}
    <ul>
      {#each mine.invoices as i (i.number)}
        <li>
          <strong>{i.number}</strong>: {what(i)} · {rand(i.total_cents)} · {i.status === 'paid'
            ? t('account_invoices_paid')
            : `${t('account_invoices_due')} ${i.due_on}`}
          {#if i.status === 'open' && i.overdue}
            <strong class="error">· {t('account_invoices_overdue')}</strong>
          {/if}
        </li>
      {/each}
    </ul>
  </details>
{/if}

<style>
  .host-invoices {
    margin-block: 1rem;
  }
</style>
