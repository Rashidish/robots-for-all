<script lang="ts">
  // Junior AI (docs/specs/ai-lab.md AI-23): teach the computer two moves (shake, keep still) or
  // two shapes (circle, triangle) with pictures, then try it. The same small model and pads as the
  // AI Lab, with nothing to read for the child: big micro:bit pictures, dots for examples, and the
  // computer's guess as a big picture. The words are small captions for grown-ups. Everything
  // stays in memory on this phone and is gone when the page closes (AI-6). No sound, no camera.
  // Is it AI? (AI-f8b): sort the twelve picture cards into "learns from examples" (five dots, like
  // the examples a child shows here) or "follows fixed rules" (a fixed pattern). A tick or a cross,
  // then the next card; the score at the end. Cards come only when this build has them.
  import DrawPad from './DrawPad.svelte';
  import LedPicture from './LedPicture.svelte';
  import MovePad from './MovePad.svelte';
  import {
    guess,
    MIN_SAMPLES,
    train,
    type AiClass,
    type AiModel,
    type Sample
  } from '../../ai/model';
  import { junior, type JuniorKind } from '../../ai/junior';
  import type { IsItAiCard } from '../../ai/is-it-ai-cards';

  interface Props {
    labels: Record<string, string>;
    cards?: IsItAiCard[];
  }
  let { labels, cards = [] }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let kind = $state<JuniorKind | null>(null);
  let picked = $state('c1');
  let samples = $state<Sample[]>([]);
  let model = $state<AiModel | null>(null);
  let seen = $state<string | null | undefined>(undefined);
  let clear = $state(0);
  let pending: number[] | null = null;
  let sorting = $state(false);
  let card = $state(0);
  let right = $state(0);
  let answer = $state<boolean | null>(null);
  const current = $derived(cards[card]);

  function sortCards(on: boolean) {
    sorting = on;
    card = 0;
    right = 0;
    answer = null;
  }

  function pick(ai: boolean) {
    if (!current || answer !== null) return;
    answer = ai;
    if (ai === current.ai) right += 1;
  }

  function nextCard() {
    card += 1;
    answer = null;
  }

  const classes = $derived<AiClass[]>(
    kind ? junior(kind).map((c) => ({ id: c.id, name: t(c.name), picture: c.picture })) : []
  );
  const count = (id: string) => samples.filter((s) => s.classId === id).length;
  const ready = $derived(classes.length > 0 && classes.every((c) => count(c.id) >= MIN_SAMPLES));

  function choose(k: JuniorKind | null) {
    kind = k;
    picked = 'c1';
    samples = [];
    model = null;
    seen = undefined;
    pending = null;
  }

  function take(features: number[] | null) {
    if (model) {
      seen = features ? guess(model, features).classId : undefined;
      return;
    }
    pending = features;
    // A move is one recording: it goes to the picked picture at once.
    if (kind === 'moves') add();
  }

  function add() {
    if (!pending || count(picked) >= MIN_SAMPLES) return;
    samples = [...samples, { classId: picked, features: pending }];
    pending = null;
    clear += 1;
    // Five for this picture: move on to the next one that still needs examples.
    const next = classes.find((c) => count(c.id) < MIN_SAMPLES);
    if (next && count(picked) >= MIN_SAMPLES) picked = next.id;
  }

  function tryIt() {
    model = train(kind === 'moves' ? 'movement' : 'drawing', classes, samples);
    seen = undefined;
    clear += 1;
  }

  const seenClass = $derived(classes.find((c) => c.id === seen));
</script>

