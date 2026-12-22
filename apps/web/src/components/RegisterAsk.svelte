<script lang="ts">
  // Register free (access and profile AP-3, AP-4, AP-a2c1): what a registration-only area shows
  // a visitor nobody has signed in for, in the same words as Register free to keep going
  // (TryGate): a learner asks a parent, teacher or club, or signs in; an adult registers free.
  // The words come in the area's own labels (try_gate_…), so no page carries them twice.
  interface Props {
    labels: Record<string, string>;
    /** Where a learner signs in for this area (with the language prefix). */
    signInHref: string;
    /** Where an adult registers or signs in (with the language prefix). */
    registerHref: string;
  }
  const { labels, signInHref, registerHref }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
</script>

<section class="register-ask" aria-labelledby="register-ask-title" data-testid="register-ask">
  <h2 id="register-ask-title">{t('try_gate_title')}</h2>
  <div class="ways">
    <div>
      <h3>{t('try_gate_learner_title')}</h3>
      <p>{t('try_gate_learner_text')}</p>
      <a class="button secondary" href={signInHref}>{t('try_gate_signin')}</a>
    </div>
    <div>
      <h3>{t('try_gate_adult_title')}</h3>
      <p>{t('try_gate_adult_text')}</p>
      <a class="button" href={registerHref}>{t('try_gate_register')}</a>
    </div>
  </div>
</section>

<style>
  .register-ask {
    margin-block: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border-inline-start: 4px solid var(--color-accent);
    background: var(--color-surface);
  }
  h2 {
    margin-top: 0;
  }
  .ways {
    display: grid;
    gap: var(--space-3);
  }
  h3 {
    margin-block: 0 var(--space-1);
  }
  p {
    margin-block: 0 var(--space-2);
  }
</style>
