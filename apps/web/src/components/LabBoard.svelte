<script lang="ts">
  // The board in the lab (electronics lab EL-j2b2, ADR-0030): choose the controller, see its pins
  // as two edges of the board, and tap a pin to read what it can do, which on-screen micro:bit pin
  // stands for it (P0, P1, P2 drive the circuit), and why some pins are best left alone. The
  // circuit and the program stay the same: the shim maps P0 to P2 onto the chosen board's pins.
  import { DEFAULT_BOARD, editorBoards } from '../lab/profiles';
  import { type PinFact, pinFacts, pinRows } from '../lab/pins';

  interface Props {
    labels: Record<string, string>;
    /** Show boards still in review (the drafts site). */
    showDrafts: boolean;
  }
  let { labels, showDrafts }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  const boards = $derived(editorBoards(showDrafts));
  let board = $state(DEFAULT_BOARD);
  const profile = $derived(boards.find((b) => b.id === board) ?? boards[0]);
  const facts = $derived(profile ? pinFacts(profile) : []);
  const rows = $derived(pinRows(facts));
  let picked = $state<string | null>(null);
  const fact = $derived(facts.find((f) => f.name === picked) ?? null);

  function choose(id: string) {
    board = id;
    picked = null;
  }
  const abilityWords = (f: PinFact) =>
    f.abilities
      // Keys have no digits: i2c is lab_board_can_ic.
      .map((a) => t(`lab_board_can_${a.replace(/\d/g, '')}`))
      .join(', ');
</script>

{#if boards.length > 1 && profile}
  <section class="panel board-panel" aria-labelledby="lab-board-title" data-testid="lab-board">
    <h2 id="lab-board-title">{t('lab_board_title')}</h2>
    <label for="lab-board-choice">{t('lab_board_choose')}</label>
    <select
      id="lab-board-choice"
      value={board}
      onchange={(e) => choose((e.currentTarget as HTMLSelectElement).value)}
    >
      {#each boards as b (b.id)}<option value={b.id}>{t(b.name)}</option>{/each}
    </select>
    <p class="muted">
      {t('lab_board_volts').replace('{n}', String(profile.logic_volts))}
    </p>

    <div class="board" role="group" aria-label={t('lab_board_pins')}>
      {#each rows as row, r (r)}
        <div class="edge">
          {#each row as f (f.name)}
            <button
              type="button"
              class="pad {f.state}"
              aria-pressed={picked === f.name}
              onclick={() => (picked = picked === f.name ? null : f.name)}
            >
              {f.name}
            </button>
          {/each}
        </div>
      {/each}
    </div>
    <ul class="key">
      <li><span class="pad screen" aria-hidden="true"></span>{t('lab_board_key_screen')}</li>
      <li><span class="pad caution" aria-hidden="true"></span>{t('lab_board_key_caution')}</li>
      <li><span class="pad avoid" aria-hidden="true"></span>{t('lab_board_key_avoid')}</li>
    </ul>

    {#if fact}
      <div class="picked" aria-live="polite">
        <h3>{fact.name}</h3>
        {#if fact.screen}
          <p>{t('lab_board_on_screen').replace('{n}', fact.screen)}</p>
        {:else if fact.state !== 'avoid'}
          <p>{t('lab_board_not_on_screen')}</p>
        {/if}
        {#if fact.abilities.length > 0}
          <p>{t('lab_board_can').replace('{n}', abilityWords(fact))}</p>
        {/if}
        {#if fact.reason}
          <p class={fact.state === 'avoid' ? 'warn' : ''}>{t(`lab_board_why_${fact.reason}`)}</p>
        {/if}
      </div>
    {:else}
      <p class="muted">{t('lab_board_tap')}</p>
    {/if}
  </section>
{/if}

<style>
  .board {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 0.75rem;
    margin: 0.75rem 0;
    border: 2px solid var(--color-accent);
    border-radius: 12px;
    background: var(--color-surface);
  }
  .edge {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
  }
  .pad {
    min-width: 2.75rem;
    min-height: 2.75rem;
    padding: 0.25rem 0.375rem;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    background: var(--color-surface);
    color: var(--color-text);
    font-size: 0.8125rem;
  }
  .pad.screen {
    background: var(--color-accent);
    border-color: var(--color-accent);
    color: var(--color-on-accent);
  }
  .pad.caution {
    background: var(--color-gold-tint);
    border: 2px solid var(--color-gold);
    color: var(--color-text);
  }
  .pad.avoid {
    background: var(--color-surface-2);
    color: var(--color-muted);
    text-decoration: line-through;
  }
  .pad[aria-pressed='true'] {
    outline: 3px solid var(--color-focus);
    outline-offset: 2px;
  }
  .key {
    list-style: none;
    padding: 0;
    margin: 0 0 0.75rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
  }
  .key li {
    display: flex;
    align-items: center;
    gap: 0.375rem;
  }
  .key .pad {
    display: inline-block;
    min-width: 1rem;
    min-height: 1rem;
    padding: 0;
  }
  .picked {
    border: 1px solid var(--color-border);
    border-radius: 12px;
    padding: 0.75rem;
    background: var(--color-surface);
  }
  .picked h3 {
    margin-top: 0;
  }
  .muted {
    color: var(--color-muted);
  }
  .warn {
    font-weight: 700;
  }
  select {
    max-width: 100%;
  }
</style>
