<script lang="ts">
  // A micro:bit picture (5 × 5 LEDs) drawn small, for an AI Lab group: the same picture the
  // micro:bit shows when the AI guesses that group (AI-4).
  import { ICONS, type IconName } from '../../../../../packages/blocks/src/icons';

  interface Props {
    icon: string;
    label: string;
  }
  let { icon, label }: Props = $props();
  const rows = $derived(ICONS[icon as IconName] ?? ICONS.HEART);
</script>

<svg viewBox="0 0 5 5" role="img" aria-label={label} class="led">
  {#each rows as row, y (y)}
    {#each row.split('') as on, x (x)}
      <rect x={x + 0.1} y={y + 0.1} width="0.8" height="0.8" rx="0.15" class:on={on === '1'} />
    {/each}
  {/each}
</svg>

<style>
  .led {
    width: 2rem;
    height: 2rem;
    flex: none;
  }
  rect {
    fill: var(--color-border);
  }
  rect.on {
    fill: var(--color-accent);
  }
</style>
