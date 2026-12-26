<script lang="ts">
  // Print wiring (electronics lab EL-9): an A4 sheet to build the circuit with real parts. The
  // breadboard with every part's legs and numbered wires, the wire list, the parts and what to
  // buy with prices from the parts catalogue. Hidden on screen; only this sheet prints.
  import type { Circuit, Part } from '../../../../packages/circuit/src/model';
  import { BOARD, boardHoles, holeXY, RAILS } from '../lab/layout';
  import { rand, type Shop, wiringSheet } from '../lab/wiring';

  interface Props {
    circuit: Circuit;
    shop: Shop;
    title: string;
    labels: Record<string, string>;
    describe: (p: Part) => string;
    partName: (kind: Part['kind']) => string;
  }
  let { circuit, shop, title, labels, describe, partName }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const HOLES = boardHoles();
  const sheet = $derived(wiringSheet(circuit, shop));
</script>

<section class="lab-sheet" aria-hidden="true">
  <h1>{title}</h1>
  <div class="columns">
    <svg viewBox={`0 0 ${String(BOARD.width)} ${String(BOARD.height)}`} class="board">
      <rect x="0" y="0" width={BOARD.width} height={BOARD.height} rx="8" class="outline" />
      {#each RAILS as rail (rail.name)}
        <line
          x1={rail.x + (rail.name.endsWith('t') === rail.plus ? 9 : -9)}
          x2={rail.x + (rail.name.endsWith('t') === rail.plus ? 9 : -9)}
          y1="12"
          y2={BOARD.height - 12}
          class={rail.plus ? 'plus' : 'minus'}
        />
      {/each}
      {#each HOLES as h (h.hole)}
        <circle cx={h.x} cy={h.y} r="1.6" class="hole" />
      {/each}
      {#each circuit.parts as p (p.id)}
        {@const legs = Object.values(p.at)
          .map((point) => holeXY(point))
          .filter((xy) => xy !== null)}
        {#if legs.length}
          <polyline
            points={legs.map((xy) => `${String(xy.x)},${String(xy.y)}`).join(' ')}
            class="part"
          />
          {#each legs as xy, k (k)}
            <circle cx={xy.x} cy={xy.y} r="4" class="leg" />
          {/each}
          <text x={(legs[0]?.x ?? 0) + 8} y={(legs[0]?.y ?? 0) + 4} class="label">{p.id}</text>
        {/if}
      {/each}
      {#each sheet.wires as w (w.n)}
        {@const a = holeXY(w.from)}
        {@const b = holeXY(w.to)}
        {#if a && b}
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} class="wire" />
          <circle cx={(a.x + b.x) / 2} cy={(a.y + b.y) / 2} r="8" class="number" />
          <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 + 3.5} class="number-text">{w.n}</text>
        {/if}
      {/each}
    </svg>
    <div>
      <h2>{t('lab_sheet_parts')}</h2>
      <ul>
        {#each circuit.parts as p (p.id)}
          <li><strong>{p.id}</strong>: {describe(p)}</li>
        {/each}
      </ul>
      {#if sheet.wires.length}
        <h2>{t('lab_sheet_wires')}</h2>
        <ol>
          {#each sheet.wires as w (w.n)}
            <li>{w.from} → {w.to}</li>
          {/each}
        </ol>
      {/if}
      <h2>{t('lab_sheet_buy')}</h2>
      <ul>
        {#each sheet.shopping as s (s.part)}
          <li>
            {s.qty} × {s.name}{#if s.zar}: {rand(s.zar)}{/if}
          </li>
        {/each}
        {#each sheet.unpriced as u (u.kind)}
          <li>
            {u.qty} × {partName(u.kind)}{#if sheet.priced}: {t('lab_sheet_no_price')}{/if}
          </li>
        {/each}
        <li>{t('lab_sheet_breadboard')}</li>
      </ul>
      {#if sheet.priced}
        <p><strong>{t('lab_sheet_total')}: {rand(sheet.total)}</strong></p>
        <p>{t('lab_sheet_prices')}</p>
      {/if}
      <p>{t('lab_real_safety')}</p>
    </div>
  </div>
</section>

<style>
  .lab-sheet {
    display: none;
  }

  /* Only when Print wiring asked for it (the body's class): printing a lesson prints the lesson. */
  @media print {
    :global(body.lab-printing) {
      visibility: hidden;
    }

    :global(body.lab-printing) .lab-sheet {
      visibility: visible;
      display: block;
      position: absolute;
      inset: 0 0 auto 0;
      color: #000; /* real colour: printed ink, black and white or petrol (brand §2.5) */
      background: #fff; /* real colour: printed ink, black and white or petrol (brand §2.5) */
      font-size: 11pt;
    }

    .columns {
      display: grid;
      grid-template-columns: 9cm 1fr;
      gap: 0.8cm;
      align-items: start;
    }

    .board {
      width: 9cm;
      height: auto;
    }

    h1 {
      font-size: 16pt;
      margin: 0 0 0.4cm;
    }

    h2 {
      font-size: 12pt;
      margin: 0.3cm 0 0.1cm;
    }

    ul,
    ol {
      margin: 0;
      padding-left: 1.2em;
    }
  }

  .outline {
    fill: #fff; /* real colour: printed ink, black and white or petrol (brand §2.5) */
    stroke: #000; /* real colour: printed ink, black and white or petrol (brand §2.5) */
  }

  .plus {
    stroke: #c62828; /* real colour: the red + rail of a real breadboard */
  }

  .minus {
    stroke: #1e2a2c; /* real colour: printed ink, black and white or petrol (brand §2.5) */
  }

  .hole {
    fill: #888; /* real colour: printed ink, black and white or petrol (brand §2.5) */
  }

  .part {
    fill: none;
    stroke: #000; /* real colour: printed ink, black and white or petrol (brand §2.5) */
    stroke-width: 3;
  }

  .leg {
    fill: #000; /* real colour: printed ink, black and white or petrol (brand §2.5) */
  }

  .label {
    font-size: 9px;
    fill: #000; /* real colour: printed ink, black and white or petrol (brand §2.5) */
  }

  .wire {
    stroke: #087e8b; /* real colour: printed ink, black and white or petrol (brand §2.5) */
    stroke-width: 2.5;
  }

  .number {
    fill: #fff; /* real colour: printed ink, black and white or petrol (brand §2.5) */
    stroke: #087e8b; /* real colour: printed ink, black and white or petrol (brand §2.5) */
    stroke-width: 1.5;
  }

  .number-text {
    font-size: 9px;
    text-anchor: middle;
    fill: #000; /* real colour: printed ink, black and white or petrol (brand §2.5) */
  }
</style>
