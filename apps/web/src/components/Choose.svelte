<script lang="ts">
  // Foundations FO-45d (migration 0194): the email's one-time link, /choose/#<secret>. The secret
  // after # never reaches a server log. The link can only keep the profile; deleting needs the
  // parent to sign in, so the portfolio is offered first and a forwarded link can't delete.
  import { onMount } from 'svelte';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let token = '';
  let step = $state<'loading' | 'ask' | 'kept' | 'gone'>('loading');
  let about = $state<{ nickname: string; foundation_name: string; decide_by: string } | null>(null);
  let busy = $state(false);

  const call = async <T,>(fn: string): Promise<T> => {
    const res = await fetch(`/db/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ p_token: token })
    });
    if (!res.ok) throw new Error(fn);
    return (await res.json()) as T;
  };

  onMount(async () => {
    token = location.hash.slice(1);
    history.replaceState(null, '', location.pathname);
    if (!/^[0-9a-f]{64}$/.test(token)) {
      step = 'gone';
      return;
    }
    try {
      const [row] = await call<{ nickname: string; foundation_name: string; decide_by: string }[]>(
        'foundation_exit_by_token'
      );
      about = row ?? null;
      step = row ? 'ask' : 'gone';
    } catch {
      step = 'gone';
    }
  });

  async function keep() {
    busy = true;
    try {
      step = (await call<boolean>('keep_foundation_exit_by_token')) ? 'kept' : 'gone';
    } catch {
      step = 'gone';
    } finally {
      busy = false;
    }
  }
</script>

{#if step === 'loading'}
  <p>{t('choose_loading')}</p>
{:else if step === 'ask' && about}
  <p>{t('choose_intro').replace('{n}', about.foundation_name)}</p>
  <p>{t('choose_by').replace('{date}', new Date(about.decide_by).toLocaleDateString())}</p>
  <button class="button" type="button" disabled={busy} onclick={keep}>
    {t('choose_keep').replace('{n}', about.nickname)}
  </button>
  <p>{t('choose_delete_note')}</p>
  <p><a href="/account/">{t('choose_account')}</a></p>
{:else if step === 'kept'}
  <p role="status">{t('choose_kept')}</p>
  <p><a href="/account/">{t('choose_account')}</a></p>
{:else}
  <p role="alert">{t('choose_gone')}</p>
  <p><a href="/account/">{t('choose_account')}</a></p>
{/if}
