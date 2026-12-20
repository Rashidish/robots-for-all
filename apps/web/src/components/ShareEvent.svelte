<script lang="ts">
  // Event builder EV-40: every event in the app links to its public page on our own site, and
  // shares it by WhatsApp, email or a copied link. The public page is /competitions/?c=<id>, which
  // anyone can open; the installed app opens these links itself (they are in its scope).
  interface Props {
    id: string;
    name: string;
    labels: Record<string, string>;
  }
  let { id, name, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  let copied = $state(false);
  const url = $derived(
    typeof location === 'undefined' ? '' : `${location.origin}/competitions/?c=${id}`
  );
  const text = $derived(`${name}: ${url}`);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      copied = false;
    }
  }
</script>

<p class="share" data-testid="event-share">
  <a href={`/competitions/?c=${id}`}>{t('comp_share_public')}</a> ·
  <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} rel="noopener noreferrer">
    {t('comp_share_whatsapp')}
  </a>
  ·
  <a href={`mailto:?subject=${encodeURIComponent(name)}&body=${encodeURIComponent(text)}`}>
    {t('comp_share_email')}
  </a>
  ·
  <button type="button" onclick={copy}>{t('comp_share_copy')}</button>
  {#if copied}<span role="status">{t('comp_share_copied')}</span>{/if}
</p>

<style>
  .share {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  button {
    min-height: 44px;
    min-width: 44px;
  }
</style>
