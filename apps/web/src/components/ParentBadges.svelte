<script lang="ts">
  // Parent badges (parent engagement PE-18, PE-18a; migration 0067): the four badges, what each
  // still needs, the Showcase questions, and sharing a badge on a public page with the name the
  // parent types (or none). Earned on trust: the parent ticks Home builder and Showcase supporter.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import {
    PARENT_BADGES,
    type ParentBadgeId,
    type ParentBadges,
    sharedBadgeLink
  } from '../account/parent';
  import { saveFile } from '../account/download';
  import { badgeSwitchOn } from '../account/badge-switches';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    lang: string;
  }
  let { client, labels, lang }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const name = (id: string) => t(`badge_${id.replace(/-/g, '_')}_name`);

  let data = $state<ParentBadges | null>(null);
  let busy = $state(false);
  let error = $state('');
  let thanks = $state(false);
  let went = $state<boolean | null>(null);
  let sharing = $state<ParentBadgeId | null>(null);
  let shareName = $state('');
  let copied = $state('');
  // PE-19: a certificate with the name typed now; never stored (the certificate service forgets it).
  let printing = $state<ParentBadgeId | null>(null);
  let printName = $state('');
  let printed = $state('');

  const earned = (id: ParentBadgeId) => data?.badges?.find((b) => b.badge_id === id) ?? null;
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === 'en' ? 'en-ZA' : lang, {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  const origin = typeof location === 'undefined' ? '' : location.origin;
  // MOD-g4g: sharing on a public page is a sub-switch (site switch badge_sharing); off, the Share
  // button and shared links go, and nothing is deleted.
  const sharingOn = badgeSwitchOn('badge-sharing');
  // MOD-g4aa: parent badges are a sub-switch (site switch parent_badges); off, no new badge is
  // awarded, so only badges already earned are listed (still printable), with a plain note.
  const badgesOn = badgeSwitchOn('parent-badges');
  const shown = $derived(PARENT_BADGES.filter((id) => badgesOn || earned(id) !== null));

  async function load() {
    try {
      data = await client.rpc<ParentBadges>('my_parent_badges');
    } catch {
      data = null;
    }
  }
  onMount(load);

  async function act(fn: string, args: Record<string, unknown>) {
    busy = true;
    error = '';
    try {
      await client.rpc(fn, args);
      await load();
      return true;
    } catch {
      error = t('parent_error');
      return false;
    } finally {
      busy = false;
    }
  }
  async function answerShowcase(enjoyed: boolean | null) {
    if (went === null) return;
    if (await act('parent_showcase', { p_went: went, p_enjoyed: went ? enjoyed : null })) {
      thanks = true;
      went = null;
    }
  }
  async function share(id: ParentBadgeId) {
    if (await act('parent_badge_share', { p_badge: id, p_name: shareName.trim() || null })) {
      sharing = null;
    }
  }
  async function print(id: ParentBadgeId) {
    busy = true;
    error = '';
    try {
      const pdf = await client.certPdf('parent-badge', {
        badge: id,
        name: printName.trim(),
        language: lang
      });
      saveFile(pdf, `certificate-${id}.pdf`);
      printed = id;
      printing = null;
      printName = '';
    } catch {
      error = t('parent_badge_print_error');
    } finally {
      busy = false;
    }
  }
  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      copied = link;
    } catch {
      copied = '';
    }
  }
</script>

