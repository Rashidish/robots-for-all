<script lang="ts">
  // The prediction trainer (docs/specs/ai-lab.md AI-11): the learner enters pairs of numbers (or
  // starts from an example: a plant's height by day, the cost of parts by robots built), picks a
  // straight line or a simple curve, and the phone fits it, predicts the next value and shows how
  // wrong it can be. The chart is drawn on a canvas; a table under it says the same for screen
  // readers. Nothing is saved or sent: the numbers live on this page until it is left. The first
  // fit is counted anonymously, only as "a prediction model" (AI-26, ai/counts.ts).
  import { MAX_PAIRS, at, fit, need, nextX, shown, type Pair, type Shape } from '../../ai/predict';
  import { countAiModel } from '../../ai/counts';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce(
      (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );

  interface Row {
    id: number;
    x: string;
    y: string;
  }
  interface Example {
    key: string;
    across: string;
    up: string;
    rows: [number, number][];
  }
  const EXAMPLES: Example[] = [
    {
      key: 'ai_predict_example_plant',
      across: 'ai_predict_day',
      up: 'ai_predict_height',
      rows: [
        [1, 2],
        [3, 4.5],
        [5, 6.5],
        [7, 9],
        [9, 11]
      ]
    },
    {
      key: 'ai_predict_example_cost',
      across: 'ai_predict_robots',
      up: 'ai_predict_rand',
      rows: [
        [1, 60],
        [2, 95],
        [4, 170],
        [6, 240],
        [8, 310]
      ]
    }
  ];

  let nextId = 1;
  const row = (x = '', y = ''): Row => ({ id: nextId++, x, y });
  let across = $state(t('ai_predict_day'));
  let up = $state(t('ai_predict_height'));
  let rows = $state<Row[]>([row(), row(), row()]);
  let shape = $state<Shape>('line');
  let askX = $state('');

  const num = (s: string): number => (s.trim() === '' ? NaN : Number(s.replace(',', '.')));
  const pairs = $derived<Pair[]>(
    rows.map((r) => ({ x: num(r.x), y: num(r.y) })).filter((p) => Number.isFinite(p.x + p.y))
  );
  const result = $derived(fit(pairs, shape));
  $effect(() => {
    if (result) countAiModel('prediction', 'trained');
  });
  const suggested = $derived(nextX(pairs));
  const target = $derived(askX.trim() === '' ? suggested : num(askX));
  const predicted = $derived(
    result && target !== null && Number.isFinite(target) ? at(result, target) : null
  );

  function useExample(e: Example) {
    across = t(e.across);
    up = t(e.up);
    rows = e.rows.map(([x, y]) => row(String(x), String(y)));
    askX = '';
  }

  function clearAll() {
    rows = [row(), row(), row()];
    askX = '';
  }

  // The chart.
  const W = 320;
  const H = 220;
  const PAD = 28;
  let canvas: HTMLCanvasElement | undefined = $state();

  $effect(() => {
    const c = canvas?.getContext('2d');
    if (!c || !canvas) return;
    const style = getComputedStyle(canvas);
    // Brand colours from the theme: the text colour, and the accent for the fitted rule.
    const ink = style.color;
    const accent = style.getPropertyValue('--color-accent').trim() || ink;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = W * ratio;
    canvas.height = H * ratio;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, W, H);
    const pts = [...pairs];
    if (predicted !== null && target !== null) pts.push({ x: target, y: predicted });
    if (!pts.length) return;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (result) {
      y0 = Math.min(y0, ...ys.map((y) => y - result.miss));
      y1 = Math.max(y1, ...ys.map((y) => y + result.miss));
    }
    if (x1 - x0 < 1e-9) [x0, x1] = [x0 - 1, x1 + 1];
    if (y1 - y0 < 1e-9) [y0, y1] = [y0 - 1, y1 + 1];
    const sx = (x: number) => PAD + ((x - x0) / (x1 - x0)) * (W - 2 * PAD);
    const sy = (y: number) => H - PAD - ((y - y0) / (y1 - y0)) * (H - 2 * PAD);
    c.strokeStyle = ink;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(PAD, PAD / 2);
    c.lineTo(PAD, H - PAD);
    c.lineTo(W - PAD / 2, H - PAD);
    c.stroke();
    if (result) {
      // How wrong it can be: a band one typical miss above and below the rule.
      c.fillStyle = accent;
      c.globalAlpha = 0.15;
      c.beginPath();
      for (let i = 0; i <= 40; i++) {
        const x = x0 + ((x1 - x0) * i) / 40;
        c.lineTo(sx(x), sy(at(result, x) + result.miss));
      }
      for (let i = 40; i >= 0; i--) {
        const x = x0 + ((x1 - x0) * i) / 40;
        c.lineTo(sx(x), sy(at(result, x) - result.miss));
      }
      c.fill();
      c.globalAlpha = 1;
      c.strokeStyle = accent;
      c.lineWidth = 3;
      c.beginPath();
      for (let i = 0; i <= 40; i++) {
        const x = x0 + ((x1 - x0) * i) / 40;
        if (i) c.lineTo(sx(x), sy(at(result, x)));
        else c.moveTo(sx(x), sy(at(result, x)));
      }
      c.stroke();
    }
    c.fillStyle = ink;
    for (const p of pairs) {
      c.beginPath();
      c.arc(sx(p.x), sy(p.y), 4, 0, 2 * Math.PI);
      c.fill();
    }
    if (predicted !== null && target !== null) {
      // The prediction: an open ring, so it reads differently from the learner's own numbers.
      c.strokeStyle = ink;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(sx(target), sy(predicted), 7, 0, 2 * Math.PI);
      c.stroke();
    }
  });
