<script lang="ts">
  // Links for moderators outside the school (assessment ASM-6c2; FR-Q3, FR-Q5), for the school's DH
  // or principal: choose the layer (cluster, district, province), the signed-off tasks and how many
  // days the link works (at most 30), then copy the link once: only its hash is kept. Links can be
  // revoked at once. Offered only while the `moderator_links` legal switch is on; the database
  // checks it on every call.
  import type { AccountClient } from '../account/client';
  import { badgeSwitchOn } from '../account/badge-switches';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
    tasks: { allocation_id: string; class_name: string; title: string; signed_at: string | null }[];
  }
  let { client, labels, orgId, tasks }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  // New links are part of moderation by people (MOD-g4ai, site switch school_moderation): off, no
  // new link is made; links already given are listed and can still be revoked.
  const makeOn = badgeSwitchOn('school-moderation');
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  interface Link {
    id: string;
    layer: string;
    tasks: number;
    note: string | null;
    staff_code: string;
    created_at: string;
    expires_at: string;
    revoked_at: string | null;
    last_opened_at: string | null;
    signed: number;
  }
  let on = $state(false);
  let links = $state<Link[]>([]);
  let layer = $state('district');
  let chosen = $state<string[]>([]);
  let days = $state(14);
  let note = $state('');
  let made = $state('');
  let busy = $state(false);
  let message = $state('');
  const signed = $derived(tasks.filter((x) => x.signed_at));

  async function load() {
    try {
      on = (await client.rpc<boolean>('legal_switch_on', { p_key: 'moderator_links' })) === true;
      if (on)
        links = (await client.rpc<Link[] | null>('school_moderator_links', { p_org: orgId })) ?? [];
    } catch {
      on = false;
    }
  }
  load();

  async function make() {
    busy = true;
    message = '';
    try {
      const token = await client.rpc<string>('create_moderator_link', {
        p_org: orgId,
        p_layer: layer,
        p_allocations: chosen,
        p_days: days,
        p_note: note
      });
      made = `${location.origin}/moderate/#${token}`;
      chosen = [];
      note = '';
      await load();
    } catch (err) {
      message = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }

  async function revoke(id: string) {
    busy = true;
    try {
      await client.rpc('revoke_moderator_link', { p_id: id });
      message = t('modlink_revoked');
      await load();
    } catch (err) {
      message = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

{#if on}
  <details class="moderator-links">
    <summary>{t('modlink_school_title')}</summary>
    <p class="muted">{t('modlink_school_about')}</p>
    {#if !makeOn}
      <p>{t('modlink_off')}</p>
    {:else if signed.length === 0}
      <p>{t('modlink_none_signed')}</p>
    {:else}
      <form
        onsubmit={(e) => {
          e.preventDefault();
          void make();
        }}
      >
        <label for="ml-layer">{t('modlink_layer')}</label>
        <select id="ml-layer" bind:value={layer}>
          {#each ['cluster', 'district', 'province'] as l (l)}
            <option value={l}>{t(`modlink_layer_${l}`)}</option>
          {/each}
        </select>
        <fieldset>
          <legend>{t('modlink_tasks')}</legend>
          {#each signed as x (x.allocation_id)}
            <label class="pick">
              <input type="checkbox" value={x.allocation_id} bind:group={chosen} />
              {x.class_name} · {x.title}
            </label>
          {/each}
        </fieldset>
        <label for="ml-days">{t('modlink_days')}</label>
        <input id="ml-days" type="number" min="1" max="30" bind:value={days} />
        <label for="ml-note">{t('modlink_note_school')}</label>
        <input id="ml-note" maxlength="200" bind:value={note} />
        <button class="button" type="submit" disabled={busy || chosen.length === 0}>
          {t('modlink_make')}
        </button>
      </form>
    {/if}
    {#if made}
      <p>{t('modlink_made')}</p>
      <p><code class="link">{made}</code></p>
      <button type="button" class="plain" onclick={() => navigator.clipboard?.writeText(made)}>
        {t('modlink_copy')}
      </button>
    {/if}
    {#if links.length > 0}
      <ul class="rows">
        {#each links as l (l.id)}
          <li>
            {t(`modlink_layer_${l.layer}`)} · {fill(t('modlink_line'), {
              n: l.tasks,
              date: l.expires_at.slice(0, 10),
              of: l.signed
            })}{l.note ? ` · ${l.note}` : ''}
            {#if l.revoked_at}
              · {t('modlink_revoked')}
            {:else}
              <button type="button" class="plain" disabled={busy} onclick={() => revoke(l.id)}>
                {t('modlink_revoke')}
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if message}<p role="status">{message}</p>{/if}
  </details>
{/if}

<style>
  .rows {
    list-style: none;
    padding: 0;
  }
  .rows li {
    border-block-start: 1px solid var(--color-border);
    padding-block: var(--space-1);
  }
  .pick {
    display: block;
  }
  .link {
    overflow-wrap: anywhere;
  }
  input:not([type='checkbox']),
  select {
    inline-size: 100%;
    font: inherit;
  }
</style>
