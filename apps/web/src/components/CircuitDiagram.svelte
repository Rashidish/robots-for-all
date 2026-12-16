<script lang="ts">
  // The circuit diagram view (electronics lab EL-3): the breadboard's circuit with CAPS symbols.
  // One upright line per node, + on the left; each part on its own row, drawn from its first leg
  // to its second (so a battery's long plate is +, an LED's triangle points the way current
  // flows). Tap a part to choose it, as on the breadboard. Values sit under each symbol.
  import type { Part } from '../../../../packages/circuit/src/model';
  import type { Solution } from '../../../../packages/circuit/src/solve';
  import type { Diagram, DiagramRow } from '../lab/diagram';
  import { DIAGRAM, pinLabels } from '../lab/diagram';

  interface Props {
    diagram: Diagram;
    result: Solution;
    selected: string | null;
    label: string;
    onchoose: (id: string) => void;
    /** Joining (EL-c4): the line tapped first, and what happens when a line is tapped. */
    joinFrom?: number | null;
    onjoin?: ((node: number) => void) | null;
  }
  let {
    diagram,
    result,
    selected,
    label,
    onchoose,
    joinFrom = null,
    onjoin = null
  }: Props = $props();

  const LED_FILL: Record<string, string> = {
    red: '#e53935', // real colour: the LED's
    yellow: '#fdd835', // real colour: the LED's
    green: '#43a047', // real colour: the LED's
    blue: '#1e88e5', // real colour: the LED's
    white: '#f5f5f5' // real colour: the LED's
  };

  /** Where the symbol sits: between the two lines, or beside the line when both legs share it. */
  const span = (r: DiagramRow) =>
    r.x1 === r.x2
      ? { a: r.x1, b: r.x1 + DIAGRAM.column * 0.8, loop: true }
      : { a: r.x1, b: r.x2, loop: false };

  const ohms = (n: number) => (n >= 1000 ? `${String(n / 1000)} kΩ` : `${String(n)} Ω`);
  const value = (p: Part): string =>
    p.kind === 'battery'
      ? `${String(p.props?.volts ?? 3)} V`
      : p.kind === 'resistor'
        ? ohms(p.props?.ohms ?? 220)
        : p.kind === 'potentiometer'
          ? ohms(p.props?.ohms ?? 10_000)
          : '';

  const burnt = (id: string) =>
    result.problems.some((q) => q.part === id && q.key === 'circuit_led_burnt');
  const hot = (id: string) =>
    result.problems.some((q) => q.part === id && q.key === 'circuit_battery_short');
  const cells = (p: Part) => Math.max(1, Math.round((p.props?.volts ?? 3) / 1.5));
</script>

<svg
  class="diagram"
  viewBox={`0 0 ${String(diagram.width)} ${String(diagram.height)}`}
  role="img"
  aria-label={label}
