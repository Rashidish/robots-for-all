<script lang="ts">
  // The gender question (impact reporting §5.2): the same words on every form, female or male only,
  // required, with the reason we ask.
  import { GENDERS, type Gender } from '../account/who';

  interface Props {
    t: (key: string) => string;
    value: Gender | null;
    /** The radio group's name; unique on the page when there are several (a list of learners). */
    name?: string;
    /** A shorter legend for a row in a list, e.g. the learner's nickname. */
    legend?: string;
    why?: boolean;
  }
  let { t, value = $bindable(), name = 'gender', legend, why = true }: Props = $props();
</script>

<fieldset class="who-gender">
  <legend>{legend ?? t('who_gender')}</legend>
  <div class="choices">
    {#each GENDERS as g (g)}
      <label class="check">
        <input type="radio" {name} value={g} required bind:group={value} />
        {t(`who_${g}`)}
      </label>
    {/each}
  </div>
  {#if why}<p class="muted">{t('who_gender_why')}</p>{/if}
</fieldset>

<style>
  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4, 1rem);
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2, 0.5rem);
    min-height: var(--tap, 44px);
  }
</style>
