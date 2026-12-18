<script lang="ts">
  // A micro:bit picture (5 × 5 LEDs) drawn small, for an AI Lab group: the same picture the
  // micro:bit shows when the AI guesses that group (AI-4). A grid of squares, not an <svg>:
  // icons come from the icon map (brand CI-1), and this is a picture of LEDs, not an icon.
  import { ICONS, type IconName } from '../../../../../packages/blocks/src/icons';

  interface Props {
    icon: string;
    label: string;
  }
  let { icon, label }: Props = $props();
  const leds = $derived((ICONS[icon as IconName] ?? ICONS.HEART).join('').split(''));
</script>

<span class="led" role="img" aria-label={label}>
  {#each leds as on, i (i)}
    <span class:on={on === '1'}></span>
  {/each}
</span>

<style>
  .led {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 0.1rem;
    width: 2rem;
    height: 2rem;
    flex: none;
  }
  .led span {
    border-radius: 0.1rem;
    background: var(--color-border);
  }
  .led span.on {
    background: var(--color-accent);
  }
</style>
