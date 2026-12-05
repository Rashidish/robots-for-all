<script lang="ts">
  // The district's page (assessment spec §5.11 step 4, FR-E4; ASM-3b): opened from the emailed
  // link (/district/#<token>), no account needed. Every school that asked this official, with its
  // choices; the official types their name and agrees or declines, or later withdraws.
  import { onMount } from 'svelte';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');
  const day = (iso: string | null) => (iso ?? '').slice(0, 10);

  interface Request {
    id: string;
    school: string;
    emis: string | null;
    province: string | null;
    scans: boolean;
    created_at: string;
    expires_at: string;
    decision: 'agreed' | null;
    decided_at: string | null;
    decided_name: string | null;
  }
  let token = '';
  let list = $state<Request[] | null>(null);
  let expired = $state(false);
  let name = $state('');
  let busy = $state(false);
  let message = $state('');

  async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const res = await fetch(`/db/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ p_token: token, ...args })
    });
    if (!res.ok) throw new Error(String(res.status));
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  }

  async function load() {
    try {
      list = await call<Request[]>('district_view', {});
    } catch {
      expired = true;
    }
  }

  onMount(() => {
    token = location.hash.slice(1);
    // The secret leaves the address bar (and the browser's history entry) straight away.
    history.replaceState(null, '', location.pathname);
    void load();
  });

  async function decide(id: string, decision: 'agree' | 'decline' | 'withdraw') {
    if (decision === 'withdraw' && !confirm(t('district_withdraw_confirm'))) return;
    busy = true;
    message = '';
    try {
      await call('district_decide', { p_request: id, p_decision: decision, p_name: name.trim() });
      await load();
      message = t('district_done');
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

{#if expired}
  <p>{t('district_expired')}</p>
{:else if list === null}
  <p>{t('district_loading')}</p>
{:else}
  <p><a href="/school-statement/">{t('district_read_statement')}</a></p>
  {#if list.length === 0}<p>{t('district_none')}</p>{/if}
  {#if list.length}
    <label for="district-name">{t('district_name')}</label>
    <input id="district-name" maxlength="80" autocomplete="name" bind:value={name} />
  {/if}
  {#each list as r (r.id)}
    <section>
      <h2>
        {fill(t('district_school'), {
          school: r.school,
          emis: r.emis ?? '',
          province: r.province ?? ''
        })}
      </h2>
      <ul>
        <li>{t('district_choice_ai')}</li>
        {#if r.scans}<li>{t('district_choice_scans')}</li>{/if}
      </ul>
      {#if r.decision === 'agreed'}
        <p>{fill(t('district_agreed'), { date: day(r.decided_at), name: r.decided_name ?? '' })}</p>
        <button
          type="button"
          class="plain danger"
          disabled={busy || name.trim().length < 3}
          onclick={() => decide(r.id, 'withdraw')}
        >
          {t('district_withdraw')}
        </button>
      {:else}
        <p>{fill(t('district_asked'), { date: day(r.created_at), expires: day(r.expires_at) })}</p>
        <p class="actions">
          <button
            type="button"
            class="button"
            disabled={busy || name.trim().length < 3}
            onclick={() => decide(r.id, 'agree')}
          >
            {t('district_agree')}
          </button>
          <button
            type="button"
            class="plain"
            disabled={busy || name.trim().length < 3}
            onclick={() => decide(r.id, 'decline')}
          >
            {t('district_decline')}
          </button>
        </p>
      {/if}
    </section>
  {/each}
{/if}
{#if message}<p role="status">{message}</p>{/if}

<style>
  input {
    inline-size: 100%;
  }
</style>