>
  <rect x="0" y="0" width={diagram.width} height={diagram.height} class="paper" />
  {#each diagram.lines as line (line.x)}
    {#if onjoin}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <g class="node" class:from={joinFrom === line.node} onclick={() => onjoin?.(line.node)}>
        <line x1={line.x} x2={line.x} y1={line.top} y2={line.bottom} class="node-hit" />
      </g>
    {/if}
    <line
      x1={line.x}
      x2={line.x}
      y1={line.top}
      y2={line.bottom}
      class="conductor"
      class:joining={joinFrom === line.node}
    />
    {#if line.joins.length > 2}
      {#each line.joins.slice(1, -1) as y (y)}
        <circle cx={line.x} cy={y} r="3" class="dot" />
      {/each}
    {/if}
  {/each}

  {#each diagram.rows as r (r.part.id)}
    {@const s = span(r)}
    {@const cx = (s.a + s.b) / 2}
    {@const flip = s.b < s.a}
    {@const state = result.parts[r.part.id]}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <g class="symbol" class:chosen={selected === r.part.id} onclick={() => onchoose(r.part.id)}>
      {#if r.pins}
        <!-- A block (micro:bit, motor driver): a box over its pins' lines, each pin named. -->
        {@const left = Math.min(r.x1, r.x2) - 22}
        {@const right = Math.max(r.x1, r.x2, left + 60) + 22}
        <rect x={left} y={r.y - 14} width={right - left} height="28" rx="4" class="body" />
        {#each pinLabels(r) as q (q.x)}
          <text x={q.x} y={r.y + 4} class="pin-name">{q.names}</text>
        {/each}
      {:else}
        <line x1={s.a} x2={s.b} y1={r.y} y2={r.y} class="conductor" />
        {#if s.loop}
          <path
            d={`M${String(s.b)} ${String(r.y)} v14 H${String(s.a)} V${String(r.y)}`}
            class="conductor open"
          />
        {/if}
        <rect x={cx - 26} y={r.y - 16} width="52" height="32" class="hit" />
        <g transform={flip ? `rotate(180 ${String(cx)} ${String(r.y)})` : undefined}>
          {#if r.part.kind === 'battery'}
            {@const n = cells(r.part)}
            <rect x={cx - 4 - n * 8} y={r.y - 14} width={n * 16 + 8} height="28" class="mask" />
            {#each Array.from({ length: n }, (_, k) => k) as k (k)}
              {@const bx = cx - n * 8 + k * 16 + 4}
              <line
                x1={bx}
                x2={bx}
                y1={r.y - 13}
                y2={r.y + 13}
                class="plate"
                class:hot={hot(r.part.id)}
              />
              <line
                x1={bx + 7}
                x2={bx + 7}
                y1={r.y - 6}
                y2={r.y + 6}
                class="plate thick"
                class:hot={hot(r.part.id)}
              />
            {/each}
          {:else if r.part.kind === 'resistor' || r.part.kind === 'potentiometer'}
            <rect x={cx - 16} y={r.y - 6} width="32" height="12" class="body" />
          {:else if r.part.kind === 'ldr'}
            <circle {cx} cy={r.y} r="17" class="mask outline" />
            <rect x={cx - 11} y={r.y - 5} width="22" height="10" class="body" />
            <path
              d={`M${String(cx - 16)} ${String(r.y - 22)} l9 9 m0 0 l-4 0 m4 0 l0 -4 M${String(cx - 6)} ${String(r.y - 25)} l9 9 m0 0 l-4 0 m4 0 l0 -4`}
              class="arrow"
            />
          {:else if r.part.kind === 'led'}
            <rect x={cx - 12} y={r.y - 12} width="24" height="24" class="mask" />
            <path
              d={`M${String(cx - 9)} ${String(r.y - 9)} L${String(cx + 7)} ${String(r.y)} L${String(cx - 9)} ${String(r.y + 9)} Z`}
              class="triangle"
              fill={burnt(r.part.id)
                ? 'var(--color-control)'
                : (state?.level ?? 0) > 0.05
                  ? LED_FILL[r.part.props?.colour ?? 'red']
                  : 'var(--color-bg)'}
            />
            <line x1={cx + 7} x2={cx + 7} y1={r.y - 9} y2={r.y + 9} class="plate" />
            <path
              d={`M${String(cx)} ${String(r.y - 12)} l7 -9 m0 0 l-4 1 m4 -1 l-1 4 M${String(cx + 7)} ${String(r.y - 10)} l7 -9 m0 0 l-4 1 m4 -1 l-1 4`}
              class="arrow"
            />
          {:else if r.part.kind === 'switch'}
            <rect x={cx - 14} y={r.y - 12} width="28" height="18" class="mask" />
            <circle cx={cx - 12} cy={r.y} r="2.5" class="dot" />
            <circle cx={cx + 12} cy={r.y} r="2.5" class="dot" />
            <line
              x1={cx - 12}
              y1={r.y}
              x2={cx + 12}
              y2={r.part.props?.on ? r.y : r.y - 11}
              class="plate"
            />
          {:else if r.part.kind === 'button'}
            {@const down = r.part.props?.on ? 0 : -6}
            <rect x={cx - 14} y={r.y - 18} width="28" height="22" class="mask" />
            <circle cx={cx - 12} cy={r.y} r="2.5" class="dot" />
            <circle cx={cx + 12} cy={r.y} r="2.5" class="dot" />
            <line x1={cx - 13} x2={cx + 13} y1={r.y - 2 + down} y2={r.y - 2 + down} class="plate" />
            <line x1={cx} x2={cx} y1={r.y - 2 + down} y2={r.y - 14 + down} class="plate" />
          {:else if r.part.kind === 'buzzer'}
            <rect x={cx - 12} y={r.y - 14} width="24" height="20" class="mask" />
            <path
              d={`M${String(cx - 10)} ${String(r.y)} A10 10 0 0 1 ${String(cx + 10)} ${String(r.y)} Z`}
              class="body"
            />
            {#if (state?.level ?? 0) > 0}
              <path d={`M${String(cx - 8)} ${String(r.y - 16)} q8 -6 16 0`} class="arrow" />
            {/if}
          {:else if r.part.kind === 'motor'}
            <circle {cx} cy={r.y} r="13" class="mask outline" />
            <text
              x={cx}
              y={r.y + 5}
              class="letter"
              transform={flip ? `rotate(180 ${String(cx)} ${String(r.y)})` : undefined}
            >
              M
            </text>
          {/if}
        </g>
        {#if r.part.kind === 'potentiometer' && r.wiperX !== undefined}
          {@const wy = r.y + DIAGRAM.row * 0.75}
          <path
            d={`M${String(r.wiperX)} ${String(wy)} H${String(cx)} V${String(r.y + 8)}`}
            class="conductor"
          />
          <path
            d={`M${String(cx - 4)} ${String(r.y + 14)} L${String(cx)} ${String(r.y + 7)} L${String(cx + 4)} ${String(r.y + 14)}`}
            class="arrow"
          />
        {/if}
        {#if value(r.part)}
          <text x={cx} y={r.part.kind === 'potentiometer' ? r.y - 12 : r.y + 30} class="value">
            {value(r.part)}
          </text>
        {/if}
      {/if}
    </g>
  {/each}
</svg>

<style>
  .diagram {
    display: block;
    width: 100%;
    max-width: 640px;
    height: auto;
  }

  .paper {
    fill: var(--color-bg);
  }

  .conductor,
  .plate,
  .arrow,
  .outline,
  .body,
  .triangle {
    stroke: var(--color-text);
    stroke-width: 2;
  }

  .conductor,
  .arrow {
    fill: none;
  }

  .conductor.open {
    stroke-dasharray: 4 3;
  }

  .plate.thick {
    stroke-width: 5;
  }

  .plate.hot {
    stroke: var(--color-error);
  }

  .arrow {
    stroke-width: 1.5;
  }

  .body {
    fill: var(--color-bg);
  }

  .mask {
    fill: var(--color-bg);
  }

  .outline {
    fill: var(--color-bg);
  }

  .dot {
    fill: var(--color-text);
  }

  .hit {
    fill: transparent;
  }

  .symbol,
  .node {
    cursor: pointer;
  }

  .node-hit {
    stroke: transparent;
    stroke-width: 22;
  }

  .node.from .node-hit {
    stroke: var(--color-gold-tint);
  }

  .conductor.joining {
    stroke: var(--color-focus);
    stroke-width: 4;
  }

  .chosen .conductor,
  .chosen .body,
  .chosen .plate,
  .chosen .outline,
  .chosen .triangle {
    stroke: var(--color-focus);
  }

  .value,
  .letter {
    fill: var(--color-text);
    font-size: 12px;
    text-anchor: middle;
  }

  .pin-name {
    fill: var(--color-text);
    font-size: 10px;
    text-anchor: middle;
  }

  .letter {
    font-size: 15px;
    font-weight: 700;
  }
</style>
