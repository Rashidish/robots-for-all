<script lang="ts">
  // The neutral age screen (access and profile AP-6a, AP-b1): shown once after sign-in while the
  // adult_age_screen legal switch is on and this adult hasn't answered. The full birth date, with
  // no default and no hint about the answer; the database keeps only the year and month. A date
  // under 18 pauses the account, and this phone waits 24 hours before anyone answers here again.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import { birthDate, monthNames, startWait, waiting } from '../account/age-screen';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    /** The adult answered 18 or older: show the account. */
    onadult: () => void;
    /** The date was under 18: the account is paused. */
    onunder: () => void;
  }
  let { client, labels, onadult, onunder }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let day = $state('');
  let month = $state('');
  let year = $state('');
  let months = $state<string[]>(monthNames('en'));
  let wait = $state(false);
  let busy = $state(false);
  let error = $state('');

  onMount(() => {
    months = monthNames(document.documentElement.lang || 'en');
    wait = waiting();
  });

  const save = (e: SubmitEvent) => {
    e.preventDefault();
    error = '';
    const date = birthDate(day, month, year);
    if (!date) {
      error = t('account_age_wrong');
      return;
    }
    if (!navigator.onLine) {
      error = t('account_offline');
      return;
    }
    busy = true;
    void (async () => {
      try {
        const result = await client.rpc<string>('answer_adult_age', { p_birth: date });
        if (result === 'under_18') {
          startWait();
          onunder();
        } else {
          onadult();
        }
      } catch {
        error = t('account_age_wrong');
      } finally {
        busy = false;
      }
    })();
  };
</script>

<section class="age-screen" data-testid="age-screen" aria-labelledby="age-title">
  <h2 id="age-title">{t('account_age_title')}</h2>
  {#if wait}
    <p role="status">{t('account_age_wait')}</p>
  {:else}
    <p>{t('account_age_why')}</p>
    <form onsubmit={save}>
      <fieldset>
        <legend>{t('account_age_legend')}</legend>
        <div class="fields">
          <label>
            <span>{t('account_age_day')}</span>
            <input
              inputmode="numeric"
              pattern={'[0-9]{1,2}'}
              maxlength="2"
              autocomplete="bday-day"
              required
              bind:value={day}
            />
          </label>
          <label>
            <span>{t('account_age_month')}</span>
            <select autocomplete="bday-month" required bind:value={month}>
              <option value="">{t('account_age_choose')}</option>
              {#each months as name, i (i)}
                <option value={String(i + 1)}>{name}</option>
              {/each}
            </select>
          </label>
          <label>
            <span>{t('account_age_year')}</span>
            <input
              inputmode="numeric"
              pattern={'[0-9]{4}'}
              maxlength="4"
              autocomplete="bday-year"
              required
              bind:value={year}
            />
          </label>
        </div>
      </fieldset>
      <button class="button" type="submit" disabled={busy}>{t('account_age_save')}</button>
    </form>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  {/if}
</section>

<style>
  .age-screen {
    margin-block: var(--space-4);
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 0 0 var(--space-3);
  }
  legend {
    font-weight: 600;
    margin-block-end: var(--space-2);
  }
  .fields {
    display: grid;
    grid-template-columns: 4.5rem minmax(0, 1fr) 5.5rem;
    gap: var(--space-2);
  }
  label {
    display: grid;
    gap: var(--space-1);
  }
  input,
  select {
    font: inherit;
    min-height: 44px;
    padding: 0.5rem;
    min-width: 0;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
    background: var(--color-bg);
  }
  .button {
    min-height: 44px;
    border: 0;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .error {
    color: var(--color-error);
  }
</style>