</script>

<div class="predict" data-testid="ai-predict">
  <section aria-labelledby="ai-predict-numbers">
    <h2 id="ai-predict-numbers">{t('ai_predict_numbers')}</h2>
    <p>{t('ai_predict_numbers_about')}</p>
    <div class="examples">
      {#each EXAMPLES as e (e.key)}
        <button type="button" class="secondary" onclick={() => useExample(e)}>{t(e.key)}</button>
      {/each}
    </div>
    <div class="names">
      <label>
        {t('ai_predict_across')}
        <input type="text" maxlength="24" bind:value={across} autocomplete="off" />
      </label>
      <label>
        {t('ai_predict_up')}
        <input type="text" maxlength="24" bind:value={up} autocomplete="off" />
      </label>
    </div>
    <table>
      <thead>
        <tr><th scope="col">{across}</th><th scope="col">{up}</th><th></th></tr>
      </thead>
      <tbody>
        {#each rows as r, i (r.id)}
          <tr>
            <td>
              <input
                type="text"
                inputmode="decimal"
                bind:value={r.x}
                aria-label={t('ai_predict_cell', { name: across, n: i + 1 })}
              />
            </td>
            <td>
              <input
                type="text"
                inputmode="decimal"
                bind:value={r.y}
                aria-label={t('ai_predict_cell', { name: up, n: i + 1 })}
              />
            </td>
            <td>
              {#if rows.length > 1}
                <button
                  type="button"
                  class="link"
                  onclick={() => (rows = rows.filter((o) => o.id !== r.id))}
                >
                  {t('ai_predict_remove', { n: i + 1 })}
                </button>
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
    <div class="examples">
      {#if rows.length < MAX_PAIRS}
        <button type="button" class="secondary" onclick={() => (rows = [...rows, row()])}>
          {t('ai_predict_add')}
        </button>
      {/if}
      <button type="button" class="link" onclick={clearAll}>{t('ai_predict_clear')}</button>
    </div>
  </section>

  <section aria-labelledby="ai-predict-fit">
    <h2 id="ai-predict-fit">{t('ai_predict_fit')}</h2>
    <fieldset>
      <legend>{t('ai_predict_shape')}</legend>
      <label><input type="radio" value="line" bind:group={shape} /> {t('ai_predict_line')}</label>
      <label><input type="radio" value="curve" bind:group={shape} /> {t('ai_predict_curve')}</label>
    </fieldset>
    <canvas bind:this={canvas} class="chart" aria-hidden="true"></canvas>
    {#if !result}
      <p class="muted">{t('ai_predict_need', { n: need(shape) })}</p>
    {:else}
      <label class="ask">
        {t('ai_predict_ask', { name: across })}
        <input
          type="text"
          inputmode="decimal"
          bind:value={askX}
          placeholder={suggested === null ? '' : shown(suggested, 2)}
        />
      </label>
      <p class="answer" aria-live="polite" data-testid="ai-predict-answer">
        {#if predicted !== null && target !== null}
          {t('ai_predict_answer', {
            x: shown(target, 2),
            across,
            y: shown(predicted),
            up
          })}
        {/if}
      </p>
      <p data-testid="ai-predict-miss">
        {t('ai_predict_miss', { miss: shown(result.miss), worst: shown(result.worst) })}
      </p>
      <p class="muted">{t('ai_predict_far')}</p>
    {/if}
  </section>
  <p class="muted">{t('ai_predict_private')}</p>
</div>

<style>
  .predict {
    display: grid;
    gap: var(--space-4);
  }
  section {
    display: grid;
    gap: var(--space-2);
  }
  .examples,
  .names {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .names label,
  .ask {
    display: grid;
    gap: var(--space-1);
    font-weight: 600;
  }
  input[type='text'] {
    font: inherit;
    font-weight: 400;
    min-height: var(--tap);
    padding: 0 var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-bg);
    color: var(--color-text);
    box-sizing: border-box;
    max-width: 100%;
  }
  table {
    border-collapse: collapse;
    width: 100%;
  }
  th {
    text-align: left;
    padding: var(--space-1);
    overflow-wrap: anywhere;
  }
  td {
    padding: var(--space-1);
  }
  td input[type='text'] {
    width: 100%;
  }
  td:last-child {
    width: 1%;
    white-space: nowrap;
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
  }
  fieldset label {
    min-height: var(--tap);
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  .chart {
    width: 100%;
    max-width: 320px;
    aspect-ratio: 320 / 220;
    color: var(--color-text);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-bg);
  }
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
  .link {
    min-height: var(--tap);
    background: none;
    border: none;
    padding: 0;
    color: var(--color-link);
    text-decoration: underline;
    font: inherit;
    cursor: pointer;
  }
  .answer {
    font-size: 1.25rem;
    font-weight: 600;
    min-height: 1.5em;
  }
  .muted {
    color: var(--color-muted);
  }
</style>
