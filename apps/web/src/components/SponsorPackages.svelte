<script lang="ts">
  // Event builder EV-58 (EV-k3h; migration 0303): an official event's sponsor packages on
  // /competitions/sponsors/?c=<id>. Anyone who may see the event sees each package with its
  // sponsors (signed out too); the organiser makes packages and puts sponsors from the back
  // office's list in them. Asking prices show to the organiser only. The database checks it all.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { safeLink, safeLogo } from '../competitions/prizes';
  import {
    emptyPackageForm,
    formFromPackage,
    freeSponsors,
    type PackageForm,
    packagePayload,
    packageProblems,
    placesLeft,
    type SponsorPackage,
    type SponsorPackages
  } from '../competitions/sponsor-packages';
  import { rand } from '../competitions/tickets';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let id = $state('');
  let data = $state<SponsorPackages | null>(null);
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let form = $state<PackageForm>(emptyPackageForm());
  let problems = $state<string[]>([]);
  let adding = $state<Record<string, string>>({});

  const free = $derived(data ? freeSponsors(data) : []);

  async function load() {
    try {
      const session = await client.session().catch(() => null);
      if (session) {
        data = await client.rpc<SponsorPackages | null>('event_sponsor_packages', { p_comp: id });
      } else {
        const r = await fetch('/db/rest/v1/rpc/event_sponsor_packages', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ p_comp: id })
        });
        data = r.ok ? ((await r.json()) as SponsorPackages | null) : null;
      }
      if (!data) error = t('comp_spk_none');
    } catch {
      error = t('comp_event_need_connection');
    }
  }

  async function run(fn: () => Promise<unknown>, done: string) {
    busy = true;
    error = '';
    message = '';
    try {
      await fn();
      message = done;
      await load();
      return true;
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
      return false;
    } finally {
      busy = false;
    }
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    problems = packageProblems(form);
    if (problems.length) return;
    const ok = await run(
      () =>
        client.rpc('save_sponsor_package', { p_comp: id, p_id: form.id, p: packagePayload(form) }),
      t('comp_spk_saved')
    );
    if (ok) form = emptyPackageForm();
  }

  const remove = (p: SponsorPackage) =>
    run(() => client.rpc('delete_sponsor_package', { p_id: p.id }), t('comp_spk_deleted'));

  const put = (p: SponsorPackage) => {
    const sponsor = adding[p.id];
    if (!sponsor) return;
    void run(
      () => client.rpc('set_package_sponsor', { p_package: p.id, p_sponsor: sponsor, p_on: true }),
      t('comp_spk_sponsor_added')
    );
  };
  const takeOut = (p: SponsorPackage, sponsor: string) =>
    run(
      () => client.rpc('set_package_sponsor', { p_package: p.id, p_sponsor: sponsor, p_on: false }),
      t('comp_spk_sponsor_removed')
    );

  onMount(() => {
    const asked = new URLSearchParams(window.location.search).get('c') ?? '';
    if (!/^[0-9a-f-]{36}$/.test(asked)) {
      error = t('comp_spk_no_event');
      return;
    }
    id = asked;
    void load();
  });
</script>

