<script lang="ts">
  // The wall of fame for a class in the class console (nuggets NG-31, NG-35, NG-38, NG-e2b): the
  // class's board (wall names only, from nuggets_class_board, migration 0556) and the teacher's
  // choice of who sees it, the class's teachers and coaches only (the default) or its learners
  // too (set_class_nuggets_board).
  import type { AccountClient } from '../account/client';
  import type { BoardRow } from '../nuggets/wall';
  import NuggetsBoard from './NuggetsBoard.svelte';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
  }
  let { client, labels, classId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let rows = $state<BoardRow[] | null>(null);
  let who = $state<'staff' | 'class'>('staff');
  let busy = $state(false);
  let message = $state('');
  let loaded = false;

  async function load() {
    if (loaded) return;
    loaded = true;
    message = '';
    try {
      const [cls] = await client.select<{ nuggets_board: 'staff' | 'class' }>(
        'classes',
        'nuggets_board',
        `id=eq.${classId}`
      );
      who = cls?.nuggets_board === 'class' ? 'class' : 'staff';
      rows =
        (await client.rpc<BoardRow[] | null>('nuggets_class_board', { p_class: classId })) ?? [];
    } catch {
      loaded = false;
      message = t('nuggets_wall_error');
    }
  }

  async function choose(next: 'staff' | 'class') {
    const before = who;
    who = next;
    busy = true;
    message = '';
    try {
      await client.rpc('set_class_nuggets_board', { p_class: classId, p_who: next });
      message = t('nuggets_wall_saved');
    } catch {
      who = before;
      message = t('nuggets_wall_error');
    } finally {
      busy = false;
    }
  }
</script>

<details
  class="class-wall"
  data-testid="class-nuggets-board"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && load()}
>
  <summary>{t('nuggets_wall_class_title')}</summary>
  <p class="muted">{t('nuggets_wall_class_about')}</p>
  {#if rows}
    <fieldset>
      <legend>{t('nuggets_wall_who')}</legend>
      <label>
        <input
          type="radio"
          name={`wall-who-${classId}`}
          value="staff"
          checked={who === 'staff'}
          disabled={busy}
          onchange={() => choose('staff')}
        />
        {t('nuggets_wall_who_staff')}
      </label>
      <label>
        <input
          type="radio"
          name={`wall-who-${classId}`}
          value="class"
          checked={who === 'class'}
          disabled={busy}
          onchange={() => choose('class')}
        />
        {t('nuggets_wall_who_class')}
      </label>
    </fieldset>
    <NuggetsBoard {labels} {rows} />
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  fieldset {
    border: 0;
    padding: 0;
    margin: var(--space-2) 0;
  }
  label {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
</style>
