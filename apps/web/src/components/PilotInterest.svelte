<script lang="ts">
  // Pilot interest page (pilot interest PI-2 to PI-4): an adult's name, organisation, role,
  // email, kind, what they'd pilot and province or country, saved for the back office only. A
  // notice and the consent tick come first; nothing about a child and no phone number is asked.
  // The database refuses it while the pilot_interest legal switch is off, and this form then says
  // it isn't taking details yet. The hidden "website" field is a honeypot for bots. How you heard
  // about us is optional and counted only (growth engine GE-9).
  import { HEARD, KINDS, type Outcome, PILOTS, PROVINCES, sendInterest } from '../pilot/interest';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let name = $state('');
  let organisation = $state('');
  let role = $state('');
  let email = $state('');
  let kind = $state('');
  let pilot = $state('');
  let province = $state('');
  let country = $state('');
  let heard = $state('');
  let website = $state('');
  let consent = $state(false);
  let sending = $state(false);
  let outcome = $state<Outcome | null>(null);

  const notes: Record<Exclude<Outcome, 'sent'>, string> = {
    closed: 'pilot_form_closed',
    limit: 'pilot_form_limit',
    bad: 'pilot_form_bad',
    failed: 'pilot_form_failed'
  };

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!consent || sending) return;
    sending = true;
    outcome = await sendInterest({
      name,
      organisation,
      role,
      email,
      kind,
      pilot,
      province,
      country,
      heard,
      website
    });
    sending = false;
  }
</script>

{#if outcome === 'sent'}
  <p role="status" class="thanks">{t('pilot_form_thanks')}</p>
{:else}
  <form class="pilot-form" onsubmit={submit}>
    <p>{t('pilot_form_adults')}</p>
    <label>
      {t('pilot_form_name')}
      <input bind:value={name} required minlength="2" maxlength="80" autocomplete="name" />
    </label>
    <label>
      {t('pilot_form_organisation')}
      <input
        bind:value={organisation}
        required
        minlength="2"
        maxlength="120"
        autocomplete="organization"
      />
    </label>
    <label>
      {t('pilot_form_role')}
      <input
        bind:value={role}
        required
        minlength="2"
        maxlength="80"
        autocomplete="organization-title"
      />
    </label>
    <label>
      {t('pilot_form_email')}
      <input
        bind:value={email}
        required
        type="email"
        minlength="5"
        maxlength="120"
        autocomplete="email"
      />
    </label>
    <label>
      {t('pilot_form_kind')}
      <select bind:value={kind} required>
        <option value="">{t('pilot_form_choose')}</option>
        {#each KINDS as k (k)}
          <option value={k}>{t(`pilot_kind_${k}`)}</option>
        {/each}
      </select>
    </label>
    <label>
      {t('pilot_form_pilot')}
      <select bind:value={pilot} required>
        <option value="">{t('pilot_form_choose')}</option>
        {#each PILOTS as p (p)}
          <option value={p}>{t(`pilot_pilot_${p}`)}</option>
        {/each}
      </select>
    </label>
    <label>
      {t('pilot_form_province')}
      <select bind:value={province} required>
        <option value="">{t('pilot_form_choose')}</option>
        {#each PROVINCES as p (p)}
          <option value={p}>{t(`province_${p.toLowerCase()}`)}</option>
        {/each}
        <option value="outside">{t('pilot_form_outside')}</option>
      </select>
    </label>
    {#if province === 'outside'}
      <label>
        {t('pilot_form_country')}
        <input
          bind:value={country}
          required
          minlength="2"
          maxlength="60"
          autocomplete="country-name"
        />
      </label>
    {/if}
    <label>
      {t('pilot_form_heard')}
      <select bind:value={heard}>
        <option value="">{t('pilot_form_heard_none')}</option>
        {#each HEARD as h (h)}
          <option value={h}>{t(`pilot_form_heard_${h}`)}</option>
        {/each}
      </select>
    </label>
    <!-- The honeypot: hidden from people and screen readers, so only a bot fills it. -->
    <div class="hp" aria-hidden="true">
      <label>
        {t('pilot_form_website')}
        <input bind:value={website} name="website" tabindex="-1" autocomplete="off" />
      </label>
    </div>
    <p class="notice">{t('pilot_form_notice')}</p>
    <label class="consent">
      <input type="checkbox" bind:checked={consent} required />
      <span>{t('pilot_form_consent')}</span>
    </label>
    {#if outcome}
      <p role="alert">{t(notes[outcome])}</p>
    {/if}
    <button class="button" type="submit" disabled={sending}>
      {sending ? t('pilot_form_sending') : t('pilot_form_send')}
    </button>
  </form>
{/if}

<style>
  .pilot-form {
    display: grid;
    gap: var(--space-3);
  }

  .pilot-form label {
    display: grid;
    gap: var(--space-1);
    font-weight: 600;
  }

  .pilot-form input:not([type='checkbox']),
  .pilot-form select {
    box-sizing: border-box;
    width: 100%;
    min-height: var(--tap);
    font: inherit;
    font-weight: 400;
  }

  .hp {
    position: absolute;
    left: -10000px;
    width: 1px;
    height: 1px;
    overflow: hidden;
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
