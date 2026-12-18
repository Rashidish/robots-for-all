<script lang="ts">
  // Modules MOD-13 (docs/specs/modules.md §5.3, migration 0184): the class's teachers see which
  // modules the class has, and can switch one off for their own class (and back on, if they
  // switched it off) where the organisation's admin allows it.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';

  interface Row {
    id: string;
    grp: string;
    kind: string;
    on_here: boolean;
    off_by: 'organisation' | 'admin' | 'teacher' | null;
    may_switch: boolean;
  }
  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
  }
  let { client, labels, classId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let rows = $state<Row[] | null>(null);
  let error = $state('');
  /** The modules the organisation has: the ones the class can have. */
  const granted = $derived((rows ?? []).filter((r) => r.off_by !== 'organisation'));

  async function load() {
    try {
      rows = await client.rpc<Row[]>('class_modules', { p_class: classId });
    } catch {
      error = t('account_error');
    }
  }
  onMount(load);

  async function setOff(module: string, off: boolean) {
    error = '';
    try {
      await client.rpc('set_class_module', { p_class: classId, p_module: module, p_off: off });
      await load();
    } catch {
      error = t('account_error');
    }
  }
</script>

<details class="class-modules" data-guide="class-modules">
  <summary>{t('module_class_title')}</summary>
  <p class="muted">{t('module_class_intro')}</p>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if rows === null}
    <p>{t('module_list_loading')}</p>
  {:else}
    <ul class="list">
      {#each granted as r (r.id)}
        <li>
          <span>{t(`module_name_${r.id}`)}</span>
          {#if r.on_here}
            <span>{t('module_list_on')}</span>
            {#if r.may_switch}
              <button type="button" onclick={() => setOff(r.id, true)}>
                {t('module_class_switch_off')}
              </button>
            {/if}
          {:else if r.off_by === 'teacher'}
            <span class="muted">{t('module_class_off_teacher')}</span>
            {#if r.may_switch}
              <button type="button" onclick={() => setOff(r.id, false)}>
                {t('module_list_switch_on')}
              </button>
            {/if}
          {:else}
            <span class="muted">{t('module_class_off_admin')}</span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</details>

<style>
  .list {
    list-style: none;
    padding: 0;
  }
  .list > li {
    padding: 0.4rem 0;
    border-bottom: 1px solid var(--color-surface-2);
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
    align-items: baseline;
  }
  .muted {
    color: var(--color-muted);
  }
</style>
