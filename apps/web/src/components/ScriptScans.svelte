<script lang="ts">
  // Scanned paper scripts in the markbook (assessment FR-M6, ASM-9b): the class's teacher takes a
  // photo of each page of a learner's script, slides a black band over the name area (shown on the
  // preview, painted into the saved page on this phone) and saves it. Pages wait on the phone and
  // are sent when there is a connection. The teacher and the DH see the pages beside the marks.
  // Shown only while the `script_scans` switch and the school's opt-in C are on.
  import type { AccountClient } from '../account/client';
  import {
    browserScans,
    clampBand,
    DEFAULT_BAND,
    drawPage,
    prepareScan,
    type QueuedScan,
    scanId,
    sendScans
  } from '../submit/scan';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    allocationId: string;
    /** The allocation's learners, with the names the markbook shows. */
    learners: { id: string; name: string }[];
  }
  let { client, labels, allocationId, learners }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  interface Stored {
    learner_id: string;
    page: number;
    object_key: string;
  }
  const store = browserScans();
  /** The class's teacher may scan; the DH only sees the pages. */
  let canScan = $state(false);
  let open = $state(false);
  let stored = $state<Stored[]>([]);
  let queued = $state<QueuedScan[]>([]);
  let message = $state('');
  let busy = $state(false);
  // The capture in progress.
  let learner = $state<string | null>(null);
  let pageNo = $state(1);
  let file = $state<Blob | null>(null);
  let top = $state(Math.round(DEFAULT_BAND.top * 100));
  let height = $state(Math.round(DEFAULT_BAND.height * 100));
  let preview = $state<HTMLDivElement | null>(null);
  let links = $state<Record<string, string>>({});

  async function load() {
    try {
      canScan = (await client.rpc<boolean>('scans_open', { p_allocation: allocationId })) === true;
      queued = (await store.all()).filter((s) => s.allocation === allocationId);
      stored =
        (await client.rpc<Stored[] | null>('script_scans_for', { p_allocation: allocationId })) ??
        [];
      open = canScan || stored.length > 0;
    } catch {
      // Offline: the pages on this phone still show.
      queued = (await store.all()).filter((s) => s.allocation === allocationId);
    }
  }
  load();

  async function flush() {
    const s = await client.session();
    if (!s) {
      message = t('task_scan_sign_in_again');
      return;
    }
    if (!navigator.onLine) return;
    const r = await sendScans(store, allocationId, s.accessToken, fetch);
    if (r.signedOut) message = t('task_scan_sign_in_again');
    else if (r.refused) message = fill(t('task_scan_refused'), { why: r.refused });
    else if (r.sent) message = fill(t('task_scan_sent'), { n: r.sent });
  }

  const pagesOf = (id: string) => {
    const nums = new Set([
      ...stored.filter((p) => p.learner_id === id).map((p) => p.page),
      ...queued.filter((q) => q.learner === id).map((q) => q.page)
    ]);
    return [...nums].sort((a, b) => a - b);
  };

  function start(id: string) {
    learner = id;
    const pages = pagesOf(id);
    pageNo = Math.min(20, (pages.at(-1) ?? 0) + 1);
    file = null;
    message = '';
  }

  // Redraws the preview with the band painted in, so the teacher sees exactly what is kept.
  $effect(() => {
    const f = file;
    const band = clampBand({ top: top / 100, height: height / 100 });
    const box = preview;
    if (!f || !box) return;
    drawPage(f, band)
      .then((canvas) => {
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', t('task_scan_preview'));
        box.replaceChildren(canvas);
      })
      .catch(() => {
        message = t('task_scan_bad_photo');
      });
  });

  async function save() {
    if (!learner || !file) return;
    busy = true;
    message = '';
    try {
      const p = await prepareScan(file, { top: top / 100, height: height / 100 });
      await store.put({
        id: scanId(allocationId, learner, pageNo),
        allocation: allocationId,
        learner,
        page: pageNo,
        type: p.type,
        bytes: p.bytes,
        taken_at: new Date().toISOString()
      });
      message = fill(t('task_scan_saved'), { page: pageNo });
      learner = null;
      file = null;
      await flush();
      await load();
    } catch {
      message = t('task_scan_bad_photo');
    } finally {
      busy = false;
    }
  }

  async function show(id: string) {
    const keys = stored.filter((p) => p.learner_id === id).map((p) => p.object_key);
    if (!keys.length) return;
    const s = await client.session();
    if (!s) return;
    try {
      const res = await fetch('/files/links', {
        method: 'POST',
        headers: { authorization: `Bearer ${s.accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ keys })
      });
      const body = (await res.json()) as { links?: Record<string, string> };
      links = { ...links, ...(body.links ?? {}) };
    } catch {
      message = t('account_error');
    }
  }

  async function remove(id: string, page: number) {
    busy = true;
    try {
      await store.remove(scanId(allocationId, id, page));
      if (stored.some((p) => p.learner_id === id && p.page === page))
        await client.rpc('delete_script_scan', {
          p_allocation: allocationId,
          p_learner: id,
          p_page: page
        });
      await load();
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

{#if open}
  <section class="scans card" data-testid="script-scans" aria-label={t('task_scan_title')}>
    <h5>{t('task_scan_title')}</h5>
    <p class="muted">{t('task_scan_about')}</p>
    <ul>
      {#each learners as l (l.id)}
        {@const pages = pagesOf(l.id)}
        <li>
          <p>
            <strong>{l.name}</strong> ·
            {pages.length ? fill(t('task_scan_pages'), { n: pages.length }) : t('task_scan_none')}
            {#if queued.some((q) => q.learner === l.id)}
              <span class="chip">{t('task_scan_waiting')}</span>
            {/if}
          </p>
          <p class="actions">
            {#if canScan}
              <button type="button" class="plain" disabled={busy} onclick={() => start(l.id)}>
                {t('task_scan_add')}
              </button>
            {/if}
            {#if stored.some((p) => p.learner_id === l.id)}
              <button type="button" class="plain" onclick={() => show(l.id)}>
                {t('task_scan_show')}
              </button>
            {/if}
          </p>
          {#if pages.length}
            <ol class="pages">
              {#each pages as n (n)}
                {@const key = stored.find((p) => p.learner_id === l.id && p.page === n)?.object_key}
                <li>
                  {fill(t('task_scan_page'), { page: n })}
                  {#if key && links[key]}
                    <a href={links[key]} target="_blank" rel="noopener">{t('task_scan_open')}</a>
                  {/if}
                  {#if canScan}
                    <button
                      type="button"
                      class="plain"
                      disabled={busy}
                      aria-label={fill(t('task_scan_delete_page'), { page: n })}
                      onclick={() => remove(l.id, n)}
                    >
                      {t('task_scan_delete')}
                    </button>
                  {/if}
                </li>
              {/each}
            </ol>
          {/if}
          {#if learner === l.id}
            <div class="capture">
              <p>{t('task_scan_guide')}</p>
              <label>
                {t('task_scan_page_number')}
                <input type="number" min="1" max="20" bind:value={pageNo} />
              </label>
              <label>
                {t('task_scan_take')}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onchange={(e) =>
                    (file = (e.currentTarget as HTMLInputElement).files?.[0] ?? null)}
                />
              </label>
              {#if file}
                <p>{t('task_scan_cover')}</p>
                <label>
                  {fill(t('task_scan_band_top'), { n: top })}
                  <input type="range" min="0" max="96" bind:value={top} />
                </label>
                <label>
                  {fill(t('task_scan_band_height'), { n: height })}
                  <input type="range" min="4" max="40" bind:value={height} />
                </label>
                <div class="preview" bind:this={preview}></div>
                <button type="button" class="button" disabled={busy} onclick={save}>
                  {t('task_scan_save')}
                </button>
              {/if}
              <button type="button" class="plain" onclick={() => (learner = null)}>
                {t('task_scan_cancel')}
              </button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
    {#if message}<p role="status">{message}</p>{/if}
  </section>
{/if}

<style>
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  li {
    padding-block: 0.5rem;
    border-block-start: 1px solid var(--color-border);
    overflow-wrap: anywhere;
  }
  li p {
    margin: 0.25rem 0;
  }
  .actions,
  .pages li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
  }
  .pages {
    margin: 0;
    padding-inline-start: 1.25rem;
  }
  .pages li {
    border: 0;
    padding-block: 0.125rem;
    display: list-item;
  }
  .chip {
    display: inline-block;
    padding: 0 0.5rem;
    border-radius: 999px;
    font-size: 0.8125rem;
    font-weight: 700;
    background: var(--color-gold-tint);
    color: var(--color-on-gold);
  }
  .capture {
    display: grid;
    gap: 0.5rem;
    margin-block-start: 0.5rem;
    padding: 0.5rem;
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
  }
  .capture label {
    display: grid;
    gap: 0.25rem;
  }
  .capture input {
    inline-size: 100%;
    box-sizing: border-box;
  }
  .preview :global(canvas) {
    display: block;
    inline-size: 100%;
    block-size: auto;
    border: 1px solid var(--color-border);
  }
</style>
