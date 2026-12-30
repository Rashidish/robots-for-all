<script lang="ts">
  // The badge poster (badge wall spec BW-4): every badge earned with its date under a title with
  // the nickname only; drawn only while printing (account/print-poster.ts), A4, three to a row.
  // Used by the parent's view of a child's wall and the learner's own wall (APR-18).
  interface Props {
    title: string;
    footer: string;
    badges: { id: string; name: string; date: string }[];
  }
  let { title, footer, badges }: Props = $props();
</script>

<div class="poster" aria-hidden="true">
  <h2>{title}</h2>
  <ul>
    {#each badges as b (b.id)}
      <li>
        <img src={`/badges/${b.id}.svg`} alt="" width="140" height="168" />
        <strong>{b.name}</strong>
        <span>{b.date}</span>
      </li>
    {/each}
  </ul>
  <p class="footer">{footer}</p>
</div>

<style>
  .poster {
    display: none;
  }
  /* The poster prints alone, on A4, the badges three to a row. */
  @media print {
    @page {
      size: A4;
      margin: 12mm;
    }
    :global(body.printing-poster *) {
      visibility: hidden;
    }
    :global(body.printing-poster .poster),
    :global(body.printing-poster .poster *) {
      visibility: visible;
    }
    :global(body.printing-poster .poster) {
      display: block;
      position: absolute;
      inset: 0;
      background: #fff; /* real colour: printed paper */
      color: #0b2e33; /* real colour: printed ink */
      text-align: center;
    }
    .poster h2 {
      color: var(--color-text);
      font-size: 28pt;
    }
    .poster ul {
      list-style: none;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8mm;
    }
    .poster li {
      display: grid;
      justify-items: center;
      break-inside: avoid;
    }
    .poster .footer {
      margin-top: 10mm;
      color: #087e8b; /* real colour: printed petrol (brand §2.5) */
      font-weight: 600;
    }
  }
</style>
