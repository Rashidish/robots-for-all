<script lang="ts">
  // Registration-only areas (access and profile AP-3, AP-a2c1): signed out, an area that needs
  // registering asks in the same words as Register free to keep going (TryGate, AP-4): the area's
  // own reason, then the two ways in, a learner signs in (through a parent, school or club) and an
  // adult registers free. Nothing is kept or sent. The words come from access/register-ways.ts.
  import { REGISTER_KEYS } from '../access/register-ways';

  interface Props {
    /** Why this area needs registering, in the area's own words. */
    reason: string;
    /** The page's words, including every key in REGISTER_KEYS. */
    labels: Record<string, string>;
    /** Where a learner signs in. */
    learnerHref: string;
    /** Where an adult registers or signs in. */
    adultHref: string;
  }
  let { reason, labels, learnerHref, adultHref }: Props = $props();
  const t = (key: (typeof REGISTER_KEYS)[number]) => labels[key] ?? key;
</script>

<div class="register-ways" data-testid="register-ways">
  <p class="title"><strong>{t('register_only_title')}</strong></p>
  <p>{reason}</p>
  <div class="ways">
    <div class="way">
      <p class="way-title"><strong>{t('try_gate_learner_title')}</strong></p>
      <p>{t('try_gate_learner_text')}</p>
      <a class="button secondary" href={learnerHref}>{t('try_gate_signin')}</a>
    </div>
    <div class="way">
      <p class="way-title"><strong>{t('try_gate_adult_title')}</strong></p>
      <p>{t('try_gate_adult_text')}</p>
      <a class="button" href={adultHref}>{t('try_gate_register')}</a>
    </div>
  </div>
</div>

<style>
  .register-ways {
    margin-block: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border-inline-start: 4px solid var(--color-accent);
    background: var(--color-surface);
  }
  .register-ways p {
    margin-block: 0 var(--space-2);
  }
  .ways {
    display: grid;
    gap: var(--space-3);
  }
</style>