<div class="junior-ai" data-testid="junior-ai">
  {#if sorting}
    {#if current}
      <p class="muted">{t('junior_ai_isai_pick')}</p>
      <div class="card" data-testid="junior-ai-card">
        <span class="picture" role="img" aria-label={t(current.key)}>
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own wordless pictures, checked at build -->
          {@html current.svg}
        </span>
        <span class="muted">{card + 1} / {cards.length}</span>
      </div>
      <ul class="kinds">
        <li>
          <button
            type="button"
            class="tile"
            class:picked={answer === true}
            disabled={answer !== null}
            onclick={() => pick(true)}
            data-testid="junior-ai-isai-learns"
          >
            <span class="dots" aria-hidden="true">
              {#each Array.from({ length: MIN_SAMPLES }, (_, i) => i) as i (i)}
                <span class="dot on"></span>
              {/each}
            </span>
            <span>{t('ai_unplug_isai_learns')}</span>
          </button>
        </li>
        <li>
          <button
            type="button"
            class="tile"
            class:picked={answer === false}
            disabled={answer !== null}
            onclick={() => pick(false)}
            data-testid="junior-ai-isai-rules"
          >
            <span aria-hidden="true"><LedPicture icon="CHESSBOARD" label="" /></span>
            <span>{t('ai_unplug_isai_rules')}</span>
          </button>
        </li>
      </ul>
      {#if answer !== null}
        <div class="guess" role="status" data-testid="junior-ai-isai-result">
          {#if answer === current.ai}
            <LedPicture icon="YES" label={t('junior_ai_isai_right')} />
            <span>{t('junior_ai_isai_right')}</span>
          {:else}
            <LedPicture icon="NO" label={t('junior_ai_isai_wrong')} />
            <span>{t('junior_ai_isai_wrong')}</span>
          {/if}
          <span class="muted">
            {t(current.ai ? 'ai_unplug_isai_learns' : 'ai_unplug_isai_rules')}
          </span>
        </div>
        <button type="button" class="big" onclick={nextCard} data-testid="junior-ai-isai-next">
          {t('junior_ai_isai_next')}
        </button>
      {/if}
    {:else}
      <div class="guess" role="status" data-testid="junior-ai-isai-done">
        <LedPicture icon="HAPPY" label={t('junior_ai_isai_done')} />
        <span>{t('junior_ai_isai_done')}</span>
        <span>
          {t('junior_ai_isai_score')
            .replace('{n}', String(right))
            .replace('{total}', String(cards.length))}
        </span>
      </div>
    {/if}
    <div class="row">
      <button type="button" class="secondary" onclick={() => sortCards(true)}>
        {t('junior_ai_again')}
      </button>
      <button type="button" class="secondary" onclick={() => sortCards(false)}>
        {t('junior_ai_back')}
      </button>
    </div>
  {:else if !kind}
    <ul class="kinds">
      <li>
        <button
          type="button"
          class="tile"
          onclick={() => choose('moves')}
          data-testid="junior-ai-moves"
        >
          <LedPicture icon="SURPRISED" label={t('junior_ai_moves')} />
          <span>{t('junior_ai_moves')}</span>
        </button>
      </li>
      <li>
        <button
          type="button"
          class="tile"
          onclick={() => choose('shapes')}
          data-testid="junior-ai-shapes"
        >
          <LedPicture icon="TRIANGLE" label={t('junior_ai_shapes')} />
          <span>{t('junior_ai_shapes')}</span>
        </button>
      </li>
      {#if cards.length > 0}
        <li>
          <button
            type="button"
            class="tile"
            onclick={() => sortCards(true)}
            data-testid="junior-ai-isai"
          >
            <LedPicture icon="CONFUSED" label={t('ai_unplug_isai_title')} />
            <span>{t('ai_unplug_isai_title')}</span>
          </button>
        </li>
      {/if}
    </ul>
    {#if cards.length === 0}
      <p class="muted">{t('junior_ai_cards_coming')}</p>
    {/if}
  {:else}
    {#if !model}
      <p class="muted">{t('junior_ai_pick')}</p>
      <ul class="kinds" aria-label={t('junior_ai_examples')}>
        {#each classes as c (c.id)}
          <li>
            <button
              type="button"
              class="tile"
              class:picked={picked === c.id}
              aria-pressed={picked === c.id}
              onclick={() => (picked = c.id)}
              data-testid={`junior-ai-${c.id}`}
            >
              <LedPicture icon={c.picture} label={c.name} />
              <span>{c.name}</span>
              <span
                class="dots"
                role="img"
                aria-label={`${t('junior_ai_examples')}: ${count(c.id)} / ${MIN_SAMPLES}`}
              >
                {#each Array.from({ length: MIN_SAMPLES }, (_, i) => i) as i (i)}
                  <span class="dot" class:on={i < count(c.id)}></span>
                {/each}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <div class="guess" role="status" data-testid="junior-ai-guess">
        <span class="muted">{t('junior_ai_guess')}</span>
        {#if seenClass}
          <LedPicture icon={seenClass.picture} label={seenClass.name} />
          <span>{seenClass.name}</span>
        {:else if seen === null}
          <LedPicture icon="CONFUSED" label={t('junior_ai_not_sure')} />
          <span>{t('junior_ai_not_sure')}</span>
        {/if}
      </div>
    {/if}
    {#if kind === 'moves'}
      <MovePad onmove={take} {clear} {labels} />
    {:else}
      <DrawPad ondraw={take} {clear} label={t('ai_draw_area')} clearLabel={t('ai_clear_drawing')} />
      {#if !model}
        <button type="button" class="big" onclick={add} data-testid="junior-ai-add">
          {t('junior_ai_add')}
        </button>
      {/if}
    {/if}
    <div class="row">
      {#if !model}
        <button
          type="button"
          class="big"
          disabled={!ready}
          onclick={tryIt}
          data-testid="junior-ai-try"
        >
          {t('junior_ai_try')}
        </button>
      {/if}
      <button type="button" class="secondary" onclick={() => choose(kind)}>
        {t('junior_ai_again')}
      </button>
      <button type="button" class="secondary" onclick={() => choose(null)}>
        {t('junior_ai_back')}
      </button>
    </div>
  {/if}
</div>

<style>
  .kinds {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
    margin: var(--space-3) 0;
    padding: 0;
    list-style: none;
  }

  .tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    min-height: 8.5rem;
    padding: var(--space-3) var(--space-2);
    border: 2px solid var(--color-border);
    border-radius: var(--radius-card);
    background: var(--color-surface);
    color: var(--color-text);
    font-size: var(--text-sm, 0.875rem);
    font-weight: 600;
  }

  .tile.picked {
    border-color: var(--color-accent);
    outline: 3px solid var(--color-accent);
    outline-offset: 2px;
  }

  .tile :global(.led) {
    width: 4rem;
    height: 4rem;
  }

  .dots {
    display: flex;
    gap: 0.25rem;
  }

  .dot {
    width: 0.75rem;
    height: 0.75rem;
    border: 2px solid var(--color-accent);
    border-radius: 50%;
  }

  .dot.on {
    background: var(--color-accent);
  }

  .card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    margin: var(--space-3) 0;
  }

  .picture {
    display: block;
    width: 10rem;
    height: 10rem;
    padding: var(--space-2);
    border: 2px solid var(--color-border);
    border-radius: var(--radius-card);
    background: var(--color-surface);
  }

  .picture :global(svg) {
    display: block;
    width: 100%;
    height: 100%;
  }

  .guess {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    min-height: 9rem;
    margin: var(--space-3) 0;
    font-weight: 600;
  }

  .guess :global(.led) {
    width: 6rem;
    height: 6rem;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-3);
  }

  .big {
    min-height: 3rem;
    padding-inline: var(--space-4);
  }
</style>
