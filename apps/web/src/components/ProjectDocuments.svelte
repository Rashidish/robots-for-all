<script lang="ts">
  // A project's documents handed in before the event (event builder EV-89, EV-SF-c2; migration
  // 0425), /competitions/documents/?c=<id>, for a learner in the project's team, with their own
  // session on this phone. Each document on the event's checklist is handed in its own way:
  // photos of the pages (made safe on the phone: faces blurred, nothing else kept), the abstract
  // typed in (at most 250 words), the plagiarism declaration ticked, or shown on the day only
  // (permission letters and ethics clearance carry adults' names and signatures). Hand-ins wait
  // in the phone's outbox and are sent when there is a connection; the database checks every
  // rule again.
  import { onMount } from 'svelte';
  import { whoEnters } from '../competitions/entrant';
  import { idFrom } from '../competitions/my-event';
  import {
    documentHandInProblem,
    documentName,
    type MyProjectDocuments,
    wordCount
  } from '../competitions/exhibition';
  import {
    browserHandIns,
    type FileItem,
    type HandIn,
    handInId,
    onMobileData,
    sendHandIns
  } from '../submit/outbox';

  interface Props {
    labels: Record<string, string>;
  }
  interface Page {
    bytes: Uint8Array;
    faceCheck: 'passed' | 'blurred' | 'off';
    source: 'camera' | 'gallery';
    at: string;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let id = $state('');
  let learner = $state<{ id: string; token: string } | null>(null);
  let data = $state<MyProjectDocuments | null>(null);
  let loaded = $state(false);
  let problem = $state('');
  let message = $state('');
  let busy = $state(false);
  let faceBlur = $state(true);
  /** What is waiting on this phone: "<stand>:<document>" to the reason it was refused, or ''. */
  let waiting = $state<Record<string, string>>({});
  /** The open form: which project and document, and what is in it. */
  let open = $state<{ stand: string; document: string } | null>(null);
  let pages = $state<Page[]>([]);
  let abstract = $state('');
  let declared = $state(false);
  let checking = $state(false);

  const key = (stand: string, document: string) => `${stand}:${document}`;
  const openDoc = $derived(
    open ? (data?.documents.find((d) => d.id === open?.document) ?? null) : null
  );
  const words = $derived(wordCount(abstract));

  const post = (fn: string, body: Record<string, unknown>) =>
    fetch(`/db/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${learner?.token ?? ''}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify(body)
    });

  async function load() {
    try {
      const res = await post('my_project_documents', { p_comp: id });
      if (!res.ok) throw new Error('not loaded');
      data = (await res.json()) as MyProjectDocuments | null;
      problem = data ? '' : t('comp_docin_none');
    } catch {
      problem = data ? '' : t('comp_docin_offline');
    }
    loaded = true;
  }

  async function send() {
    if (!learner) return;
    const store = browserHandIns();
    await sendHandIns(store, learner.id, learner.token, fetch, onMobileData()).catch(() => null);
    const left = (await store.pending(learner.id)).filter((h) => h.document);
    waiting = Object.fromEntries(
      left.map((h) => [
        key(h.document?.p_stand ?? '', h.document?.p_document ?? ''),
        h.refused ?? ''
      ])
    );
  }

  function start(stand: string, document: string) {
    open = { stand, document };
    pages = [];
    abstract = '';
    declared = false;
    message = '';
    problem = '';
  }

  async function addPage(input: HTMLInputElement, source: 'camera' | 'gallery') {
    const file = input.files?.[0];
    input.value = '';
    if (!file || checking || pages.length >= 12) return;
    checking = true;
    try {
      const { preparePhoto } = await import('../submit/photo');
      let find = null;
      if (faceBlur) find = await (await import('../submit/faces')).loadFaceFinder();
      const made = await preparePhoto(file, find);
      pages = [
        ...pages,
        { bytes: made.bytes, faceCheck: made.faceCheck, source, at: new Date().toISOString() }
      ];
    } catch {
      problem = t('comp_docin_photo_problem');
    } finally {
      checking = false;
    }
  }

  async function handIn(e: SubmitEvent) {
    e.preventDefault();
    if (!learner || !open || !openDoc) return;
    const why = documentHandInProblem(openDoc.way, {
      pages: pages.length,
      abstract,
      declared
    });
    if (why) {
      problem = t(`comp_docin_bad_${why}`);
      return;
    }
    busy = true;
    const at = new Date().toISOString();
    const files: FileItem[] =
      openDoc.way === 'pages'
        ? pages.map((p, i) => ({
            type: 'photo',
            position: 8 + i,
            bytes: p.bytes,
            meta: {
              source: p.source,
              face_check: p.faceCheck,
              description: t('comp_docin_page').replace('{n}', String(i + 1)),
              captured_at: p.at
            }
          }))
        : [];
    const h: HandIn = {
      id: await handInId(learner.id, `doc:${open.stand}:${open.document}`, at),
      learner_id: learner.id,
      document: {
        p_stand: open.stand,
        p_document: open.document,
        p_abstract: openDoc.way === 'text' ? abstract.trim() : null,
        p_declared: openDoc.way === 'declaration' ? true : null
      },
      lesson: '',
      recorded_at: at,
      items: [],
      files,
      textSent: false,
      filesSent: []
    };
    await browserHandIns().put(h);
    open = null;
    pages = [];
    message = t('comp_docin_saved');
    await send();
    await load();
    busy = false;
  }

  onMount(() => {
    id = idFrom(location.search, 'c') ?? '';
    void (async () => {
      const who = await whoEnters();
      if (!who?.owner.startsWith('learner:')) {
        problem = t('comp_docin_sign_in');
        loaded = true;
        return;
      }
      learner = { id: who.owner.slice('learner:'.length), token: who.token };
      if (!id) {
        problem = t('comp_docin_none');
        loaded = true;
        return;
      }
      try {
        const blur = await post('face_blur_on', {});
        // Only an explicit "false" switches the face check off.
        if (blur.ok) faceBlur = (await blur.json()) !== false;
      } catch {
        // Offline: faces are blurred.
      }
      await send();
      await load();
    })();
  });
</script>

<div class="documents" data-testid="project-documents">
  {#if !loaded}<p>{t('comp_loading')}</p>{/if}
  {#if problem}<p role="alert">{problem}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if data}
    <h2>{data.name}</h2>
    <p class="muted">
      {data.open ? t('comp_docin_open') : t('comp_docin_closed')}
    </p>
    <p class="muted">{t('comp_docin_privacy')}</p>
    {#each data.projects as p (p.id)}
      <section class="card" aria-labelledby={`p-${p.id}`}>
        <h3 id={`p-${p.id}`}>{p.name}</h3>
        <ul class="list">
          {#each data.documents as d (d.id)}
            {@const handed = p.handed[d.id]}
            {@const left = waiting[key(p.id, d.id)]}
            <li data-testid="doc-row">
              <span class="name">
                {d.where_needed
                  ? `${documentName(t, d)} (${t('comp_doc_where_needed').toLowerCase()})`
                  : documentName(t, d)}
              </span>
              {#if d.way === 'on_the_day'}
                <span class="muted">{t('comp_docin_on_the_day')}</span>
              {:else}
                <span class="muted">
                  {#if left !== undefined}
                    {left ? `${t('comp_docin_refused')}: ${left}` : t('comp_docin_waiting')}
                  {:else if handed}
                    {t('comp_docin_handed')
                      .replace('{n}', String(handed.version))
                      .replace('{at}', new Date(handed.at).toLocaleString())}
                  {:else}
                    {t('comp_docin_not_yet')}
                  {/if}
                </span>
                {#if data.open && !(open?.stand === p.id && open?.document === d.id)}
                  <button type="button" disabled={busy} onclick={() => start(p.id, d.id)}>
                    {handed ? t('comp_docin_again') : t('comp_docin_start')}
                  </button>
                {/if}
              {/if}
              {#if open?.stand === p.id && open?.document === d.id && openDoc}
                <form class="form" onsubmit={handIn} data-testid="doc-hand-in">
                  {#if openDoc.way === 'pages'}
                    <p class="muted">{t('comp_docin_pages_about')}</p>
                    <p>{t('comp_docin_pages_count').replace('{n}', String(pages.length))}</p>
                    {#if checking}
                      <p role="status">{t('comp_docin_checking')}</p>
                    {:else if pages.length < 12}
                      <div class="buttons">
                        <label class="button">
                          {t('comp_docin_take')}
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            class="visually-hidden"
                            onchange={(e) => addPage(e.currentTarget, 'camera')}
                          />
                        </label>
                        <label class="button">
                          {t('comp_docin_pick')}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            class="visually-hidden"
                            onchange={(e) => addPage(e.currentTarget, 'gallery')}
                          />
                        </label>
                      </div>
                    {/if}
                  {:else if openDoc.way === 'text'}
                    <label class="field">
                      {t('comp_docin_abstract')}
                      <textarea bind:value={abstract} rows="8" maxlength="2000"></textarea>
                    </label>
                    <p class:over={words > 250} aria-live="polite">
                      {t('comp_docin_words').replace('{n}', String(words))}
                    </p>
                  {:else if openDoc.way === 'declaration'}
                    <label>
                      <input type="checkbox" bind:checked={declared} />
                      {t('comp_docin_declare')}
                    </label>
                  {/if}
                  <div class="buttons">
                    <button type="submit" disabled={busy || checking}>
                      {t('comp_docin_send')}
                    </button>
                    <button type="button" onclick={() => (open = null)}>
                      {t('comp_docin_cancel')}
                    </button>
                  </div>
                </form>
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  {/if}
</div>

<style>
  .list {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .list li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
    border-block-end: 1px solid var(--color-border);
    padding-block: var(--space-2);
  }
  .name {
    font-weight: 700;
    flex: 1 1 100%;
  }
  .form {
    flex: 1 1 100%;
    display: grid;
    gap: var(--space-2);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  textarea {
    width: 100%;
  }
  .over {
    font-weight: 700;
  }
</style>
