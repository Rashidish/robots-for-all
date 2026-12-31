<script lang="ts">
  import { forgetRegisteredIfNobody } from '../access/registered-clear';
  // Your account (M5 step 3b): sign in with a one-time code by email, set the name others see,
  // sign out. Learners don't need an account for lessons, templates or the code editor.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient, browserClient } from '../account/client';
  import Children from './Children.svelte';
  import Family from './Family.svelte';
  import ParentPanel from './ParentPanel.svelte';
  import type { WeeklyVoice } from '../voice/weekly-voice';
  import Personal from './Personal.svelte';
  import type { ToolHelp } from '../guides/page';
  import Organisations from './Organisations.svelte';
  import MyBoardReports from './MyBoardReports.svelte';
  import StaffInbox from './StaffInbox.svelte';
  import WhoPrompt from './WhoPrompt.svelte';
  import AgeScreen from './AgeScreen.svelte';
  import { type AgeState, type AgeStep, ageStep } from '../account/age-screen';
  import ConfidencePrompt from './ConfidencePrompt.svelte';
  import { inviteFromHash } from '../account/classes';
  import { normalisePhone } from '../account/parent';

  interface Props {
    labels: Record<string, string>;
    languages: { code: string; native: string }[];
    /** The AI helper is on (site switch): show its parent and class controls (M6). */
    helper?: boolean;
    /** Parents may choose WhatsApp, SMS or email for the weekly question (site switch, PE-b). */
    channels?: boolean;
    formal?: boolean;
    /** Event organisers (EV-30): the guest_teams site switch. */
    guests?: boolean;
    /** Live help sessions are on (LS-7c2): parents may get reminders by WhatsApp. */
    live?: boolean;
    /** Listen to the weekly question in the inbox (voice VO-d2b), or null when off. */
    weeklyVoice?: WeeklyVoice | null;
    /** How do I…? for the class tools (guides GD-d4a). */
    classHelp?: ToolHelp | null;
    /** Where a learner signs in (the age screen's under-18 note, AP-6a). */
    learnerHref?: string;
    /** Adults may get their code by WhatsApp too (site switch whatsapp_code, AP-b4a). */
    whatsapp?: boolean;
    /** This week's Nugget, worked out on the phone (NG-16), for the class's Nugget board. */
    weekly?: string | null;
  }
  let {
    labels,
    languages,
    helper = false,
    channels = false,
    formal = false,
    guests = false,
    live = false,
    weeklyVoice = null,
    classHelp = null,
    learnerHref = '/class/',
    whatsapp = false,
    weekly = null
  }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let client: AccountClient | undefined;
  let step = $state<'loading' | 'email' | 'code' | 'signed-in'>('loading');
  let email = $state('');
  // How the code comes (AP-b4a): by email, or by WhatsApp to `phone` (+27…, once checked).
  let via = $state<'email' | 'phone'>('email');
  let phone = $state('');
  let sentTo = '';
  let code = $state('');
  let displayName = $state('');
  let busy = $state(false);
  let message = $state('');
  let error = $state('');
  // The neutral age screen (AP-6a): 'ask' until answered while its legal switch is on.
  let age = $state<AgeStep>('ok');

  async function loadAge() {
    try {
      age = ageStep(await client?.rpc<AgeState>('adult_age_state'));
    } catch {
      // An older database without the age screen: the account works as before.
      age = 'ok';
    }
  }

  onMount(async () => {
    client = browserClient();
    // An invitation link opened while this page is already open changes only the # part.
    window.addEventListener('hashchange', () => {
      if (step === 'signed-in' && age === 'ok') {
        void acceptInvite();
        void acceptGuardian();
      }
    });
    try {
      const s = await client.session();
      step = s ? 'signed-in' : 'email';
      if (s) {
        void import('../news/dot').then(({ checkNews }) => checkNews());
        await loadAge();
        // Invitations wait until the age question is answered (the database refuses them before).
        if (age === 'ok') {
          await acceptInvite();
          await acceptGuardian();
        }
        await loadName();
      }
    } catch {
      step = 'email';
    }
  });

  /** A colleague's invitation link (#invite=…): joined once signed in (M5 step 3d). */
  let joined = $state(false);
  // A second parent or guardian opening the family group's link (family spec FF-7).
  async function acceptGuardian() {
    const token = /^#guardian=([0-9a-f]{64})$/.exec(location.hash)?.[1];
    if (!token || !client) return;
    history.replaceState(null, '', location.pathname);
    try {
      await client.rpc('accept_guardian_invitation', { p_token: token });
      message = t('family_guardian_waiting');
    } catch (err) {
      error = err instanceof Error && err.message ? err.message : t('account_error');
    }
  }

  async function acceptInvite() {
    const token = inviteFromHash(location.hash);
    if (!token || !client) return;
    history.replaceState(null, '', location.pathname);
    try {
      await client.rpc('accept_staff_invitation', { p_token: token });
      joined = true;
      message = t('account_staff_joined');
    } catch (err) {
      error = err instanceof Error && err.message ? err.message : t('account_error');
    }
  }

  async function loadName() {
    const rows = await client?.select<{ display_name: string }>('adults', 'display_name');
    displayName = rows?.[0]?.display_name ?? '';
  }

  async function run(work: () => Promise<void>) {
    if (!navigator.onLine) {
      error = t('account_offline');
      return;
    }
    busy = true;
    error = '';
    message = '';
    try {
      await work();
    } catch {
      error = t('account_error');
    } finally {
      busy = false;
    }
  }

  const sendCode = (e: SubmitEvent) => {
    e.preventDefault();
    if (!navigator.onLine) {
      error = t('account_offline');
      return;
    }
    const number = via === 'phone' ? normalisePhone(phone) : null;
    if (via === 'phone' && !number) {
      error = t('account_phone_wrong');
      return;
    }
    busy = true;
    error = '';
    message = '';
    void (async () => {
      try {
        if (number) {
          await client?.requestPhoneCode(number);
          sentTo = number;
        } else await client?.requestCode(email);
        step = 'code';
        message = t(number ? 'account_code_sent_whatsapp' : 'account_code_sent');
      } catch (err) {
        // 429: too many codes asked for (the email service's hourly limit). Otherwise the step and
        // status code, so the problem can be found; nothing personal is shown.
        const status = err instanceof AccountError ? err.status : 0;
        error =
          status === 429
            ? t('account_too_many')
            : status === 400 || status === 422
              ? t(number ? 'account_phone_wrong' : 'account_email_wrong')
              : `${t('account_code_not_sent')} (code ${status})`;
      } finally {
        busy = false;
      }
    })();
  };

  // Which step failed, so a failed sign-in can be told apart (a wrong or old code, or the account
  // not set up afterwards). Shows only the step and the server's status code: nothing personal.
  const stepFailed = (stepName: string, err: unknown) =>
    `${t('account_setup_failed')} (${stepName} ${err instanceof AccountError ? err.status : 0})`;

  const signIn = (e: SubmitEvent) => {
    e.preventDefault();
    if (!navigator.onLine) {
      error = t('account_offline');
      return;
    }
    busy = true;
    error = '';
    message = '';
    void (async () => {
      try {
        try {
          if (via === 'phone') await client?.verifyPhoneCode(sentTo, code);
          else await client?.verifyCode(email, code);
        } catch (err) {
          error =
            err instanceof AccountError && err.status < 500
              ? t('account_code_wrong')
              : stepFailed('verify', err);
          return;
        }
        try {
          // Creates the account's row and stops any dormancy countdown (M5 spec §7.5).
          await client?.rpc('touch_adult', {});
        } catch (err) {
          error = stepFailed('touch_adult', err);
          return;
        }
        await loadAge();
        // Invitations wait until the age question is answered (the database refuses them before).
        if (age === 'ok') {
          await acceptInvite();
          await acceptGuardian();
        }
        try {
          await loadName();
        } catch (err) {
          error = stepFailed('adults', err);
          return;
        }
        code = '';
        step = 'signed-in';
      } finally {
        busy = false;
      }
    })();
  };

  const saveName = (e: SubmitEvent) => {
    e.preventDefault();
    return run(async () => {
      await client?.rpc('touch_adult', { p_display_name: displayName });
      message = t('account_saved');
    });
  };

  const signOut = () =>
    run(async () => {
      await client?.signOut();
      // ADR-0032: the last session gone, the server stops letting this phone past the tries.
      void forgetRegisteredIfNobody();
      step = 'email';
      displayName = '';
    });
