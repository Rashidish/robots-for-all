<script lang="ts">
  // The breakout view (electronics lab EL-13): the micro:bit (or the battery pack when there is no
  // micro:bit) drawn as a large board with its pins labelled down one edge; each other part beside
  // it, with a wire from every leg to the pin it is joined to, coloured by job and tagged with the
  // pin's name. Legs that meet another part say which. The same circuit as the breadboard and the
  // diagram (EL-15). Tap a part to choose it. A list below says the same for screen readers.
  // Tap a leg, then pick where it goes (EL-21): the board's pins and the other parts' legs, with
  // unsafe or meaningless choices greyed and the reason shown; the wire draws itself.
  import {
    BREAKOUT,
    type Breakout,
    type Job,
    type LegChoice,
    legChoices,
    pinY
  } from '../lab/breakout';
  import { pinBusy, pinFact, type Sharer } from '../lab/pin-facts';
  import type { Circuit } from '../../../../packages/circuit/src/model';
  import type { PartKind } from '../../../../packages/circuit/src/parts';

  interface Leg {
    part: string;
    pin: string;
  }
  interface Props {
    breakout: Breakout;
    circuit: Circuit;
    selected: string | null;
    label: string;
    labels: Record<string, string>;
    partName: (kind: PartKind) => string;
    onchoose: (id: string) => void;
    /** Join the leg to a point; false when it couldn't be joined. */
    onjoin: (part: string, pin: string, point: string) => boolean;
    /** Put a resistor in between: the resistor's free leg to pick next, or null. */
    onresistor: (part: string, pin: string) => Leg | null;
    /** What the chosen program keeps busy: pins shared with it are greyed (MB-5). */
    busy?: Set<Sharer>;
  }
  let {
    breakout,
    circuit,
    selected,
    label,
    labels,
    partName,
    onchoose,
    onjoin,
    onresistor,
    busy = new Set<Sharer>()
  }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const B = BREAKOUT;

  let picking = $state<Leg | null>(null);
  /** The micro:bit pin whose facts are shown (EL-25). */
  let fact = $state<string | null>(null);
  const factText = $derived(fact ? pinFact(fact, t) : null);
  const isBusy = (name: string) => breakout.hub?.kind === 'microbit' && pinBusy(name, busy);
  const showFact = (name: string) => (fact = fact === name ? null : name);
  const choices = $derived(picking ? legChoices(circuit, picking.part, picking.pin) : []);
  const kindOf = (id: string) => circuit.parts.find((p) => p.id === id)?.kind ?? null;
  // Legs are named for learning: an LED's long leg is +, its short leg − (EL-21).
  const legName = (id: string, pin: string) => {
    if (kindOf(id) === 'led') return pin === 'anode' ? t('lab_leg_anode') : t('lab_leg_cathode');
    return pin;
  };
  const choiceText = (c: LegChoice) => {
    if (c.kind === 'pin') return pinLabel(c.name);
    const kind = kindOf(c.name);
    return `${kind ? partName(kind) : ''} ${c.name}: ${legName(c.name, c.pin ?? '')}`;
  };
  function pick(id: string, pin: string) {
    picking = picking?.part === id && picking.pin === pin ? null : { part: id, pin };
  }
  function choose(c: LegChoice) {
    if (!picking || c.joined || c.reason) return;
    if (onjoin(picking.part, picking.pin, c.point)) picking = null;
  }
  function resistor() {
    if (picking) picking = onresistor(picking.part, picking.pin);
  }

  // Red for 3 V or battery +, black for GND or battery −, one colour per signal pin (EL-13).
  const COLOUR: Record<Job, string> = {
    power: '#d32f2f', // real colour: the red wire for +
    ground: '#0b2e33', // real colour: the black wire for ground
    p0: '#1565c0', // real colour: the wire for P0
    p1: '#2e7d32', // real colour: the wire for P1
    p2: '#6a1b9a', // real colour: the wire for P2
    other: '#5f6b6d' // real colour: the wire for other pins
  };
  const pinLabel = (name: string) =>
    name === '+' ? t('lab_breakout_plus') : name === '-' ? t('lab_breakout_minus') : name;
  const wirePath = (y1: number, y2: number) => {
    const x1 = B.boardX + B.boardW;
    const x2 = B.partX;
    const mid = (x1 + x2) / 2;
    return `M${String(x1)} ${String(y1)} C${String(mid)} ${String(y1)} ${String(mid)} ${String(y2)} ${String(x2)} ${String(y2)}`;
  };
  // EL-13a: a join between two parts' legs, out into its lane and back (never through a part).
  const joinPath = (j: Breakout['joins'][number]) =>
    `M${String(B.partX)} ${String(j.from.y)} H${String(j.x)} V${String(j.to.y)} H${String(B.partX)}`;
  const tagText = (leg: Breakout['parts'][number]['legs'][number]) =>
    leg.tag.kind === 'pin'
      ? pinLabel(leg.tag.name)
      : leg.tag.kind === 'part'
        ? `${leg.tag.part} ${leg.tag.pin}`
        : t('lab_breakout_none');
