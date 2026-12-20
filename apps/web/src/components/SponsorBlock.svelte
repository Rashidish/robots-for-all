<script lang="ts">
  // The sponsor slot (The Build TB-22, newsletter NL-11): one bordered block after an adult
  // edition's content, behind the owner's switch. A small label, the sponsor's logo (at most
  // 120 × 40, from our own site), one line, and a plain link: no tracking parameters and no
  // referrer. Never in the learners' or child edition.
  import { safeHref, sponsorLogo, type NewsBlock } from '../news/news';

  interface Props {
    block: NewsBlock;
    /** "This issue is supported by" */
    label: string;
  }
  let { block, label }: Props = $props();
  const href = $derived(safeHref(block.href, false));
  const logo = $derived(sponsorLogo(block.logo));
</script>

<aside class="sponsor-block" aria-label={label}>
  <p class="label">{label}</p>
  <p class="line">
    {#if logo}<img src={logo} alt="" width="120" height="40" />{/if}
    {#if href}<a {href} rel="noreferrer">{block.text}</a>{:else}<span>{block.text}</span>{/if}
  </p>
</aside>

<style>
  .sponsor-block {
    margin-block: var(--space-4, 1rem);
    padding: var(--space-2, 0.5rem) var(--space-3, 0.75rem);
    border: 1px solid var(--color-border);
    border-radius: 4px;
    break-inside: avoid;
  }
  .label {
    margin: 0;
    font-size: 0.75rem;
    color: var(--color-muted);
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2, 0.5rem);
    margin: var(--space-1, 0.25rem) 0 0;
  }
  img {
    inline-size: auto;
    block-size: auto;
    max-inline-size: 120px;
    max-block-size: 40px;
    object-fit: contain;
    /* A logo made for white paper stays readable at night (hand-off §3d). */
    background: #ffffff; /* real colour: the logo's white tile */
    padding: 2px;
    border-radius: 2px;
  }
</style>
