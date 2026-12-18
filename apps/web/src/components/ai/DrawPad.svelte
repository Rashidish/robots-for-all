<script lang="ts">
  // The drawing trainer's pad (docs/specs/ai-lab.md AI-8): draw with a finger or a mouse; each
  // change gives the drawing's numbers (drawingFeatures) to the trainer, so the AI can guess as
  // you draw. A shape can take several strokes; a stroke after a pause starts a new drawing. Only
  // where the finger went is kept, in memory, until the drawing is cleared.
  import { drawingFeatures, type Point } from '../../ai/drawing';

  interface Props {
    /** The drawing's numbers each time it changes; null when it is empty or too small. */
    ondraw: (features: number[] | null) => void;
    /** Bumped by the trainer to clear the pad (after an example is added). */
    clear?: number;
    label: string;
    clearLabel: string;
  }
  let { ondraw, clear = 0, label, clearLabel }: Props = $props();

  const SIZE = 300;
  let canvas: HTMLCanvasElement | undefined = $state();
  let strokes: Point[][] = [];
  let drawing = false;
  /** When the finger last came up: a stroke after a pause starts a new drawing. */
  let lifted = 0;
  const PAUSE_MS = 1500;

  function ink(): string {
    // The brand's text colour, so the line follows the theme (light or dark).
    return canvas ? getComputedStyle(canvas).color : 'currentColor';
  }

  function paint() {
    const c = canvas?.getContext('2d');
    if (!c || !canvas) return;
    c.clearRect(0, 0, SIZE, SIZE);
    c.strokeStyle = ink();
    c.lineWidth = 6;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const s of strokes) {
      c.beginPath();
      s.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      if (s.length === 1 && s[0]) c.lineTo(s[0].x + 0.1, s[0].y);
      c.stroke();
    }
  }

  function at(e: PointerEvent): Point {
    const r = canvas?.getBoundingClientRect();
    if (!r || !r.width) return { x: 0, y: 0 };
    return {
      x: ((e.clientX - r.left) / r.width) * SIZE,
      y: ((e.clientY - r.top) / r.height) * SIZE
    };
  }

  function down(e: PointerEvent) {
    e.preventDefault();
    canvas?.setPointerCapture(e.pointerId);
    drawing = true;
    if (strokes.length && Date.now() - lifted > PAUSE_MS) strokes = [];
    strokes.push([at(e)]);
    paint();
  }
  function move(e: PointerEvent) {
    if (!drawing) return;
    strokes.at(-1)?.push(at(e));
    paint();
    ondraw(drawingFeatures(strokes));
  }
  function up() {
    if (!drawing) return;
    drawing = false;
    lifted = Date.now();
    ondraw(drawingFeatures(strokes));
  }

  export function reset() {
    strokes = [];
    paint();
    ondraw(null);
  }

  let seen = 0;
  $effect(() => {
    if (clear !== seen) {
      seen = clear;
      reset();
    }
  });
</script>

<div class="pad">
  <canvas
    bind:this={canvas}
    width={SIZE}
    height={SIZE}
    role="img"
    aria-label={label}
    data-testid="ai-draw-pad"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
  ></canvas>
  <button type="button" class="secondary" onclick={reset}>{clearLabel}</button>
</div>

<style>
  .secondary {
    min-height: var(--tap);
    padding: var(--space-2) var(--space-4);
    border: 2px solid var(--color-accent);
    border-radius: var(--radius);
    background: transparent;
    color: var(--color-text);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .pad {
    display: grid;
    gap: var(--space-2);
    justify-items: start;
  }
  canvas {
    width: min(100%, 300px);
    aspect-ratio: 1;
    border: 2px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface);
    color: var(--color-text);
    touch-action: none;
  }
</style>
