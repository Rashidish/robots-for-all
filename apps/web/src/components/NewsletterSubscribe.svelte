<script lang="ts">
  // Newsletter NL-a2a (spec NL-1 to NL-3): adults subscribe by email with double opt-in, choose
  // sections and language, and leave with one tap. Subscribing works signed out (through /db/,
  // no session sent); a signed-in adult also sees and changes their own subscription. The
  // database refuses everything while the newsletter_subscriptions legal switch is off.
  // The Build TB-k2: *Send me The Build* and *Alerts* are separate ticks, nothing ticked at first;
  // after subscribing, a Check your email page with *Send it again*; after unsubscribing, the
  // do-not-send line with *Choose sections instead* and *Subscribe again*.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { learnerHere } from '../store/cart';
  import { goodPhone, readLink, SECTIONS, WORDING_VERSION } from '../newsletter/link';
  import { featureOn } from '../site';

  interface Mine {
    status: 'pending' | 'active';
    sections: string[];
    language: string;
    monthly: boolean;
    alerts: boolean;
    confirmed_at: string | null;
    unsubscribe_token: string;
  }
  interface Props {
    labels: Record<string, string>;
    language: string;
    languages: { code: string; native: string }[];
  }
  let { labels, language, languages }: Props = $props();
  const t = (key: string, vars: Record<string, string> = {}) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v), labels[key] ?? key);

  let state = $state<'loading' | 'learner' | 'ready'>('loading');
  let notice = $state('');
  let noticeBad = $state(false);
  let email = $state('');
  // Modules MOD-g4an and MOD-g4ao: each channel is a sub-switch; only the ones on are offered.
  const emailOn = featureOn('newsletter_email');
  const whatsappOn = featureOn('newsletter_whatsapp');
  let channel = $state<'email' | 'whatsapp'>(emailOn || !whatsappOn ? 'email' : 'whatsapp');
  let phone = $state('');
  let chosen = $state<string[]>([]);
  let lang = $state('en');
  let adult = $state(false);
  let sending = $state(false);
  let sent = $state(false);
  let error = $state('');
  let mine = $state<Mine | null>(null);
  let saved = $state(false);
  let monthly = $state(false);
  let alerts = $state(false);
  let left = $state(false);
  let resent = $state(false);
  /** The address the Check your email page names and sends again to. */
  let sentTo = $state('');
  let resending = $state(false);
  let emailInput = $state<HTMLInputElement | null>(null);
  let sectionsBox = $state<HTMLElement | null>(null);

  async function publicRpc(fn: string, body: Record<string, unknown>): Promise<Response> {
    return fetch(`/db/rest/v1/rpc/${fn}`, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
  }

  async function followLink() {
    const link = readLink(window.location.hash);
    if (!link) return;
    history.replaceState(null, '', window.location.pathname);
    // A link opened in the tab that is still on the Check your email page starts afresh.
    sent = false;
    resent = false;
    try {
      const fn = link.kind === 'stopalerts' ? 'newsletter_stop_alerts' : `newsletter_${link.kind}`;
      const res = await publicRpc(fn, { p_token: link.token });
      const ok = res.ok && (await res.json()) === true;
      if (link.kind === 'confirm') {
        notice = t(ok ? 'newsletter_sub_confirmed' : 'newsletter_sub_confirm_bad');
      } else if (link.kind === 'stopalerts') {
        notice = t(ok ? 'newsletter_sub_alerts_stopped' : 'newsletter_sub_alerts_stop_bad');
      } else {
        notice = t(ok ? 'newsletter_sub_unsubscribed' : 'newsletter_sub_unsubscribe_bad');
        left = ok;
      }
      noticeBad = !ok;
    } catch {
      notice = t('newsletter_sub_offline');
      noticeBad = true;
    }
  }

  async function loadMine() {
    const client = browserClient();
    const session = await client.session().catch(() => null);
    if (!session) return;
    try {
      const rows = await client.rpc<Mine[]>('my_newsletter');
      mine = rows[0] ?? null;
      if (mine) {
        chosen = [...mine.sections];
        lang = mine.language;
        monthly = mine.monthly;
        alerts = mine.alerts;
      }
    } catch {
      mine = null;
    }
  }

  onMount(async () => {
    let tab: Storage | null;
    try {
      tab = window.sessionStorage;
    } catch {
      tab = null;
    }
    if (learnerHere(tab)) {
      state = 'learner';
      return;
    }
    lang = languages.some((l) => l.code === language) ? language : 'en';
    // A link opened while the page is already open in this tab changes only the hash.
    window.addEventListener('hashchange', () => void followLink());
    await followLink();
    await loadMine();
    state = 'ready';
  });

  async function subscribe(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    const whatsapp = channel === 'whatsapp';
    const address = whatsapp ? goodPhone(phone) : /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
    if (!address || !choicesOk() || !adult) {
      error = t(whatsapp ? 'newsletter_sub_fix_whatsapp' : 'newsletter_sub_fix');
      return;
    }
    sending = true;
    const common = {
      p_sections: monthly ? chosen : [],
      p_language: lang,
      p_adult: adult,
      p_wording: WORDING_VERSION,
      p_monthly: monthly,
      p_alerts: alerts
    };
    try {
      const res = whatsapp
        ? await publicRpc('newsletter_subscribe_whatsapp', { p_phone: phone.trim(), ...common })
        : await publicRpc('newsletter_subscribe', { p_email: email.trim(), ...common });
      if (res.ok) {
        sentTo = whatsapp ? '' : email.trim();
        sent = true;
        left = false;
        notice = '';
      } else if (res.status < 500) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        error = t('newsletter_sub_refused', { reason: body.message ?? String(res.status) });
      } else error = t('newsletter_sub_failed');
    } catch {
      error = t('newsletter_sub_offline');
    }
    sending = false;
  }

  /** At least one of the two ticks, and a section with the monthly issue. */
  const choicesOk = () => (monthly || alerts) && (!monthly || chosen.length > 0);

  async function save() {
    error = '';
    saved = false;
    if (!choicesOk()) {
      error = t('newsletter_sub_fix');
      return;
    }
    try {
      await browserClient().rpc('newsletter_update_mine', {
        p_sections: monthly ? chosen : [],
        p_language: lang,
        p_monthly: monthly,
        p_alerts: alerts
      });
      saved = true;
    } catch (err) {
      error =
        err instanceof AccountError && err.status < 500
          ? t('newsletter_sub_refused', { reason: err.message })
          : t('newsletter_sub_failed');
    }
  }

  async function leave() {
    if (!mine) return;
    try {
      const res = await publicRpc('newsletter_unsubscribe', { p_token: mine.unsubscribe_token });
      if (!res.ok) throw new Error(String(res.status));
      mine = null;
      chosen = [];
      monthly = false;
      alerts = false;
      notice = t('newsletter_sub_unsubscribed');
      noticeBad = false;
      left = true;
    } catch {
      error = t('newsletter_sub_failed');
    }
  }

  /** *Send it again*: the same link once more (at most three times, not within two minutes). */
  async function resend() {
    resending = true;
    resent = false;
    error = '';
    try {
      const res = await publicRpc('newsletter_resend', { p_email: sentTo });
      if (res.ok) resent = true;
      else error = t('newsletter_sub_failed');
    } catch {
      error = t('newsletter_sub_offline');
    }
    resending = false;
  }

  function again(focus: 'sections' | 'email') {
    left = false;
    notice = '';
    sent = false;
    if (focus === 'sections') monthly = true;
    // Wait for the form to show what was just ticked, then move to it.
    requestAnimationFrame(() => {
      if (focus === 'sections') sectionsBox?.focus();
      else emailInput?.focus();
    });
  }

  const since = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString(language === 'en' ? 'en-ZA' : language) : '';