</script>

<svg
  class="breakout"
  viewBox={`0 0 ${String(B.width)} ${String(breakout.height)}`}
  width="100%"
  role="img"
  aria-label={label}
>
  {#if breakout.hub}
    <rect
      x={B.boardX}
      y={B.top}
      width={B.boardW}
      height={Math.max(60, breakout.pins.length * B.pinGap + 16)}
      rx="10"
      class={breakout.hub.kind === 'microbit' ? 'controller' : 'pack'}
    />
    <text x={B.boardX + 12} y={B.top + 16} class="hub-name">
      {partName(breakout.hub.kind)}
    </text>
    {#each breakout.pins as p (p.name)}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <rect
        x={B.boardX + B.boardW - 30}
        y={p.y - 11}
        width="30"
        height="22"
        rx="4"
        class={p.usable ? 'pad' : 'pad unused'}
        class:fact={fact === p.name}
        class:busy={isBusy(p.name)}
        data-busy={isBusy(p.name) ? 'true' : undefined}
        onclick={() => {
          if (breakout.hub?.kind === 'microbit') showFact(p.name);
        }}
      />
      <text x={B.boardX + B.boardW - 15} y={p.y + 4} class="pin-name" text-anchor="middle">
        {pinLabel(p.name)}
      </text>
    {/each}
  {/if}
  {#each breakout.joins as j (`${j.from.part}.${j.from.pin}-${j.to.part}.${j.to.pin}`)}
    <path
      d={joinPath(j)}
      stroke={COLOUR[j.job]}
      class="wire join"
      data-join={`${j.from.part}.${j.from.pin} ${j.to.part}.${j.to.pin}`}
    />
  {/each}
  {#each breakout.parts as part (part.id)}
    {#each part.legs as leg (leg.pin)}
      {#if leg.to}
        {@const y = pinY(breakout, leg.to)}
        {#if y !== null}
          <path d={wirePath(y, leg.y)} stroke={COLOUR[leg.job]} class="wire" />
        {/if}
      {/if}
    {/each}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <g class="part" class:chosen={selected === part.id} onclick={() => onchoose(part.id)}>
      <rect x={B.partX} y={part.y} width={B.partW} height={part.height} rx="8" class="card" />
      <text x={B.partX + 10} y={part.y + 16} class="part-name">
        {partName(part.kind)} · {part.id}
      </text>
      {#each part.legs as leg (leg.pin)}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <circle
          cx={B.partX}
          cy={leg.y}
          r={picking?.part === part.id && picking.pin === leg.pin ? 8 : 5}
          fill={COLOUR[leg.job]}
          onclick={(event) => {
            event.stopPropagation();
            pick(part.id, leg.pin);
          }}
        />
        <text x={B.partX + 10} y={leg.y + 4} class="leg">{leg.pin}</text>
        <text x={B.partX + B.partW - 8} y={leg.y + 4} class="tag" text-anchor="end">
          {tagText(leg)}
        </text>
      {/each}
    </g>
  {/each}
</svg>

{#if breakout.hub?.kind === 'microbit'}
  <div class="pin-facts" role="group" aria-label={t('lab_pin_facts')}>
    <span class="pin-facts-label">{t('lab_pin_facts')}:</span>
    {#each breakout.pins as p (p.name)}
      <button
        type="button"
        aria-pressed={fact === p.name}
        class:busy={isBusy(p.name)}
        aria-label={isBusy(p.name) ? `${p.name}: ${t('lab_pin_busy_short')}` : undefined}
        onclick={() => showFact(p.name)}
      >
        {p.name}{#if isBusy(p.name)}<span aria-hidden="true"> ⚠</span>{/if}
      </button>
    {/each}
  </div>
  {#if fact && factText}
    <p class="fact-text" aria-live="polite" data-testid="lab-pin-fact">
      <strong>{fact}</strong>: {factText}
      {#if isBusy(fact)}<span class="busy-note">⚠ {t('lab_pin_busy')}</span>{/if}
    </p>
  {/if}
{/if}

<ul class="breakout-list">
  {#each breakout.parts as part (part.id)}
    <li>
      <button type="button" aria-pressed={selected === part.id} onclick={() => onchoose(part.id)}>
        {partName(part.kind)}
        {part.id}
      </button>:
      <ul class="legs">
        {#each part.legs as leg (leg.pin)}
          <li>
            <button
              type="button"
              class="leg-button"
              aria-expanded={picking?.part === part.id && picking.pin === leg.pin}
              onclick={() => pick(part.id, leg.pin)}
            >
              {part.id}
              {legName(part.id, leg.pin)} → {tagText(leg)}
            </button>
          </li>
        {/each}
      </ul>
    </li>
  {/each}
</ul>

{#if picking}
  {@const leg = picking}
  <section class="picker" aria-labelledby="lab-pick-title">
    <h3 id="lab-pick-title">
      {t('lab_pick_title').replace('{n}', `${leg.part} ${legName(leg.part, leg.pin)}`)}
    </h3>
    <ul class="choices">
      {#each choices as c (c.point + c.name + String(c.pin))}
        <li>
          <button
            type="button"
            class="choice"
            disabled={c.joined || c.reason !== null}
            onclick={() => choose(c)}
          >
            <span class="choice-name">{choiceText(c)}</span>
            {#if c.joined}
              <span class="why">{t('lab_pick_joined')}</span>
            {:else if c.reason}
              <span class="why">{t(c.reason)}</span>
            {/if}
          </button>
        </li>
      {/each}
      {#if kindOf(leg.part) !== 'resistor'}
        <li>
          <button type="button" class="choice" onclick={resistor}>
            <span class="choice-name">{t('lab_pick_resistor')}</span>
          </button>
        </li>
      {/if}
    </ul>
    <button type="button" onclick={() => (picking = null)}>{t('lab_pick_cancel')}</button>
  </section>
{/if}

<style>
  .breakout {
    display: block;
    max-width: 40rem;
  }
  .controller {
    fill: var(--color-on-soft);
  }
  .pack {
    fill: #5f6b6d; /* real colour: a battery pack's grey box */
  }
  .hub-name {
    fill: var(--color-on-banner);
    font-size: 11px;
    font-weight: 600;
  }
  .pad {
    fill: var(--color-gold);
  }
  .pad.unused {
    fill: var(--color-control);
  }
  .pad {
    cursor: pointer;
  }
  .pad.busy {
    stroke: var(--color-muted);
    stroke-width: 1.5;
    stroke-dasharray: 3 2;
    opacity: 0.6;
  }
  .pin-facts button.busy {
    color: var(--color-muted);
    background: var(--color-surface-2);
  }
  .busy-note {
    display: block;
    font-weight: 600;
  }
  .pad.fact {
    stroke: var(--color-on-banner);
    stroke-width: 2;
  }
  .pin-facts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    align-items: center;
    margin: 0.5rem 0;
  }
  .pin-facts button {
    min-width: 2.75rem;
    min-height: 2.75rem;
  }
  .fact-text {
    max-width: 40rem;
  }
  .pin-name {
    fill: var(--color-on-gold);
    font-size: 11px;
    font-weight: 700;
  }
  .wire {
    fill: none;
    stroke-width: 3;
  }
  .join {
    stroke-linejoin: round;
  }
  .card {
    fill: var(--color-surface);
    stroke: var(--color-accent);
    stroke-width: 1.5;
  }
  .chosen .card {
    stroke: var(--color-gold);
    stroke-width: 3;
  }
  .part {
    cursor: pointer;
  }
  .part-name {
    fill: var(--color-text);
    font-size: 11px;
    font-weight: 600;
  }
  .leg,
  .tag {
    fill: var(--color-text);
    font-size: 10px;
  }
  .breakout-list {
    font-size: 0.875rem;
    padding-left: 1.25rem;
  }
  .breakout-list button {
    font: inherit;
  }
  .legs {
    list-style: none;
    padding: 0;
    margin: 0.25rem 0 0.5rem;
  }
  .leg-button {
    min-height: 2.75rem;
    margin: 0.125rem 0;
    text-align: left;
  }
  .picker {
    border: 2px solid var(--color-accent);
    border-radius: 8px;
    padding: 0.75rem;
    margin: 0.5rem 0;
    max-width: 40rem;
  }
  .picker h3 {
    font-size: 1rem;
    margin: 0 0 0.5rem;
  }
  .choices {
    list-style: none;
    padding: 0;
    margin: 0 0 0.5rem;
  }
  .choice {
    display: block;
    width: 100%;
    min-height: 2.75rem;
    margin: 0.25rem 0;
    text-align: left;
    font: inherit;
  }
  .choice:disabled {
    color: var(--color-muted);
    background: var(--color-surface-2);
  }
  .why {
    display: block;
    font-size: 0.8125rem;
  }
</style>