{#if data?.is_parent}
  <section class="badges" aria-labelledby="parent-badges-title">
    <h2 id="parent-badges-title">{t('parent_badges_title')}</h2>
    {#if badgesOn}
      <p>{t('parent_badges_intro')}</p>
    {:else}
      <p data-testid="parent-badges-off">{t('parent_badges_off')}</p>
    {/if}
    <ul>
      {#each shown as id (id)}
        {@const got = earned(id)}
        <li class:got>
          <img
            src={`/badges/${id}.svg`}
            alt=""
            width="64"
            height="77"
            class:faded={!got}
            loading="lazy"
          />
          <div>
            <h3>{name(id)}</h3>
            {#if got}
              <p class="muted">{t('parent_badge_earned')} {date(got.awarded_at)}</p>
              {#if printing === id}
                <form
                  onsubmit={(e) => {
                    e.preventDefault();
                    void print(id);
                  }}
                >
                  <label for={`print-${id}`}>{t('parent_badge_print_name')}</label>
                  <input
                    id={`print-${id}`}
                    maxlength="60"
                    required
                    autocomplete="name"
                    bind:value={printName}
                  />
                  <button type="submit" class="small" disabled={busy}>
                    {t('parent_badge_print_save')}
                  </button>
                </form>
              {:else}
                <button type="button" class="small" onclick={() => (printing = id)}>
                  {t('parent_badge_print')}
                </button>
              {/if}
              {#if printed === id}<p role="status">{t('parent_badge_printed')}</p>{/if}
              {#if !sharingOn}
                {#if got.share_code}<p class="muted">{t('parent_badge_sharing_off')}</p>{/if}
              {:else if got.share_code}
                {@const link = sharedBadgeLink(origin, got.share_code)}
                <p>{t('parent_badge_shared')}</p>
                <p class="link"><a href={link}>{link}</a></p>
                <div class="row">
                  <button type="button" class="small" onclick={() => copy(link)}>
                    {t('parent_badge_copy')}
                  </button>
                  <button
                    type="button"
                    class="small"
                    disabled={busy}
                    onclick={() => act('parent_badge_unshare', { p_badge: id })}
                  >
                    {t('parent_badge_unshare')}
                  </button>
                </div>
                {#if copied === link}<p role="status">{t('parent_badge_copied')}</p>{/if}
              {:else if sharing === id}
                <form
                  onsubmit={(e) => {
                    e.preventDefault();
                    void share(id);
                  }}
                >
                  <label for={`share-${id}`}>{t('parent_badge_share_name')}</label>
                  <input id={`share-${id}`} maxlength="60" bind:value={shareName} />
                  <p class="muted">{t('parent_badge_share_about')}</p>
                  <button type="submit" class="small" disabled={busy}>
                    {t('parent_badge_share')}
                  </button>
                </form>
              {:else}
                <button
                  type="button"
                  class="small"
                  onclick={() => {
                    sharing = id;
                    shareName = '';
                  }}
                >
                  {t('parent_badge_share')}
                </button>
              {/if}
            {:else}
              <p class="muted">{t('parent_badge_not_yet')}</p>
              {#if id === 'curious-parent'}
                <p>{t('parent_badge_curious_how')} {Math.min(data.did_it ?? 0, 4)} / 4</p>
              {:else if id === 'home-builder'}
                <p>{t('parent_badge_home_how')}</p>
              {:else if id === 'steady-supporter'}
                <p>{t('parent_badge_steady_how')}</p>
              {:else if id === 'family-lookout'}
                <p>
                  <a href="/home/p2-lockbox-01/">{t('parent_badge_lookout_how')}</a>
                </p>
              {:else if id === 'showcase-supporter'}
                <fieldset>
                  <legend>{t('parent_showcase_went')}</legend>
                  <div class="row">
                    <button
                      type="button"
                      class="small"
                      aria-pressed={went === true}
                      disabled={busy}
                      onclick={() => (went = true)}
                    >
                      {t('parent_yes')}
                    </button>
                    <button
                      type="button"
                      class="small"
                      aria-pressed={went === false}
                      disabled={busy}
                      onclick={() => {
                        went = false;
                        void answerShowcase(null);
                      }}
                    >
                      {t('parent_no')}
                    </button>
                  </div>
                </fieldset>
                {#if went === true}
                  <fieldset>
                    <legend>{t('parent_showcase_enjoyed')}</legend>
                    <div class="row">
                      <button
                        type="button"
                        class="small"
                        disabled={busy}
                        onclick={() => answerShowcase(true)}
                      >
                        {t('parent_yes')}
                      </button>
                      <button
                        type="button"
                        class="small"
                        disabled={busy}
                        onclick={() => answerShowcase(false)}
                      >
                        {t('parent_no')}
                      </button>
                    </div>
                  </fieldset>
                {/if}
                {#if thanks}<p role="status">{t('parent_showcase_thanks')}</p>{/if}
              {/if}
            {/if}
          </div>
        </li>
      {/each}
    </ul>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
{/if}

<style>
  ul {
    list-style: none;
    padding: 0;
    display: grid;
    gap: var(--space-3);
  }
  li {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
  }
  li img {
    flex: none;
  }
  .faded {
    opacity: 0.35;
    filter: grayscale(1);
  }
  h3 {
    margin: 0;
    font-size: 1.1rem;
  }
  li p {
    margin: 0.25rem 0;
  }
  .link {
    overflow-wrap: anywhere;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: var(--space-2) 0 0;
  }
  legend {
    padding: 0;
    margin-bottom: var(--space-1, 0.25rem);
  }
  input {
    display: block;
    width: 100%;
    max-width: 20rem;
    font: inherit;
    min-height: 44px;
    margin: var(--space-1, 0.25rem) 0;
  }
  .small {
    font: inherit;
    min-height: 44px;
    padding: 0.4rem 0.9rem;
    border: 2px solid var(--color-accent);
    border-radius: var(--radius);
    background: var(--color-surface);
    color: var(--color-text);
    cursor: pointer;
  }
  .small[aria-pressed='true'] {
    background: var(--color-accent);
    color: var(--color-on-accent);
  }
  .error {
    color: var(--color-error);
  }
</style>
