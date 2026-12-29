<script lang="ts">
  // The parent's wall of fame control for one child (nuggets NG-36, NG-37; NG-e2b): pick the
  // child's wall name from the word list, and keep the child off every board others see (the
  // child still sees their own place). Both are the database's own checks (migration 0556).
  import type { AccountClient } from '../account/client';
  import { readWallName, type WallName } from '../nuggets/wall';
  import WallNamePicker from './WallNamePicker.svelte';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    learner: string;
    name: WallName | null;
    hidden: boolean;
  }
  let { client, labels, learner, name, hidden }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  // svelte-ignore state_referenced_locally
  let current = $state<WallName | null>(name);
  // svelte-ignore state_referenced_locally
  let off = $state(hidden);
  let busy = $state(false);
  let message = $state('');

  async function save(next: WallName | null) {
    busy = true;
    message = '';
    try {
      await client.rpc('set_nuggets_wall_name', {
        p_learner: learner,
        p_adjective: next?.adjective ?? null,
        p_animal: next?.animal ?? null,
        p_number: next?.number ?? null
      });
      current = next ? readWallName(next.adjective, next.animal, next.number) : null;
      message = next ? t('nuggets_wall_name_saved') : t('nuggets_wall_name_removed');
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }

  async function setHidden(next: boolean) {
    busy = true;
    message = '';
    try {
      await client.rpc('set_nuggets_wall_hidden', { p_learner: learner, p_hidden: next });
      off = next;
      message = next ? t('nuggets_wall_parent_hidden_done') : t('nuggets_wall_parent_shown_done');
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

<details class="helper-control" data-testid="child-wall">
  <summary>
    {t('nuggets_wall_parent_title')}:
    <strong>{off ? t('nuggets_wall_parent_hidden') : t('nuggets_wall_parent_shown')}</strong>
  </summary>
  <p class="muted">{t('nuggets_wall_parent_about')}</p>
  <label class="check">
    <input
      type="checkbox"
      checked={off}
      disabled={busy}
      data-testid="child-wall-hide"
      onchange={(e) => setHidden(e.currentTarget.checked)}
    />
    {t('nuggets_wall_parent_hide')}
  </label>
  <WallNamePicker value={current} {t} {busy} onsave={save} />
  {#if message}<p role="status">{message}</p>{/if}
</details>
