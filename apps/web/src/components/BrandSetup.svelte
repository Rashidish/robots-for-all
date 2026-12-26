<script lang="ts">
  // Event builder EV-26: the organiser's branding pack for an event whose template has the branding
  // block: its logo, an outside body's name and logo, and one colour that must read on white
  // (WCAG AA, checked here and by the database). Shown only when the template has branding.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import {
    type Branding,
    contrastOnWhite,
    logoProblem,
    logoUrl,
    readableOnWhite
  } from '../competitions/branding';
  import EventBrand from './EventBrand.svelte';
  import { featureOn } from '../site';
  // Modules MOD-g4as: the panel goes while outside organisations' branding is switched off (the
  // database refuses it too, and gives no pack).
  const brandingOn = featureOn('event_branding') || __RFA_SHOW_DRAFTS__;

  interface Props {
    id: string;
    labels: Record<string, string>;
    client: AccountClient;
  }
  let { id, labels, client }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let pack = $state<Branding | null>(null);
  let organiserLogo = $state<string | null>(null);
  let outsideLogo = $state<string | null>(null);
  let outsideName = $state('');
  let colour = $state('');
  const EXAMPLE = '#00594f'; // real colour: an example in the empty box
  let busy = $state(false);
  let error = $state('');
  let message = $state('');

  async function load() {
    if (!brandingOn) return;
    pack = await client
      .rpc<Branding | null>('competition_branding_of', { p_id: id })
      .catch(() => null);
    if (pack) {
      organiserLogo = pack.organiser_logo;
      outsideLogo = pack.outside_logo;
      outsideName = pack.outside_name ?? '';
      colour = pack.colour ?? '';
    }
  }
  onMount(() => void load());

  const ratio = $derived(colour ? contrastOnWhite(colour) : 0);
  const colourOk = $derived(colour === '' || readableOnWhite(colour));
  const preview = $derived<Branding | null>(
    pack
      ? {
          ...pack,
          organiser_logo: organiserLogo,
          outside_logo: outsideLogo,
          outside_name: outsideName.trim() || null,
          colour: colour && colourOk ? colour : null
        }
      : null
  );

  async function pick(e: Event, set: (v: string | null) => void) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    error = '';
    if (!file) return;
    const problem = logoProblem(file);
    if (problem) {
      error = t(`comp_brand_logo_${problem}`);
      input.value = '';
      return;
    }
    set(await logoUrl(file));
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    message = '';
    try {
      await client.rpc('set_competition_branding', {
        p_id: id,
        p_organiser_logo: organiserLogo,
        p_outside_name: outsideName.trim() || null,
        p_outside_logo: outsideLogo,
        p_colour: colour || null
      });
      message = t('comp_brand_saved');
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }
</script>

{#if brandingOn && pack?.can_edit}
  <details>
    <summary>{t('comp_brand_title')}</summary>
    <p class="muted">{t('comp_brand_about')}</p>
    {#if preview}<EventBrand branding={preview} {labels} />{/if}
    <form onsubmit={save}>
      <label>
        {t('comp_brand_organiser_logo')}
        <input
          type="file"
          accept="image/png,image/svg+xml"
          onchange={(e) => pick(e, (v) => (organiserLogo = v))}
        />
      </label>
      {#if organiserLogo}
        <button type="button" onclick={() => (organiserLogo = null)}>
          {t('comp_brand_remove_logo')}
        </button>
      {/if}
      <label>
        {t('comp_brand_outside_name')}
        <input bind:value={outsideName} maxlength="80" />
      </label>
      <label>
        {t('comp_brand_outside_logo')}
        <input
          type="file"
          accept="image/png,image/svg+xml"
          onchange={(e) => pick(e, (v) => (outsideLogo = v))}
        />
      </label>
      {#if outsideLogo}
        <button type="button" onclick={() => (outsideLogo = null)}>
          {t('comp_brand_remove_logo')}
        </button>
      {/if}
      <label>
        {t('comp_brand_colour')}
        <input bind:value={colour} placeholder={EXAMPLE} maxlength="7" />
      </label>
      {#if colour && !colourOk}
        <p class="error">{t('comp_brand_colour_light')} ({ratio.toFixed(1)} : 1)</p>
      {/if}
      <p class="muted">{t('comp_brand_logo_rules')}</p>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      {#if message}<p role="status">{message}</p>{/if}
      <button type="submit" disabled={busy || !colourOk}>{t('comp_brand_save')}</button>
    </form>
  </details>
{/if}

<style>
  form {
    display: grid;
    gap: var(--space-2);
  }
  label {
    display: grid;
    gap: 0.25rem;
    min-width: 0;
  }
  input {
    font: inherit;
    min-height: 44px;
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
  }
  button {
    min-height: 44px;
    justify-self: start;
  }
</style>
