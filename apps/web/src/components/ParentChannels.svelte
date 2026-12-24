<script lang="ts">
  // How a parent gets the weekly question (parent engagement PE-11): WhatsApp, SMS and email in
  // order of preference, on top of the in-app inbox (always on), the day, and whether the child's
  // nickname may appear. Each channel chosen or dropped is a consent record (migration 0062).
  import { AccountError, type AccountClient } from '../account/client';
  import {
    type Channel,
    channelChoices,
    moveChannel,
    needsPhone,
    normalisePhone,
    PARENT_NOTICE_VERSION,
    type ParentSettings
  } from '../account/parent';
  import { badgeSwitchOn } from '../account/badge-switches';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    initial: ParentSettings;
  }
  let { client, labels, initial }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  // MOD-g4i: the weekly question is a sub-switch of parent engagement (site switch
  // weekly_question); off, nothing new is asked, and the channels still carry other messages.
  const weeklyOn = badgeSwitchOn('weekly-question');

  // An adult with only a phone number (AP-b4b2b) has no email to choose; their own number is
  // offered for WhatsApp or SMS.
  const choices = channelChoices(initial);
  const OPTIONAL: Channel[] = choices.optional;
  const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
  // The parent's choices, in order (the inbox is added when saving).
  let chosen = $state<Channel[]>(
    initial.channels.filter((c) => c !== 'inbox' && OPTIONAL.includes(c))
  );
  let phone = $state(choices.phone);
  let day = $state(initial.send_day);
  let nickname = $state(initial.show_nickname);
  let busy = $state(false);
  let message = $state('');
  let error = $state('');
  const uid = Math.random().toString(36).slice(2, 8);

  function toggle(c: Channel, on: boolean) {
    chosen = on ? [...chosen.filter((x) => x !== c), c] : chosen.filter((x) => x !== c);
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    message = '';
    error = '';
    let number: string | null = null;
    if (needsPhone(chosen)) {
      number = normalisePhone(phone);
      if (!number) {
        error = t('parent_phone_wrong');
        return;
      }
      phone = number;
    }
    busy = true;
    try {
      await client.rpc('save_parent_settings', {
        p_channels: [...chosen, 'inbox'],
        p_send_day: day,
        p_show_nickname: nickname,
        p_phone: number,
        p_notice: PARENT_NOTICE_VERSION
      });
      message = t('parent_saved');
    } catch (err) {
      error =
        err instanceof AccountError && err.status === 400
          ? t('parent_phone_wrong')
          : t('parent_error');
    } finally {
      busy = false;
    }
  }
</script>

<section class="parent-channels" aria-labelledby={`pc-title-${uid}`}>
  <h2 id={`pc-title-${uid}`}>{t('parent_channels_title')}</h2>
  <p>{t('parent_channels_about')}</p>
  {#if !weeklyOn}<p class="muted" data-testid="weekly-off">{t('parent_weekly_off')}</p>{/if}
  <form onsubmit={save}>
    <fieldset>
      <legend>{t('parent_channels_legend')}</legend>
      {#each OPTIONAL as c (c)}
        <label class="check">
          <input
            type="checkbox"
            checked={chosen.includes(c)}
            onchange={(e) => toggle(c, (e.currentTarget as HTMLInputElement).checked)}
          />
          {t(`parent_channel_${c}`)}
        </label>
      {/each}
      <p class="muted">{t('parent_inbox_always')}</p>
    </fieldset>

    {#if needsPhone(chosen)}
      <label for={`pc-phone-${uid}`}>{t('parent_phone')}</label>
      <input
        id={`pc-phone-${uid}`}
        type="tel"
        autocomplete="tel"
        inputmode="tel"
        required
        bind:value={phone}
      />
      <p class="muted">{t('parent_phone_hint')}</p>
    {/if}

    {#if chosen.length > 1}
      <p>{t('parent_order_about')}</p>
      <ol class="order">
        {#each chosen as c, i (c)}
          <li>
            <span>{t(`parent_channel_${c}`)}</span>
            <button
              type="button"
              class="plain"
              disabled={i === 0}
              aria-label={`${t('parent_order_up')}: ${t(`parent_channel_${c}`)}`}
              onclick={() => (chosen = moveChannel(chosen, c, -1))}
            >
              ↑
            </button>
            <button
              type="button"
              class="plain"
              disabled={i === chosen.length - 1}
              aria-label={`${t('parent_order_down')}: ${t(`parent_channel_${c}`)}`}
              onclick={() => (chosen = moveChannel(chosen, c, 1))}
            >
              ↓
            </button>
          </li>
        {/each}
      </ol>
    {/if}

    <label for={`pc-day-${uid}`}>{t('parent_day')}</label>
    <select id={`pc-day-${uid}`} bind:value={day}>
      {#each DAYS as d, i (d)}
        <option value={i + 1}>{t(`parent_day_${d}`)}</option>
      {/each}
    </select>

    <label class="check">
      <input type="checkbox" bind:checked={nickname} />
      {t('parent_show_nickname')}
    </label>

    <p class="muted">{t('parent_notice')}</p>
    <button class="button" type="submit" disabled={busy}>{t('parent_save')}</button>
  </form>
  {#if message}<p role="status">{message}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  form {
    display: grid;
    gap: var(--space-2);
    max-width: 28rem;
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2) var(--space-3);
    margin: 0;
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  input:not([type='checkbox']),
  select {
    font: inherit;
    padding: 0.6rem;
    min-height: 44px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  .order {
    margin: 0;
    padding-left: 1.5rem;
  }
  .order li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .order span {
    flex: 1;
  }
  .order button {
    min-width: 44px;
    min-height: 44px;
  }
  .button {
    border: 0;
    justify-content: center;
    font: inherit;
    font-weight: 600;
    min-height: 44px;
    cursor: pointer;
  }
  .error {
    color: var(--color-error);
  }
</style>
