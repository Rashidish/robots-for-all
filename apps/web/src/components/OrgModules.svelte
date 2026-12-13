<script lang="ts">
  // Modules MOD-10 to MOD-12 (docs/specs/modules.md §5.3, migration 0184): the organisation's
  // admin sees the modules we granted, switches one off for a centre, class or teacher (and back
  // on), chooses whether teachers may switch it off for their own class, and asks for a module
  // that is not included. They can only narrow what we granted; the database checks everything.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';

  type UnitKind = 'centre' | 'class' | 'teacher';
  interface Unit {
    kind: UnitKind;
    id: string;
    by_teacher: boolean;
  }
  interface Row {
    id: string;
    grp: string;
    kind: string;
    granted: boolean;
    stopped_by: string | null;
    teachers_may: boolean;
    units: Unit[];
    request: string | null;
  }
  interface Choice {
    unit_kind: UnitKind;
    id: string;
    name: string;
  }
  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
  }
  let { client, labels, orgId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let rows = $state<Row[] | null>(null);
  let choices = $state<Choice[]>([]);
  let error = $state('');
  let notice = $state('');
  /** The module being changed or asked for. */
  let open = $state<string | null>(null);
  let pick = $state('');
  let note = $state('');

  const groups = $derived(
    (rows ?? []).map((r) => r.grp).filter((g, i, all) => all.indexOf(g) === i)
  );
  const unitName = (u: { kind: UnitKind; id: string }) =>
    choices.find((c) => c.unit_kind === u.kind && c.id === u.id)?.name ?? '?';
  const kinds: UnitKind[] = ['centre', 'class', 'teacher'];

  async function load() {
    try {
      const [r, c] = await Promise.all([
        client.rpc<Row[]>('org_modules', { p_org: orgId }),
        client.rpc<Choice[]>('org_module_units', { p_org: orgId })
      ]);
      rows = r;
      choices = c;
    } catch {
      error = t('account_error');
    }
  }
  onMount(load);

  async function act(fn: string, args: Record<string, unknown>, done = '') {
    error = '';
    notice = '';
    try {
      await client.rpc(fn, args);
      notice = done;
      await load();
    } catch {
      error = t('account_error');
    }
  }
  function setUnit(module: string, value: string, off: boolean) {
    const [kind, id] = value.split(':');
    if (!kind || !id) return;
    void act('set_module_unit', {
      p_org: orgId,
      p_module: module,
      p_kind: kind,
      p_unit: id,
      p_off: off
    });
  }
  function switchOff(module: string) {
    setUnit(module, pick, true);
    pick = '';
    open = null;
  }
  function ask(module: string) {
    void act(
      'request_module',
      { p_org: orgId, p_module: module, p_note: note },
      t('module_list_asked_sent')
    );
    note = '';
    open = null;
  }
</script>

<details class="modules">
  <summary>{t('module_list_title')}</summary>
  <p class="muted">{t('module_list_intro')}</p>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if rows === null}
    <p>{t('module_list_loading')}</p>
  {:else}
    {#each groups as g (g)}
      <h4>{t(`module_group_${g}`)}</h4>
      <ul class="list">
        {#each rows.filter((r) => r.grp === g) as r (r.id)}
          <li>
            <strong>{t(`module_name_${r.id}`)}</strong>
            {#if r.granted}
              <span>{r.units.length ? t('module_list_on_except') : t('module_list_on')}</span>
              {#if r.units.length}
                <ul>
                  {#each r.units as u (u.kind + u.id)}
                    <li>
                      {t(`module_list_off_${u.kind}`).replace('{n}', unitName(u))}
                      {#if u.by_teacher}({t('module_list_by_teacher')}){/if}
                      <button
                        type="button"
                        onclick={() => setUnit(r.id, `${u.kind}:${u.id}`, false)}
                      >
                        {t('module_list_switch_on')}
                      </button>
                    </li>
                  {/each}
                </ul>
              {/if}
              {#if open === r.id}
                <div class="edit">
                  <label>
                    {t('module_list_off_for')}
                    <select bind:value={pick}>
                      <option value="">—</option>
                      {#each kinds as k (k)}
                        {#if choices.some((c) => c.unit_kind === k)}
                          <optgroup label={t(`module_list_kind_${k}`)}>
                            {#each choices.filter((c) => c.unit_kind === k) as c (c.id)}
                              <option value={`${k}:${c.id}`}>{c.name}</option>
                            {/each}
                          </optgroup>
                        {/if}
                      {/each}
                    </select>
                  </label>
                  <button type="button" disabled={!pick} onclick={() => switchOff(r.id)}>
                    {t('module_list_switch_off')}
                  </button>
                  <label>
                    <input
                      type="checkbox"
                      checked={r.teachers_may}
                      onchange={(e) =>
                        act('set_module_teacher_rule', {
                          p_org: orgId,
                          p_module: r.id,
                          p_teachers_may: e.currentTarget.checked
                        })}
                    />
                    {t('module_list_teachers_may')}
                  </label>
                  <button type="button" onclick={() => (open = null)}>
                    {t('module_list_done')}
                  </button>
                </div>
              {:else}
                <button type="button" onclick={() => ((open = r.id), (pick = ''))}>
                  {t('module_list_manage')}
                </button>
              {/if}
            {:else if r.stopped_by === 'legal' || r.stopped_by === 'platform'}
              <span class="muted">{t('module_list_off_everyone')}</span>
            {:else}
              <span class="muted">{t('module_list_not_included')}</span>
              {#if r.request === 'open'}
                <span>{t('module_list_asked')}</span>
              {:else if r.request === 'declined' && open !== r.id}
                <span class="muted">{t('module_list_declined')}</span>
                <button type="button" onclick={() => ((open = r.id), (note = ''))}>
                  {t('module_list_ask')}
                </button>
              {:else if open === r.id}
                <div class="edit">
                  <label>
                    {t('module_list_ask_note')}
                    <input maxlength="300" bind:value={note} />
                  </label>
                  <button type="button" onclick={() => ask(r.id)}>
                    {t('module_list_ask_send')}
                  </button>
                  <button type="button" onclick={() => (open = null)}>
                    {t('module_list_done')}
                  </button>
                </div>
              {:else}
                <button type="button" onclick={() => ((open = r.id), (note = ''))}>
                  {t('module_list_ask')}
                </button>
              {/if}
            {/if}
          </li>
        {/each}
      </ul>
    {/each}
  {/if}
</details>

<style>
  .list {
    list-style: none;
    padding: 0;
  }
  .list > li {
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--color-surface-2);
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
    align-items: baseline;
  }
  .edit {
    flex-basis: 100%;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
  }
  .edit select,
  .edit input:not([type='checkbox']) {
    max-width: 100%;
  }
  .muted {
    color: var(--color-muted);
  }
</style>
