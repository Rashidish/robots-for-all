<script lang="ts">
  // Coach with us (live sessions spec §8, FR-1; LS-7c1): an adult applies to host live help
  // sessions by agreeing to the code of conduct, then sees which safeguarding checks the team has
  // recorded. Only dates are kept, never documents (migration 0241). Coach verifiers record the
  // checks and verify in the back office (LS-7b); a verified coach schedules from the studio.
  import { onMount } from 'svelte';
  import { whoEnters } from '../competitions/entrant';
  import {
    CHECK_KINDS,
    coachApply,
    coachStage,
    coachStatus,
    type CoachCheck
  } from '../live/safety';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const known = new Set<string>(CHECK_KINDS);
  /** The code of conduct's points, in order (draft words for the owner and the lawyer). */
  const CONDUCT = ['camera', 'contact', 'respect', 'safe', 'report', 'stop'];

  type Phase = 'loading' | 'signin' | 'child' | 'ready' | 'problem';
  let phase = $state<Phase>('loading');
  let token: string | null = null;
  let rows = $state<CoachCheck[]>([]);
  const stage = $derived(coachStage(rows));
  let agree = $state(false);
  let busy = $state(false);
  let note = $state('');

  async function load() {
    if (!token) return;
    const got = await coachStatus(fetch, token);
    if (got.ok) {
      rows = got.value;
      phase = 'ready';
    } else {
      note = t(got.error === 'offline' ? 'live_offline' : 'live_problem');
      phase = 'problem';
    }
  }

  onMount(async () => {
    const who = await whoEnters();
    if (!who) {
      phase = 'signin';
      return;
    }
    if (who.owner !== 'adult') {
      phase = 'child';
      return;
    }
    token = who.token;
    await load();
  });

  async function apply(e: SubmitEvent) {
    e.preventDefault();
    if (!token || !agree || busy) return;
    busy = true;
    const got = await coachApply(fetch, token);
    busy = false;
    if (got.ok) {
      note = t('live_coach_applied');
      await load();
    } else {
      note = t(got.error === 'offline' ? 'live_offline' : 'live_coach_apply_failed');
    }
  }
</script>

<section class="coach" aria-live="polite">
  {#if phase === 'loading'}
    <p>{t('live_coach_loading')}</p>
  {:else if phase === 'signin'}
    <p>{t('live_coach_signin')}</p>
    <p><a href="/me/">{t('live_coach_signin_link')}</a></p>
  {:else if phase === 'child'}
    <p>{t('live_coach_adults')}</p>
  {:else if phase === 'problem'}
    <p class="note">{note}</p>
  {:else if stage === 'new'}
    <h2>{t('live_coach_conduct_title')}</h2>
    <ul class="conduct">
      {#each CONDUCT as c (c)}
        <li>{t(`live_coach_conduct_${c}`)}</li>
      {/each}
    </ul>
    <p class="hint">{t('live_coach_checks_intro')}</p>
    <form onsubmit={(e) => void apply(e)}>
      <label class="choice">
        <input type="checkbox" bind:checked={agree} />
        {t('live_coach_agree')}
      </label>
      <p>
        <button type="submit" disabled={!agree || busy}>{t('live_coach_apply')}</button>
      </p>
    </form>
  {:else}
    <p class="state">
      {t(`live_coach_stage_${stage}`)}
    </p>
    {#if stage !== 'stopped'}
      <h2>{t('live_coach_checks')}</h2>
      <ul class="checks">
        {#each rows as row (row.kind)}
          <li>
            <span>{known.has(row.kind) ? t(`live_coach_check_${row.kind}`) : row.about}</span>
            <span class="tag" class:done={row.done}>
              {row.done ? t('live_coach_check_done') : t('live_coach_check_waiting')}
            </span>
          </li>
        {/each}
      </ul>
      {#if stage === 'verified'}
        <p><a href="/live/studio/">{t('live_coach_studio')}</a></p>
      {/if}
    {/if}
  {/if}
  {#if note && phase === 'ready'}<p class="note" role="status">{note}</p>{/if}
</section>

<style>
  .coach {
    margin: var(--space-3) 0;
  }

  .checks {
    margin: 0 0 var(--space-3);
    padding: 0;
    list-style: none;
  }

  .checks li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-2);
    justify-content: space-between;
    padding: var(--space-1) 0;
    border-bottom: 1px solid var(--color-border);
  }

  .tag {
    font-weight: 600;
  }

  .tag.done {
    color: var(--color-on-soft);
    background: var(--color-soft);
    padding: 0 var(--space-1);
  }

  .choice {
    display: block;
    min-height: 2.75rem;
  }
</style>
