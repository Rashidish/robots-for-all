<script lang="ts">
  // Who the platform reaches (impact reporting §5.2): after sign-in, an adult answers once for
  // themselves (gender required; age band and province optional) and for each of their learners
  // who has no answer yet (one tap each; a family child also gets an age band). Then it folds into
  // "About you", where the adult can change their own answers. Never shown with a name elsewhere.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import { type Gender, ageBandKey, isGender, PROVINCES } from '../account/who';
  import AgeBandField from './AgeBandField.svelte';
  import GenderField from './GenderField.svelte';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
  }
  let { client, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Learner {
    learner_id: string;
    nickname: string;
    family: boolean;
    gender: Gender | null;
    age_band: string;
  }
  let ready = $state(false);
  let answered = $state(true);
  let gender = $state<Gender | null>(null);
  let ageBand = $state('');
  // AP-b3: an adult who answered the age screen has a band worked out from it, not chosen here.
  let ageKept = $state(false);
  let province = $state('');
  let learners = $state<Learner[]>([]);
  let busy = $state(false);
  let message = $state('');
  let error = $state('');

  async function load() {
    const [me] =
      await client.rpc<
        { gender: string | null; age_band: string | null; province: string | null }[]
      >('my_who');
    gender = isGender(me?.gender) ? me.gender : null;
    ageBand = me?.age_band ?? '';
    province = me?.province ?? '';
    try {
      const state = await client.rpc<{ answered?: boolean } | null>('adult_age_state');
      ageKept = state?.answered === true && ageBand !== '';
    } catch {
      ageKept = false;
    }
    const rows =
      await client.rpc<{ learner_id: string; nickname: string; family: boolean }[]>(
        'learners_to_answer'
      );
    learners = rows.map((r) => ({ ...r, gender: null, age_band: '' }));
    answered = gender !== null && learners.length === 0;
  }

  onMount(async () => {
    try {
      await load();
      ready = true;
    } catch {
      // Older database or offline: show nothing (saving blind could overwrite answers); the rest
      // of the account page still works.
    }
  });

  const save = async (e: SubmitEvent) => {
    e.preventDefault();
    error = '';
    if (!gender || learners.some((l) => !l.gender)) {
      error = t('who_gender_missing');
      return;
    }
    if (learners.some((l) => l.family && !l.age_band)) {
      error = t('who_age_missing');
      return;
    }
    busy = true;
    try {
      await client.rpc('set_my_who', {
        p_gender: gender,
        p_age_band: ageBand || null,
        p_province: province || null
      });
      for (const l of learners) {
        await client.rpc('set_learner_who', {
          p_learner: l.learner_id,
          p_gender: l.gender,
          p_age_band: l.age_band || null
        });
      }
      learners = [];
      answered = true;
      message = t('who_saved');
    } catch (err) {
      error = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  };
</script>

{#if ready}
  {#snippet form()}
    <form onsubmit={save}>
      <fieldset>
        <legend>{t('who_you')}</legend>
        <GenderField {t} bind:value={gender} name="who-me" />
        {#if ageKept}
          <p class="age-kept">
            {t('who_age_adult_kept')}: <strong>{t(ageBandKey(ageBand))}</strong>. {t(
              'who_age_kept'
            )}
          </p>
        {:else}
          <AgeBandField {t} bind:value={ageBand} adult id="who-me-age" />
        {/if}
        <label for="who-me-province">{t('who_province')}</label>
        <select id="who-me-province" bind:value={province}>
          <option value="">{t('who_age_skip')}</option>
          {#each PROVINCES as p (p)}<option value={p}>{p}</option>{/each}
        </select>
      </fieldset>
      {#if learners.length > 0}
        <h3>{t('who_learners_title')}</h3>
        {#each learners as l (l.learner_id)}
          <div class="learner">
            <GenderField
              {t}
              bind:value={l.gender}
              name={`who-${l.learner_id}`}
              legend={l.nickname}
              why={false}
            />
            {#if l.family}
              <AgeBandField {t} bind:value={l.age_band} id={`who-age-${l.learner_id}`} />
            {/if}
          </div>
        {/each}
      {/if}
      <button class="button" type="submit" disabled={busy}>{t('who_save')}</button>
    </form>
  {/snippet}

  {#if !answered}
    <section class="who" aria-labelledby="who-title">
      <h2 id="who-title">{t('who_prompt_title')}</h2>
      <p>{t('who_prompt_intro')}</p>
      {@render form()}
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    </section>
  {:else}
    <details class="who-about">
      <summary>{t('who_about_you')}</summary>
      {@render form()}
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    </details>
    {#if message}<p class="message" role="status">{message}</p>{/if}
  {/if}
{/if}

<style>
  .who {
    padding: var(--space-3) var(--space-4);
    border-inline-start: 6px solid var(--color-accent);
    background: var(--color-surface);
    border-radius: var(--radius);
  }
  .learner {
    margin-bottom: var(--space-2);
  }
  .who-about {
    margin: var(--space-3) 0;
  }
</style>
