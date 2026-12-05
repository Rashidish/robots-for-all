<script lang="ts">
  // A class's Learner IDs (assessment spec FR-L2): a printable list with a QR code per learner,
  // nickname only (never a name), for answer sheets, scripts and Collect mode. A Learner ID
  // identifies; it never signs anyone in. Reprint any time: the IDs never change.
  import type { AccountClient } from '../account/client';
  import { AVATARS } from '../account/enrol';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
    className: string;
  }
  let { client, labels, classId, className }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const emoji = (id: string) => AVATARS.find((a) => a.id === id)?.emoji ?? '🤖';

  interface Row {
    learner_id: string;
    nickname: string;
    avatar: string;
    learner_code: string;
    qr: string;
  }
  let rows = $state<Row[] | null>(null);
  let error = $state('');

  async function load() {
    error = '';
    try {
      const list =
        (await client.rpc<Omit<Row, 'qr'>[] | null>('class_learner_ids', { p_class: classId })) ??
        [];
      // The QR code library loads only here, when a teacher opens the list.
      const { default: qrcode } = await import('qrcode-generator');
      rows = list.map((r) => {
        const code = qrcode(0, 'M');
        code.addData(r.learner_code);
        code.make();
        return { ...r, qr: code.createDataURL(4, 4) };
      });
    } catch (err) {
      error = err instanceof Error && err.message ? err.message : t('account_error');
    }
  }

  const printList = () => {
    document.body.classList.add('printing-ids');
    const done = () => {
      document.body.classList.remove('printing-ids');
      removeEventListener('afterprint', done);
    };
    addEventListener('afterprint', done);
    print();
  };
</script>

<details
  class="class-ids"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !rows && load()}
>
  <summary>{t('account_ids_title')}</summary>
  <p class="muted">{t('account_ids_about')}</p>
  {#if error}
    <p class="error" role="alert">{error}</p>
  {:else if rows === null}
    <p>{t('account_loading')}</p>
  {:else if rows.length === 0}
    <p class="muted">{t('account_ids_none')}</p>
  {:else}
    <p>
      <button type="button" class="button" onclick={printList}>{t('account_ids_print')}</button>
    </p>
    <div class="print-ids" aria-label={`${t('account_ids_title')}: ${className}`}>
      {#each rows as r (r.learner_id)}
        <div class="card">
          <img src={r.qr} alt={`${t('account_ids_qr')} ${r.nickname}`} width="112" height="112" />
          <p><span aria-hidden="true">{emoji(r.avatar)}</span> <strong>{r.nickname}</strong></p>
          <p class="code">{r.learner_code}</p>
          <p class="small">{className}</p>
        </div>
      {/each}
    </div>
  {/if}
</details>

<style>
  summary {
    min-height: 44px;
    padding-block: 0.6rem;
    cursor: pointer;
  }
  .button {
    border: 0;
    font: inherit;
    font-weight: 600;
    min-height: 44px;
    cursor: pointer;
  }
  .print-ids {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
    gap: var(--space-2);
  }
  .card {
    border: 1px dashed var(--color-border);
    padding: var(--space-2);
    text-align: center;
    break-inside: avoid;
  }
  .card img {
    width: 100%;
    max-width: 112px;
    height: auto;
    image-rendering: pixelated;
  }
  .card p {
    margin: 0.25rem 0;
  }
  .code {
    font-family: ui-monospace, monospace;
    font-weight: 700;
    letter-spacing: 0.05em;
    overflow-wrap: anywhere;
  }
  .small {
    font-size: 0.8rem;
  }
  .error {
    color: var(--color-error, #b3261e);
  }
  /* Printing the list prints only the cards, four to a row on A4. */
  @media print {
    :global(body.printing-ids *) {
      visibility: hidden;
    }
    :global(body.printing-ids .print-ids),
    :global(body.printing-ids .print-ids *) {
      visibility: visible;
    }
    :global(body.printing-ids .print-ids) {
      position: absolute;
      inset: 0;
      grid-template-columns: repeat(4, 1fr);
    }
  }
</style>
