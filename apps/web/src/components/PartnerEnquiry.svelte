<script lang="ts">
  // Foundation page "Talk to us" (foundation page v1.0 §3): an organisation's contact details,
  // province, number of centres and a message, saved for the back office only. A notice and a
  // consent line come first; nothing about a child is asked. The database refuses it while the
  // partner_enquiries legal switch is off, and this form then says enquiries aren't open yet.
  import { type Outcome, PROVINCES, sendEnquiry } from '../partners/enquiry';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let organisation = $state('');
  let contactName = $state('');
  let contact = $state('');
  let province = $state('');
  let centres = $state('');
  let message = $state('');
  let consent = $state(false);
  let sending = $state(false);
  let outcome = $state<Outcome | null>(null);

  const notes: Record<Exclude<Outcome, 'sent'>, string> = {
    closed: 'partners_form_closed',
    limit: 'partners_form_limit',
    bad: 'partners_form_bad',
    card: 'card_number_refused',
    failed: 'partners_form_failed'
  };

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!consent || sending) return;
    sending = true;
    outcome = await sendEnquiry({
      organisation,
      contactName,
      contact,
      province,
      centres: Number(centres),
      message
    });
    sending = false;
  }
</script>

{#if outcome === 'sent'}
  <p role="status" class="thanks">{t('partners_form_thanks')}</p>
{:else}
  <form class="enquiry" onsubmit={submit}>
    <p>{t('partners_form_intro')}</p>
    <label>
      {t('partners_form_organisation')}
      <input
        bind:value={organisation}
        required
        minlength="2"
        maxlength="120"
        autocomplete="organization"
      />
    </label>
    <label>
      {t('partners_form_contact_name')}
      <input bind:value={contactName} required minlength="2" maxlength="80" autocomplete="name" />
    </label>
    <label>
      {t('partners_form_contact')}
      <input bind:value={contact} required minlength="5" maxlength="120" autocomplete="email" />
    </label>
    <label>
      {t('partners_form_province')}
      <select bind:value={province} required>
        <option value="">{t('partners_form_choose')}</option>
        {#each PROVINCES as p (p)}
          <option value={p}>{t(`province_${p.toLowerCase()}`)}</option>
        {/each}
      </select>
    </label>
    <label>
      {t('partners_form_centres')}
      <input bind:value={centres} required type="number" min="1" max="10000" inputmode="numeric" />
    </label>
    <label>
      {t('partners_form_message')}
      <textarea bind:value={message} maxlength="2000" rows="4"></textarea>
    </label>
    <p class="notice">{t('partners_form_notice')}</p>
    <label class="consent">
      <input type="checkbox" bind:checked={consent} required />
      <span>{t('partners_form_consent')}</span>
    </label>
    {#if outcome}
      <p role="alert">{t(notes[outcome])}</p>
    {/if}
    <button class="button" type="submit" disabled={sending}>
      {sending ? t('partners_form_sending') : t('partners_form_send')}
    </button>
  </form>
{/if}

<style>
  .enquiry {
    display: grid;
    gap: var(--space-3);
  }

  .enquiry label {
    display: grid;
    gap: var(--space-1);
    font-weight: 600;
  }

  .enquiry input:not([type='checkbox']),
  .enquiry select,
  .enquiry textarea {
    box-sizing: border-box;
    width: 100%;
    min-height: var(--tap);
    font: inherit;
    font-weight: 400;
  }

  .consent {
    grid-template-columns: auto 1fr;
    align-items: start;
    min-height: var(--tap);
  }

  .consent input {
    width: 1.5rem;
    height: 1.5rem;
  }

  .consent span {
    font-weight: 400;
  }

  .notice {
    margin: 0;
    color: var(--color-muted);
    font-size: var(--text-sm);
  }

  .thanks {
    padding: var(--space-4);
    border-radius: var(--radius);
    background: var(--color-tint);
    color: var(--color-on-tint);
  }
</style>