</script>

<div class="account" aria-live="polite">
  {#if step === 'loading'}
    <p>{t('account_loading')}</p>
  {:else if step === 'email'}
    <form onsubmit={sendCode}>
      {#if via === 'phone'}
        <label for="account-phone">{t('account_phone')}</label>
        <input
          id="account-phone"
          type="tel"
          autocomplete="tel"
          inputmode="tel"
          aria-describedby="account-phone-hint"
          required
          bind:value={phone}
        />
        <p class="muted" id="account-phone-hint">{t('account_phone_hint')}</p>
      {:else}
        <label for="account-email">{t('account_email')}</label>
        <input id="account-email" type="email" autocomplete="email" required bind:value={email} />
      {/if}
      <button class="button" type="submit" disabled={busy}>{t('account_send_code')}</button>
      {#if whatsapp}
        <button
          type="button"
          class="plain"
          data-testid="account-via"
          onclick={() => {
            via = via === 'phone' ? 'email' : 'phone';
            error = '';
          }}
        >
          {t(via === 'phone' ? 'account_use_email' : 'account_use_whatsapp')}
        </button>
      {/if}
    </form>
  {:else if step === 'code'}
    <form onsubmit={signIn}>
      <label for="account-code">
        {t(via === 'phone' ? 'account_code_whatsapp' : 'account_code')}
      </label>
      <input
        id="account-code"
        inputmode="numeric"
        autocomplete="one-time-code"
        pattern={'[0-9 ]{6,8}'}
        required
        bind:value={code}
      />
      <button class="button" type="submit" disabled={busy}>{t('account_sign_in')}</button>
      <button type="button" class="plain" onclick={() => (step = 'email')}>
        {t(via === 'phone' ? 'account_other_phone' : 'account_other_email')}
      </button>
    </form>
  {:else if age === 'paused'}
    <div class="paused" data-testid="age-paused">
      <p><strong>{t('account_age_under')}</strong></p>
      <p>{t('account_age_under_text')}</p>
      <p><a class="button secondary" href={learnerHref}>{t('account_age_learner')}</a></p>
      <p><button type="button" class="plain" onclick={signOut}>{t('account_sign_out')}</button></p>
    </div>
  {:else if age === 'ask' && client}
    <p><strong>{t('account_signed_in')}</strong></p>
    <AgeScreen
      {client}
      {labels}
      onadult={() => {
        age = 'ok';
        void acceptInvite();
        void acceptGuardian();
      }}
      onunder={() => (age = 'paused')}
    />
    <p><button type="button" class="plain" onclick={signOut}>{t('account_sign_out')}</button></p>
  {:else}
    <p><strong>{t('account_signed_in')}</strong></p>
    <form onsubmit={saveName}>
      <label for="account-name">{t('account_display_name')}</label>
      <input id="account-name" maxlength="60" minlength="2" required bind:value={displayName} />
      <button class="button" type="submit" disabled={busy}>{t('account_save')}</button>
    </form>
    <p><button type="button" class="plain" onclick={signOut}>{t('account_sign_out')}</button></p>
    {#if client}
      <WhoPrompt {client} {labels} />
      <ConfidencePrompt {client} {labels} />
      <Children {client} {labels} {helper} />
      <StaffInbox {client} {labels} />
      <ParentPanel {client} {labels} {channels} {live} {weeklyVoice} />
      <Family {client} {labels} {languages} />
      <Personal {client} {labels} {languages} />
      {#key joined}<Organisations
          {client}
          {labels}
          {languages}
          {helper}
          {formal}
          {guests}
          {classHelp}
          {weekly}
        />{/key}
      <MyBoardReports {client} {labels} />
    {/if}
  {/if}
  {#if message}<p class="message" role="status">{message}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</div>

<style>
  .account form {
    display: grid;
    gap: var(--space-2);
    max-width: 24rem;
    margin-block: var(--space-4);
  }
  .account input {
    font: inherit;
    padding: 0.6rem;
    min-height: 44px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  .account button {
    min-height: 44px;
    font: inherit;
    cursor: pointer;
  }
  .account .button {
    border: 0;
    justify-content: center;
    font-weight: 600;
  }
  .account .plain {
    border: 0;
    background: none;
    color: var(--color-link, inherit);
    text-decoration: underline;
    padding: 0;
    justify-self: start;
  }
  .error {
    color: var(--color-error);
  }
  .paused {
    margin-block: var(--space-4);
    padding: var(--space-3) var(--space-4);
    border-inline-start: 4px solid var(--color-accent);
    background: var(--color-surface);
  }
</style>