</script>

{#if notice}
  <p class={noticeBad ? 'note bad' : 'note'} role="status">{notice}</p>
{/if}
{#if left}
  <section class="left" aria-labelledby="left-title">
    <h2 id="left-title">{t('newsletter_sub_left_title')}</h2>
    <p>{t('newsletter_sub_left_kept')}</p>
    <div class="row">
      <button type="button" class="button" onclick={() => again('sections')}>
        {t('newsletter_sub_left_sections')}
      </button>
      <button type="button" class="button" onclick={() => again('email')}>
        {t('newsletter_sub_left_again')}
      </button>
    </div>
  </section>
{/if}

{#snippet choices()}
  <fieldset>
    <legend>{t('newsletter_sub_what')}</legend>
    <label class="choice">
      <input type="checkbox" bind:checked={monthly} />
      <span>{t('newsletter_sub_monthly')}</span>
    </label>
    <label class="choice">
      <input type="checkbox" bind:checked={alerts} />
      <span>{t('newsletter_sub_alerts')}</span>
    </label>
  </fieldset>
  {#if monthly}
    <fieldset bind:this={sectionsBox} tabindex="-1">
      <legend>{t('newsletter_sub_sections')}</legend>
      {#each SECTIONS as s (s)}
        <label class="choice">
          <input type="checkbox" bind:group={chosen} value={s} />
          {t(`newsletter_sub_section_${s}`)}
        </label>
      {/each}
    </fieldset>
  {/if}
  {#if languages.length > 1}
    <label class="field">
      {t('newsletter_sub_language')}
      <select bind:value={lang}>
        {#each languages as l (l.code)}<option value={l.code}>{l.native}</option>{/each}
      </select>
    </label>
  {/if}
{/snippet}

{#if state === 'loading'}
  <p>{t('newsletter_sub_loading')}</p>
{:else if state === 'learner'}
  <p class="note">{t('newsletter_sub_learner')}</p>
{:else if mine}
  <section class="mine">
    <h2>{t('newsletter_sub_yours')}</h2>
    <p>
      {mine.status === 'active'
        ? t('newsletter_sub_active', { date: since(mine.confirmed_at) })
        : t('newsletter_sub_pending')}
    </p>
    {@render choices()}
    {#if error}<p role="alert">{error}</p>{/if}
    {#if saved}<p role="status">{t('newsletter_sub_saved')}</p>{/if}
    <div class="row">
      <button type="button" class="button" onclick={save}>{t('newsletter_sub_save')}</button>
      <button type="button" class="button" onclick={leave}>
        {t('newsletter_sub_unsubscribe')}
      </button>
    </div>
  </section>
{:else if sent && channel === 'whatsapp'}
  <p class="note" role="status">{t('newsletter_sub_sent_whatsapp')}</p>
{:else if sent}
  <section class="check" aria-labelledby="check-title">
    <h2 id="check-title">{t('newsletter_sub_check_title')}</h2>
    <p role="status">{t('newsletter_sub_sent')}</p>
    <p>{t('newsletter_sub_check_to', { email: sentTo })}</p>
    <p class="muted">{t('newsletter_sub_check_spam')}</p>
    {#if error}<p role="alert">{error}</p>{/if}
    {#if resent}<p role="status">{t('newsletter_sub_resent')}</p>{/if}
    <div class="row">
      <button type="button" class="button" onclick={resend} disabled={resending}>
        {t('newsletter_sub_resend')}
      </button>
      <button type="button" class="button" onclick={() => again('email')}>
        {t('newsletter_sub_other_address')}
      </button>
    </div>
  </section>
{:else if !left && !emailOn && !whatsappOn}
  <p class="note" role="status">{t('newsletter_sub_channels_off')}</p>
{:else if !left}
  <form onsubmit={subscribe} novalidate>
    {#if emailOn && whatsappOn}
      <fieldset>
        <legend>{t('newsletter_sub_channel')}</legend>
        <label class="choice">
          <input type="radio" bind:group={channel} value="email" />
          {t('newsletter_sub_channel_email')}
        </label>
        <label class="choice">
          <input type="radio" bind:group={channel} value="whatsapp" />
          {t('newsletter_sub_channel_whatsapp')}
        </label>
      </fieldset>
    {/if}
    {#if channel === 'email'}
      <label class="field">
        {t('newsletter_sub_email')}
        <input
          type="email"
          autocomplete="email"
          maxlength="254"
          required
          bind:value={email}
          bind:this={emailInput}
        />
      </label>
    {:else}
      <label class="field">
        {t('newsletter_sub_phone')}
        <input type="tel" autocomplete="tel" maxlength="20" required bind:value={phone} />
      </label>
    {/if}
    {@render choices()}
    <label class="choice">
      <input type="checkbox" bind:checked={adult} />
      {t('newsletter_sub_adult')}
    </label>
    <p class="muted">
      {t(channel === 'whatsapp' ? 'newsletter_sub_consent_whatsapp' : 'newsletter_sub_consent')}
    </p>
    {#if error}<p role="alert">{error}</p>{/if}
    <button type="submit" class="button" disabled={sending}>{t('newsletter_sub_send')}</button>
  </form>
{/if}

<style>
  .note {
    background: var(--color-surface-2);
    padding: 0.5rem 0.75rem;
    border-radius: 0.5rem;
  }

  .note.bad {
    border-left: 4px solid var(--color-error);
  }

  form,
  .mine,
  .check,
  .left {
    display: grid;
    gap: 0.75rem;
    max-width: 30rem;
  }

  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 0.25rem;
  }

  .field {
    display: grid;
    gap: 0.25rem;
  }

  .field input,
  .field select {
    min-height: 2.75rem;
  }

  .choice {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    min-height: 2.75rem;
  }

  /* A tick with a long label sits at its first line. */
  .choice:has(span) {
    align-items: flex-start;
    padding-block: 0.5rem;
  }

  .choice:has(span) input {
    flex: none;
    margin-block-start: 0.3rem;
  }

  .check h2,
  .left h2,
  .check p,
  .left p {
    margin: 0;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
</style>
