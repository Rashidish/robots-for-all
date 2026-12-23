<script lang="ts">
  // Register free (access and profile AP-3, AP-4; AP-a2c): what a signed-out visitor sees in an
  // area that needs registration, in the same words as Register free to keep going (TryGate), with
  // the learner's and the adult's ways in. The page adds the words (access/register-labels.ts).
  import type { RegisterWays } from '../access/register-ask';

  interface Props {
    t: (key: string) => string;
    /** The area's own line, said first (e.g. "Sign in to ask your own question"). */
    lead?: string;
    ways?: RegisterWays;
    /** Where a learner signs in (default the learner's page). */
    learnerHref?: string;
    adultHref?: string;
  }
  let { t, lead, ways = 'both', learnerHref = '/me/', adultHref = '/account/' }: Props = $props();
</script>

<section class="register-ask" data-testid="register-ask">
  <h2>{t('register_ask_title')}</h2>
  {#if lead}<p>{lead}</p>{/if}
  <p>{t('register_ask_text')}</p>
  <div class="ways">
    {#if ways !== 'adult'}
      <div class="way">
        <h3>{t('try_gate_learner_title')}</h3>
        <p>{t('try_gate_learner_text')}</p>
        <a class="button secondary" href={learnerHref} data-testid="register-ask-learner">
          {t('try_gate_signin')}
        </a>
      </div>
    {/if}
    {#if ways !== 'learner'}
      <div class="way">
        <h3>{t('try_gate_adult_title')}</h3>
        <p>{t('try_gate_adult_text')}</p>
        <a class="button" href={adultHref} data-testid="register-ask-adult">
          {t('try_gate_register')}
        </a>
      </div>
    {/if}
  </div>
</section>

<style>
  .register-ask {
    margin-block: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border-inline-start: 4px solid var(--color-accent);
    background: var(--color-surface);
  }
  .register-ask h2 {
    margin-top: 0;
    font-size: 1.25rem;
  }
  .ways {
    display: grid;
    gap: var(--space-3);
  }
  .way h3 {
    margin-block: 0 var(--space-1);
    font-size: 1.05rem;
  }
  .way p {
    margin-block: 0 var(--space-2);
  }
</style>
