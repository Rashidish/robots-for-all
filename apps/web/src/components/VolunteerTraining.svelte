<script lang="ts" module>
  // Each training on a page has its own ids (a counter: $props.id() would add to every page's
  // shared Svelte code).
  let count = 0;
  const nextId = () => `training-${(count += 1)}`;
</script>

<script lang="ts">
  // Competitions CPT-4d part 2 (spec CP-28): a role's training on the phone, about ten minutes:
  // what the role does, fairness and child safety, then four questions. Every answer must be right
  // to pass; a volunteer can read again and try again. The database checks the answers.
  import { AccountError, browserClient } from '../account/client';
  import { CHOICES, COMMON, QUESTIONS, READ, type Role } from '../competitions/training';

  interface Props {
    role: Role;
    labels: Record<string, string>;
    onpassed: () => void;
  }
  let { role, labels, onpassed }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();
  const uid = nextId();
  let answers = $state<(number | null)[]>(QUESTIONS.map(() => null));
  let busy = $state(false);
  let message = $state('');

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    message = '';
    try {
      const ok = await client.rpc<boolean>('pass_volunteer_training', {
        p_role: role,
        p_answers: answers
      });
      if (ok) onpassed();
      else message = t('comp_train_try_again');
    } catch (err) {
      message = err instanceof AccountError && err.message ? err.message : t('comp_train_offline');
    } finally {
      busy = false;
    }
  }
</script>

<section class="training" aria-labelledby={`${uid}-title`}>
  <h3 id={`${uid}-title`}>{t('comp_train_title')}: {t(`comp_train_role_${role}`)}</h3>
  <p>{t('comp_train_intro')}</p>
  <h4>{t('comp_train_what')}</h4>
  {#each READ as k (k)}
    <p>{t(`comp_train_${role}_read_${k}`)}</p>
  {/each}
  <h4>{t('comp_train_everyone')}</h4>
  <ul>
    {#each COMMON as k (k)}
      <li>{t(`comp_train_common_${k}`)}</li>
    {/each}
  </ul>
  <form onsubmit={submit}>
    {#each QUESTIONS as q, i (q)}
      <fieldset>
        <legend>{i + 1}. {t(`comp_train_${role}_q_${q}`)}</legend>
        {#each CHOICES as c, j (c)}
          <label>
            <input type="radio" name={`${uid}-${q}`} value={j} bind:group={answers[i]} required />
            {t(`comp_train_${role}_q_${q}_${c}`)}
          </label>
        {/each}
      </fieldset>
    {/each}
    {#if message}<p role="alert" class="error">{message}</p>{/if}
    <button type="submit" disabled={busy || answers.some((a) => a === null)}>
      {t('comp_train_check')}
    </button>
  </form>
</section>

<style>
  .training {
    border: 2px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2) var(--space-4);
  }
  form {
    display: grid;
    gap: var(--space-2);
  }
  label {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  button {
    min-height: 44px;
  }
</style>
