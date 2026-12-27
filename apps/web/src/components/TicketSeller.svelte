<script lang="ts">
  // Event builder EV-PAY-e2 (EV-78, migration 0515): who sells a paid ticket. The host (the lead
  // or a co-host) is the seller, with its contact details; Robots For All is the platform, and the
  // seller only on our own events. Shown on the public event card and the ticket page (the
  // buyer's receipt). Refund wording waits for the lawyer (lawyer review §3.13).
  import { sellerContacts, type TicketSeller } from '../competitions/tickets';

  interface Props {
    seller: TicketSeller;
    labels: Record<string, string>;
  }
  let { seller, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const contacts = $derived(sellerContacts(seller));
</script>

<small class="seller" data-testid="ticket-seller">
  {#if seller.robots_for_all}
    {t('comp_tkt_seller_rfa')}
  {:else}
    {t('comp_tkt_seller')}: <strong>{seller.name}</strong>
    {#if contacts.length > 0}· {contacts.join(' · ')}{/if}.
    {t('comp_tkt_seller_platform')}
  {/if}
</small>

<style>
  .seller {
    display: block;
    overflow-wrap: anywhere;
  }
</style>
