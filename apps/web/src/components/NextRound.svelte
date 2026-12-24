<script lang="ts">
  // Event builder EV-90 (EV-SF-d1; migration 0436): levels that feed the next one on
  // /competitions/next-round/. With ?c=<id>, for the event's organiser: the code for the next
  // round's organiser, or the next round this event feeds; the earlier rounds that feed it, who
  // goes through, and the invitations. Without: a teacher's invitations to a next round, accepted
  // or declined. The database checks every step.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    MEDAL_BANDS,
    NEXT_ROUND_LIMITS,
    type MyRoundInvite,
    roundCode,
    ruleFrom,
    type Rounds
  } from '../competitions/next-round';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let id = $state('');
  let signedIn = $state(false);
  let rounds = $state<Rounds | null>(null);
  let mine = $state<MyRoundInvite[]>([]);
  let code = $state('');
  let by = $state('band');
  let band = $state('silver');
  let top = $state<number | string>(3);
  let names = $state<Record<string, string>>({});
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let loaded = $state(false);

  const bandName = (kind: string | null) => (kind ? t(`comp_exh_band_${kind}`) : '');
  const when = (iso: string) => new Date(iso).toLocaleDateString();

  async function load() {
    if (id) {
      rounds = await client.rpc<Rounds | null>('event_rounds', { p_comp: id });
      if (!rounds) error = t('comp_nr_not_yours');
      else if (rounds.rule) {
        by = rounds.rule.by;
        if (rounds.rule.by === 'band') band = rounds.rule.band;
        else top = rounds.rule.n;
      }
    } else {
      mine = (await client.rpc<MyRoundInvite[] | null>('my_next_round_invites')) ?? [];
    }
    loaded = true;
  }

  async function run(fn: () => Promise<unknown>, done: string) {
    busy = true;
    error = '';
    message = '';
    try {
      await fn();
      message = done;
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  const makeCode = () =>
    run(() => client.rpc<string>('make_next_round_code', { p_comp: id }), t('comp_nr_code_made'));
  const unlink = (link: string) =>
    run(() => client.rpc('unlink_next_round', { p_link: link }), t('comp_nr_unlinked'));
  const invite = () =>
    run(() => client.rpc<number>('invite_next_round', { p_comp: id }), t('comp_nr_invited'));

  function link(e: SubmitEvent) {
    e.preventDefault();
    const c = roundCode(code);
    if (!c) {
      error = t('comp_nr_code_bad');
      return;
    }
    void run(
      () => client.rpc('link_next_round', { p_comp: id, p_code: c }),
      t('comp_nr_linked')
    ).then(() => {
      if (!error) code = '';
    });
  }

  function saveRule(e: SubmitEvent) {
    e.preventDefault();
    const rule = ruleFrom(by, band, top);
    if (!rule) {
      error = t('comp_nr_rule_bad');
      return;
    }
    void run(
      () => client.rpc('save_next_round_rule', { p_comp: id, p_rule: rule }),
      t('comp_nr_rule_saved')
    );
  }

  const answer = (i: MyRoundInvite, yes: boolean) =>
    run(
      () =>
        client.rpc('answer_next_round', {
          p_invite: i.id,
          p_yes: yes,
          p_name: yes ? (names[i.id] ?? '').trim() || null : null
        }),
      yes ? t('comp_nr_accepted') : t('comp_nr_declined')
    );

  onMount(async () => {
    id = new URLSearchParams(location.search).get('c') ?? '';
    const session = await client.session().catch(() => null);
    signedIn = session !== null;
    if (!signedIn) return;
    try {
      await load();
    } catch {
      error = t('comp_event_need_connection');
    }
  });
</script>

{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if message}<p class="notice" role="status">{message}</p>{/if}

{#if !signedIn}
  <p>{t('comp_nr_sign_in')}</p>
{:else if id && rounds}
  {#if !rounds.on}
    <p class="notice">{t('comp_nr_off')}</p>
  {:else if !rounds.verified}
    <p class="notice">{t('comp_nr_unverified')}</p>
  {:else}
    <section class="card" aria-labelledby="nr-next">
      <h2 id="nr-next">{t('comp_nr_next_title')}</h2>
      {#if rounds.next}
        <p>
          {t('comp_nr_feeds')} <strong>{rounds.next.name}</strong>{rounds.next.organisation
            ? ` (${rounds.next.organisation})`
            : ''}
        </p>
        <button
          type="button"
          class="secondary"
          disabled={busy}
          onclick={() => rounds?.next && unlink(rounds.next.link)}
        >
          {t('comp_nr_unlink')}
        </button>
      {:else if rounds.code}
        <p>
          {t('comp_nr_code_waiting')}
          <strong class="code" data-testid="nr-code">{rounds.code}</strong>
        </p>
        <p class="muted">{t('comp_nr_code_hint')}</p>
      {:else}
        <p>{t('comp_nr_next_intro')}</p>
        <button type="button" disabled={busy} onclick={makeCode}>{t('comp_nr_make_code')}</button>
      {/if}
    </section>

    <section class="card" aria-labelledby="nr-from">
      <h2 id="nr-from">{t('comp_nr_from_title')}</h2>
      {#if rounds.from.length}
        <ul class="plain">
          {#each rounds.from as f (f.link)}
            <li>
              <strong>{f.name}</strong>{f.organisation ? ` (${f.organisation})` : ''} ·
              {f.published ? t('comp_nr_published') : t('comp_nr_not_published')}
              <button
                type="button"
                class="secondary"
                disabled={busy}
                onclick={() => unlink(f.link)}
              >
                {t('comp_nr_unlink')}
              </button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted">{t('comp_nr_from_none')}</p>
      {/if}
      <form onsubmit={link}>
        <label>
          {t('comp_nr_code_label')}
          <input
            bind:value={code}
            autocomplete="off"
            autocapitalize="characters"
            maxlength="12"
            inputmode="text"
          />
        </label>
        <button type="submit" disabled={busy}>{t('comp_nr_link_button')}</button>
      </form>
    </section>

    {#if rounds.from.length}
      <section class="card" aria-labelledby="nr-rule">
        <h2 id="nr-rule">{t('comp_nr_rule_title')}</h2>
        <form onsubmit={saveRule}>
          <fieldset>
            <legend>{t('comp_nr_rule_legend')}</legend>
            <label>
              <input type="radio" bind:group={by} value="band" />
              {t('comp_nr_by_band')}
            </label>
            {#if by === 'band'}
              <label>
                {t('comp_nr_band_label')}
                <select bind:value={band}>
                  {#each MEDAL_BANDS as b (b)}<option value={b}>{bandName(b)}</option>{/each}
                </select>
              </label>
            {/if}
            <label><input type="radio" bind:group={by} value="top" /> {t('comp_nr_by_top')}</label>
            {#if by === 'top'}
              <label>
                {t('comp_nr_top_label')}
                <input
                  type="number"
                  bind:value={top}
                  min={NEXT_ROUND_LIMITS.topMin}
                  max={NEXT_ROUND_LIMITS.topMax}
                  inputmode="numeric"
                />
              </label>
            {/if}
          </fieldset>
          <button type="submit" disabled={busy}>{t('comp_nr_rule_save')}</button>
        </form>
        {#if rounds.rule}
          <p>{t('comp_nr_invite_intro')}</p>
          <button type="button" disabled={busy} onclick={invite}>{t('comp_nr_invite')}</button>
        {/if}
      </section>

      <section class="card" aria-labelledby="nr-invites">
        <h2 id="nr-invites">{t('comp_nr_invites_title')}</h2>
        {#if rounds.invites.length}
          <ul class="plain" data-testid="nr-invites">
            {#each rounds.invites as i (i.id)}
              <li>
                <strong>{i.name}</strong>
                {#if i.school}· {i.school}{/if}
                {#if i.category}· {t('comp_nr_category')} {i.category}{/if}
                {#if i.band}· {bandName(i.band)}{/if}
                {#if i.place !== null}· {t('comp_nr_place')} {i.place}{/if}
                · {t(`comp_nr_status_${i.status}`)}
              </li>
            {/each}
          </ul>
        {:else}
          <p class="muted">{t('comp_nr_invites_none')}</p>
        {/if}
      </section>
    {/if}
  {/if}
{:else if !id && loaded}
  <section class="card" aria-labelledby="nr-mine">
    <h2 id="nr-mine">{t('comp_nr_mine_title')}</h2>
    {#if mine.length}
      <ul class="plain" data-testid="nr-mine">
        {#each mine as i (i.id)}
          <li class="card">
            <h3>{i.name}</h3>
            <p>
              {t('comp_nr_mine_from')} <strong>{i.from}</strong> →
              <strong>{i.event_name}</strong>{i.organisation ? ` (${i.organisation})` : ''}
            </p>
            <p class="muted">
              {i.class}{i.band ? ` · ${bandName(i.band)}` : ''} · {t('comp_nr_members')}
              {i.members} · {t('comp_nr_closes')}
              {when(i.closes_at)}
            </p>
            {#if i.status === 'invited'}
              <label>
                {t('comp_nr_team_name')}
                <input
                  bind:value={names[i.id]}
                  placeholder={i.team ?? ''}
                  maxlength="30"
                  autocomplete="off"
                />
              </label>
              <p class="muted">{t('comp_nr_accept_hint')}</p>
              <button
                type="button"
                disabled={busy || i.members === 0}
                onclick={() => answer(i, true)}
              >
                {t('comp_nr_accept')}
              </button>
              <button
                type="button"
                class="secondary"
                disabled={busy}
                onclick={() => answer(i, false)}
              >
                {t('comp_nr_decline')}
              </button>
            {:else}
              <p><strong>{t(`comp_nr_status_${i.status}`)}</strong></p>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">{t('comp_nr_mine_none')}</p>
    {/if}
  </section>
{/if}
