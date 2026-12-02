<script lang="ts">
  // An age band, never a birth date (impact reporting §5.1): required for a family child, optional
  // for an adult.
  import { ADULT_AGE_BANDS, CHILD_AGE_BANDS, ageBandKey } from '../account/who';

  interface Props {
    t: (key: string) => string;
    value: string;
    adult?: boolean;
    id?: string;
    /** Required for a family child (the default for children); optional where the grade gives it. */
    required?: boolean;
  }
  let {
    t,
    value = $bindable(),
    adult = false,
    id = 'age-band',
    required = !adult
  }: Props = $props();
  const bands = $derived(adult ? ADULT_AGE_BANDS : CHILD_AGE_BANDS);
</script>

<label for={id}>{t(adult ? 'who_age_adult' : 'who_age_child')}</label>
<select {id} bind:value {required}>
  <option value="">{t(required ? 'who_age_choose' : 'who_age_skip')}</option>
  {#each bands as b (b)}<option value={b}>{t(ageBandKey(b))}</option>{/each}
</select>
