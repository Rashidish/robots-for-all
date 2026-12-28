<script lang="ts">
  // A child's wall of fame on the parent's page (nuggets NG-36, NG-37; NG-e2c): the parent picks
  // the child's wall name from our word list (never the child's own name) or takes it away, and
  // can leave the child off every board anyone else sees (set_nuggets_wall_hidden, migration
  // 0540). Left off, the child still plays and sees their own place.
  import type { AccountClient } from '../account/client';
  import type { Child } from '../account/children';
  import { WALL_ADJECTIVES, WALL_ANIMALS, wallName } from '../nuggets/wall';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    child: Child;
    onchange: (next: Child) => void;
  }
  let { client, labels, child, onchange }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  // The picker starts from the child's wall name, or the first words.
  // svelte-ignore state_referenced_locally
  let adjective = $state<string>(child.wall_adjective ?? WALL_ADJECTIVES[0]);
  // svelte-ignore state_referenced_locally
  let animal = $state<string>(child.wall_animal ?? WALL_ANIMALS[0]);
  // svelte-ignore state_referenced_locally
  let number = $state(child.wall_number ?? 1);
  let busy = $state(false);
  let message = $state('');

  const name = $derived(wallName(t, child.wall_adjective, child.wall_animal, child.wall_number));

  async function setHidden(hidden: boolean) {
    busy = true;
    message = '';
    try {
      await client.rpc('set_nuggets_wall_hidden', { p_learner: child.id, p_hidden: hidden });
      onchange({ ...child, nuggets_wall_hidden: hidden });
      message = hidden ? t('nuggets_wall_child_hidden_done') : t('nuggets_wall_child_shown_done');
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }

  async function save(clear: boolean) {
    busy = true;
    message = '';
    try {
      const n = Math.round(Number(number));
      await client.rpc('set_nuggets_wall_name', {
        p_learner: child.id,
        p_adjective: clear ? null : adjective,
        p_animal: clear ? null : animal,
        p_number: clear ? null : n
      });
      onchange({
        ...child,
        wall_adjective: clear ? null : adjective,
        wall_animal: clear ? null : animal,
        wall_number: clear ? null : n
      });
      message = t('nuggets_wall_saved');
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

<details class="helper-control" data-testid="child-wall">
  <summary>
    {t('nuggets_wall_child_title')}:
    <strong>
      {child.nuggets_wall_hidden
        ? t('nuggets_wall_child_left_off')
        : (name ?? t('nuggets_wall_child_no_name'))}
    </strong>
  </summary>
  <p class="muted">{t('nuggets_wall_child_about')}</p>
  <label class="check">
    <input
      type="checkbox"
      checked={child.nuggets_wall_hidden ?? false}
      disabled={busy}
      data-testid="child-wall-hide"
      onchange={(e) => setHidden(e.currentTarget.checked)}
    />
    {t('nuggets_wall_child_hide')}
  </label>
  <form
    class="wall-name"
    onsubmit={(e) => {
      e.preventDefault();
      void save(false);
    }}
  >
    <label>
      {t('nuggets_wall_adjective')}
      <select bind:value={adjective} data-testid="child-wall-adjective">
        {#each WALL_ADJECTIVES as a (a)}
          <option value={a}>{t(`nuggets_wall_adjective_${a}`)}</option>
        {/each}
      </select>
    </label>
    <label>
      {t('nuggets_wall_animal')}
      <select bind:value={animal} data-testid="child-wall-animal">
        {#each WALL_ANIMALS as a (a)}
          <option value={a}>{t(`nuggets_wall_animal_${a}`)}</option>
        {/each}
      </select>
    </label>
    <label>
      {t('nuggets_wall_number')}
      <input
        type="number"
        min="1"
        max="99"
        step="1"
        inputmode="numeric"
        required
        bind:value={number}
        data-testid="child-wall-number"
      />
    </label>
    <p class="actions">
      <button class="button" type="submit" disabled={busy}>{t('nuggets_wall_child_save')}</button>
      {#if name}
        <button class="plain" type="button" disabled={busy} onclick={() => save(true)}>
          {t('nuggets_wall_child_remove')}
        </button>
      {/if}
    </p>
  </form>
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  .wall-name {
    display: grid;
    gap: var(--space-2);
    max-width: 22rem;
    margin-top: var(--space-2);
  }
  .wall-name label {
    display: grid;
    gap: var(--space-1);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: 0;
  }
</style>
