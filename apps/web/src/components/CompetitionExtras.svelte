<script lang="ts">
  // Competitions CPT-7 (spec §4.6, CP-32, CP-33): a competition's sponsor and prizes, beside its
  // leaderboard, each only while its site switch is on. The sponsor's logo is a picture kept on
  // our own domain; its link is marked as a sponsor's. Prizes go through the winners' school or
  // club: their teacher (or the school's or club's staff) confirms the hand-over here.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { bracketKey } from '../competitions/board';
  import { whoEnters } from '../competitions/entrant';
  import {
    groupPrizes,
    type Prize,
    prizeFor,
    type PrizeRow,
    VALUE_KEY,
    safeLink,
    safeLogo
  } from '../competitions/prizes';

  interface Props {
    id: string;
    labels: Record<string, string>;
    switches: { sponsors: boolean; prizes: boolean };
  }
  let { id, labels, switches }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Sponsor {
    name: string;
    message: string | null;
    link: string | null;
    logo: string | null;
  }
  let sponsor = $state<Sponsor | null>(null);
  let prizes = $state<Prize[]>([]);
  let error = $state('');
  let busy = $state(false);

  async function call<T>(fn: string): Promise<T | null> {
    const who = await whoEnters();
    const res = await fetch(`/db/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(who ? { authorization: `Bearer ${who.token}` } : {})
      },
      body: JSON.stringify({ p_id: id })
    }).catch(() => null);
    return res?.ok ? ((await res.json()) as T) : null;
  }
  async function load() {
    if (switches.sponsors) {
      const rows = await call<Sponsor[]>('competition_sponsor');
      sponsor = Array.isArray(rows) ? (rows[0] ?? null) : null;
    }
    if (switches.prizes) {
      const rows = await call<PrizeRow[]>('prizes_for');
      prizes = Array.isArray(rows) ? groupPrizes(rows) : [];
    }
  }
  onMount(() => void load());

  async function handOver(prize: string, bracket: string, winner: string) {
    busy = true;
    error = '';
    try {
      await browserClient().rpc('confirm_prize_handover', {
        p_prize: prize,
        p_bracket: bracket,
        p_winner: winner
      });
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }
  const forLabel = (p: Prize) => {
    const key = prizeFor(p);
    return key.startsWith('comp_') ? t(key) : key;
  };
  const link = $derived(safeLink(sponsor?.link ?? null));
  const logo = $derived(safeLogo(sponsor?.logo ?? null));
</script>

{#if sponsor}
  <aside class="sponsor" aria-label={t('comp_sponsor_label')}>
    {#if logo}<img src={logo} alt="" width="96" height="48" />{/if}
    <p>
      {t('comp_sponsor_by')}
      {#if link}
        <a href={link} rel="sponsored noopener noreferrer" target="_blank">{sponsor.name}</a>
      {:else}
        <strong>{sponsor.name}</strong>
      {/if}
      {#if sponsor.message}<br /><small>{sponsor.message}</small>{/if}
    </p>
  </aside>
{/if}

{#if prizes.length > 0}
  <section class="prizes" aria-label={t('comp_prizes_title')}>
    <h4>{t('comp_prizes_title')}</h4>
    <ul role="list">
      {#each prizes as p (p.id)}
        <li>
          <strong>{forLabel(p)}</strong>: {p.what}
          <small>({t(VALUE_KEY[p.value])} · {t('comp_prize_from')} {p.provided_by})</small>
          {#if p.winners.length > 0}
            <ul role="list">
              {#each p.winners as w (`${w.bracket}-${w.winner}`)}
                <li>
                  {w.winner} <small>({t(bracketKey(w.bracket))})</small>:
                  {w.handed_over_at ? t('comp_prize_handed') : t('comp_prize_waiting')}
                  {#if w.mine && !w.handed_over_at}
                    <button
                      type="button"
                      disabled={busy}
                      onclick={() => void handOver(p.id, w.bracket, w.winner)}
                    >
                      {t('comp_prize_confirm')}
                    </button>
                  {/if}
                </li>
              {/each}
            </ul>
          {/if}
        </li>
      {/each}
    </ul>
    <p class="muted">{t('comp_prize_through')}</p>
    {#if error}<p role="alert" class="error">{error}</p>{/if}
  </section>
{/if}

<style>
  .sponsor {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2);
    margin-block: var(--space-2);
  }
  .sponsor img {
    object-fit: contain;
    flex: none;
  }
  .sponsor p {
    margin: 0;
  }
</style>