<div class="packages">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if data}
    <h2>{data.name}</h2>
    {#if !data.packages.length && !data.can_edit}
      <p class="muted">{t('comp_spk_empty')}</p>
    {/if}
    <ul class="plain list" data-testid="spk-list">
      {#each data.packages as p (p.id)}
        <li class="card">
          <h3>{p.name}</h3>
          {#if p.benefits.length}
            <ul>
              {#each p.benefits as b (b)}<li>{b}</li>{/each}
            </ul>
          {/if}
          {#if data.can_edit}
            <p class="muted">
              {t('comp_spk_places_left')}: {placesLeft(p)}{#if p.price_cents !== null}
                · {t('comp_spk_price_own')}: {rand(p.price_cents)}{/if}
            </p>
          {/if}
          <ul class="plain sponsors">
            {#each p.sponsors as s (s.id ?? s.name)}
              {@const link = safeLink(s.link)}
              {@const logo = safeLogo(s.logo)}
              <li class="sponsor">
                {#if logo}<img src={logo} alt="" width="96" height="48" />{/if}
                <p>
                  {#if link}
                    <a href={link} rel="sponsored noopener noreferrer" target="_blank">{s.name}</a>
                  {:else}
                    <strong>{s.name}</strong>
                  {/if}
                  {#if s.message}<br /><small>{s.message}</small>{/if}
                </p>
                {#if data.can_edit && s.id}
                  {@const sid = s.id}
                  <button type="button" disabled={busy} onclick={() => takeOut(p, sid)}>
                    {t('comp_spk_take_out')} ({s.name})
                  </button>
                {/if}
              </li>
            {/each}
          </ul>
          {#if data.can_edit}
            <div class="actions">
              {#if placesLeft(p) > 0 && free.length}
                <label class="field">
                  <span>{t('comp_spk_add_sponsor')} ({p.name})</span>
                  <select bind:value={adding[p.id]}>
                    <option value="">—</option>
                    {#each free as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
                  </select>
                </label>
                <button type="button" disabled={busy || !adding[p.id]} onclick={() => put(p)}>
                  {t('comp_spk_put_in')}
                </button>
              {/if}
              <button
                type="button"
                disabled={busy}
                onclick={() => {
                  form = formFromPackage(p);
                  problems = [];
                }}
              >
                {t('comp_spk_change')} ({p.name})
              </button>
              <button type="button" disabled={busy} onclick={() => remove(p)}>
                {t('comp_spk_delete')} ({p.name})
              </button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>

    {#if data.can_edit}
      <form class="card" onsubmit={save} aria-labelledby="spk-form-title" data-testid="spk-form">
        <h3 id="spk-form-title">{form.id ? t('comp_spk_form_change') : t('comp_spk_form_add')}</h3>
        <p class="muted">{t('comp_spk_form_note')}</p>
        <label class="field">
          <span>{t('comp_spk_name')}</span>
          <input bind:value={form.name} maxlength="40" />
        </label>
        <label class="field">
          <span>{t('comp_spk_benefits')}</span>
          <textarea bind:value={form.benefits} rows="4"></textarea>
        </label>
        <label class="field">
          <span>{t('comp_spk_places')}</span>
          <input bind:value={form.places} inputmode="numeric" />
        </label>
        <label class="field">
          <span>{t('comp_spk_price')}</span>
          <input bind:value={form.price} inputmode="decimal" />
        </label>
        <label class="field">
          <span>{t('comp_spk_rank')}</span>
          <input bind:value={form.rank} inputmode="numeric" />
        </label>
        {#each problems as p (p)}<p class="error">{t(p)}</p>{/each}
        <div class="actions">
          <button type="submit" disabled={busy}>{t('comp_spk_save')}</button>
          {#if form.id}
            <button type="button" onclick={() => (form = emptyPackageForm())}>
              {t('comp_spk_new')}
            </button>
          {/if}
        </div>
      </form>
    {/if}
  {/if}
</div>

<style>
  .plain {
    padding: 0;
    list-style: none;
  }
  .list {
    display: grid;
    gap: var(--space-2);
  }
  .list h3 {
    margin-block: 0 0.25rem;
  }
  .sponsor {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
    margin-block: var(--space-2);
  }
  .sponsor img {
    object-fit: contain;
    flex: none;
  }
  .sponsor p {
    margin: 0;
  }
  .field {
    display: grid;
    gap: 0.25rem;
    margin-block: var(--space-2);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: end;
    margin-block: var(--space-2);
  }
  input,
  select,
  textarea,
  button {
    min-height: 44px;
    max-width: 100%;
    box-sizing: border-box;
  }
  .field input,
  .field textarea,
  select {
    width: 100%;
  }
</style>
