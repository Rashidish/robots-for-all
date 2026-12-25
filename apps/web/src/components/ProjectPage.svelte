<script lang="ts">
  // A community project's page (project library PL-4; PL-b2): photos (loaded as they scroll into
  // view), what it does, who shared it, the parts with catalogue prices, safety, the how-to steps,
  // the licence, Print the how-to and Open in the code editor. The last copy opened is kept on
  // this phone, so the page still reads with no signal. Nothing here says who the maker is beyond
  // the credit they chose (never a Learner ID).
  import { onMount } from 'svelte';
  import {
    cost,
    editorLink,
    fileHref,
    levelKey,
    inLanguage,
    loadProject,
    loadWords,
    monthName,
    type Prices,
    projectHref,
    projectIdFrom,
    type PublicProject,
    randRange,
    remixProgram,
    remixShareHref,
    titleKey
  } from '../projects/library';
  import { labOpenLink, readCircuitFile } from '../lab/evidence';
  import { phoneStore } from '../parts/have';
  import { coveringKits, kitsHash, learnerHere, loadKits } from '../store/cart';
  import ProjectReactions from './ProjectReactions.svelte';
  import ProjectReport from './ProjectReport.svelte';

  interface Props {
    labels: Record<string, string>;
    lang: string;
    prices: Prices;
    partNames: Record<string, string>;
    machines: Record<string, string>;
    electronics: Record<string, string>;
    /** PL-d4: look for kits holding every part (the project_kits and store switches are on). */
    kitLink?: boolean;
    /** MOD-g4h: Make my own version (site switch project_remix); credits always show. */
    remixing?: boolean;
    /** MOD-g4ac: reactions (site switch project_reactions); counts always show. */
    reacting?: boolean;
  }
  let {
    labels,
    lang,
    prices,
    partNames,
    machines,
    electronics,
    kitLink = false,
    remixing = true,
    reacting = true
  }: Props = $props();
  const t = (key: string, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce(
      (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );
  const prefix = lang === 'en' ? '' : `/${lang}`;
  const DIFFICULTY = ['easy', 'medium', 'hard'];
  const PHASES = ['junior', 'build', 'control', 'integrate'];
  const MAX_PROGRAM = 100_000;
  const grade = (g: number) => (g === 0 ? 'R' : String(g));

  let project = $state<PublicProject | null>(null);
  /** Kits that hold every part (PL-d4), cheapest first; never for a learner on this phone. */
  let kits = $state<string[]>([]);
  let gone = $state(false);
  let offline = $state(false);
  let opening = $state(false);
  let picking = $state(false);
  let hold: ReturnType<typeof setTimeout> | undefined;

  // Press and hold the photos for the reaction row, as on WhatsApp (§4a); 🙂 does the same.
  const holdStart = () => {
    clearTimeout(hold);
    hold = setTimeout(() => (picking = true), 500);
  };
  const holdEnd = () => clearTimeout(hold);
  let openFailed = $state(false);
  let circuitFailed = $state(false);

  let range = $derived(project ? cost(project.parts, prices) : ([0, 0] as [number, number]));
  let topics = $derived(
    project
      ? [
          ...project.machines.flatMap((id) =>
            machines[id] ? [{ href: `${prefix}/machines/${id}/`, title: machines[id] }] : []
          ),
          ...project.electronics.flatMap((id) =>
            electronics[id]
              ? [{ href: `${prefix}/electronics/${id}/`, title: electronics[id] }]
              : []
          )
        ]
      : []
  );

  const gradesText = (gs: number[]) => {
    const sorted = [...gs].sort((a, b) => a - b);
    const first = sorted[0];
    const last = sorted.at(-1);
    if (first === undefined || last === undefined) return '';
    if (sorted.length === 1) return t('library_grade', { grade: grade(first) });
    const runs = last - first === sorted.length - 1;
    return t('library_grades', {
      grades: runs ? `${grade(first)}–${grade(last)}` : sorted.map(grade).join(', ')
    });
  };

  onMount(() => {
    const id = projectIdFrom(window.location.pathname, window.location.search);
    if (!id) {
      gone = true;
      return;
    }
    const store = phoneStore();
    void Promise.all([loadProject(fetch, store, id), loadWords(fetch, store, lang)]).then(
      ([got, words]) => {
        if (!got) gone = true;
        else {
          project = inLanguage(got.data, words, lang);
          offline = got.offline;
          document.title = `${project.title} · ${document.title}`;
          if (kitLink) void findKits(got.data.parts);
        }
      }
    );
  });

  async function findKits(parts: PublicProject['parts']) {
    let tab: Storage | null;
    try {
      tab = window.sessionStorage;
    } catch {
      tab = null;
    }
    if (learnerHere(tab) || parts.length === 0) return;
    try {
      kits = coveringKits(parts, await loadKits(fetch)).map((k) => k.id);
    } catch {
      kits = [];
    }
  }

  /** Open the program in the editor: as it is, or as the reader's own copy (PL-7). */
  async function openInEditor(remix = false) {
    if (!project?.program) return;
    opening = true;
    openFailed = false;
    try {
      const res = await fetch(fileHref(project.id, project.program));
      if (!res.ok) throw new Error(`program ${res.status}`);
      const text = await res.text();
      if (text.length > MAX_PROGRAM) throw new Error('program too big');
      const name = t('library_remix_name', { title: project.title });
      window.location.href = editorLink(remix ? remixProgram(text, name) : text, lang);
    } catch {
      openFailed = true;
      opening = false;
    }
  }

  /** Open the maker's circuit live in the electronics lab (electronics lab EL-i3a). */
  async function openCircuit() {
    if (!project?.circuit) return;
    opening = true;
    circuitFailed = false;
    try {
      const res = await fetch(fileHref(project.id, project.circuit));
      if (!res.ok) throw new Error(`circuit ${res.status}`);
      const text = await res.text();
      if (text.length > MAX_PROGRAM || !readCircuitFile(JSON.parse(text)))
        throw new Error('not a circuit');
      window.location.href = labOpenLink(text);
    } catch {
      circuitFailed = true;
      opening = false;
    }
  }
</script>

{#if gone}
  <p>{t('library_gone')}</p>
  <p><a href={`${prefix}/projects/`}>{t('library_back')}</a></p>
{:else if project === null}
  <p role="status">{t('library_loading_one')}</p>
{:else}
  <article class="project">
    <h1 lang={project.wordsLang}>{project.title}</h1>
    {#if offline}
      <p class="notice no-print" role="status">{t('library_offline')}</p>
    {/if}
    <p class="meta">
      {t(`project_phase_${PHASES[project.phase] ?? 'build'}`)} · {gradesText(project.grades)} ·
      {t(`project_difficulty_${DIFFICULTY[project.difficulty - 1] ?? 'easy'}`)}
    </p>
    <p class="meta">
      {t('library_by', { name: project.credit_name })}{project.credit_org
        ? ` · ${project.credit_org}`
        : ''}
    </p>
    {#if project.maker && levelKey(project.maker.level)}
      <p class="meta">
        {t('library_maker_level', {
          level: t(levelKey(project.maker.level) ?? ''),
          title: t(titleKey(project.maker.title))
        })}
      </p>
    {/if}
    {#if project.featured}
      <p class="featured">
        {t('library_featured_in', { month: monthName(project.featured, lang) })}
      </p>
    {/if}
    {#if project.remix_of}
      <p class="meta">
        {t('library_remix_of')}
        <a href={projectHref(project.remix_of.id, lang)}>{project.remix_of.title}</a>
        · {t('library_by', { name: project.remix_of.credit_name })}
      </p>
    {/if}

    {#if project.photos.length > 0}
      <ul
        class="photos"
        onpointerdown={holdStart}
        onpointerup={holdEnd}
        onpointerleave={holdEnd}
        onpointercancel={holdEnd}
        oncontextmenu={(e) => e.preventDefault()}
      >
        {#each project.photos as photo, i (photo)}
          <li>
            <img
              src={fileHref(project.id, photo)}
              alt={t('library_photo', { n: i + 1, title: project.title })}
              loading={i === 0 ? 'eager' : 'lazy'}
              decoding="async"
              width="640"
              height="480"
            />
          </li>
        {/each}
      </ul>
    {/if}

    <ProjectReactions project={project.id} {t} {reacting} bind:picking />

    {#if project.description}
      <p class="description" lang={project.wordsLang}>{project.description}</p>
    {/if}

    <div class="actions no-print">
      {#if project.program}
        <button type="button" class="button" disabled={opening} onclick={() => openInEditor()}>
          {t('library_open')}
        </button>
      {/if}
      {#if project.circuit}
        <button type="button" class="button" disabled={opening} onclick={() => openCircuit()}>
          {t('library_open_circuit')}
        </button>
      {/if}
      <button type="button" class="button secondary" onclick={() => window.print()}>
        {t('library_print')}
      </button>
    </div>
    {#if openFailed}
      <p role="alert">{t('library_open_failed')}</p>
    {/if}
    {#if circuitFailed}
      <p role="alert">{t('library_open_circuit_failed')}</p>
    {/if}

    {#if project.parts.length > 0}
      <h2>{t('library_parts')}</h2>
      <ul>
        {#each project.parts as p (p.part)}
          <li>
            {p.qty} × {partNames[p.part] ?? p.part}
            {#if prices[p.part]}
              <span class="price">({randRange(cost([{ part: p.part, qty: p.qty }], prices))})</span>
            {/if}
          </li>
        {/each}
      </ul>
      {#if range[1] > 0}
        <p class="meta">{t('library_cost', { cost: randRange(range) })}</p>
      {/if}
      {#if kits.length > 0}
        <p class="no-print">
          <a href={`${prefix}/store/${kitsHash(kits)}`}>{t('library_kit_link')}</a>
        </p>
      {/if}
    {/if}

    {#if topics.length > 0}
      <h2>{t('library_topics')}</h2>
      <ul>
        {#each topics as topic (topic.href)}
          <li><a href={topic.href} lang="en">{topic.title}</a></li>
        {/each}
      </ul>
    {/if}

    <h2>{t('library_safety')}</h2>
    {#if project.adult_help}
      <p class="adult"><strong>{t('library_adult_help')}</strong></p>
    {/if}
    <ul>
      {#each project.safety_notes as note, i (i)}
        <li>{note}</li>
      {/each}
      <li>{t('library_safety_always')}</li>
    </ul>

    {#if project.steps.length > 0}
      <h2>{t('library_steps')}</h2>
      <ol class="steps">
        {#each project.steps as step, i (i)}
          <li>
            {#if step.photo}
              <img
                src={fileHref(project.id, step.photo)}
                alt={t('library_step_photo', { n: i + 1 })}
                loading="lazy"
                decoding="async"
                width="640"
                height="480"
              />
            {/if}
            <p>{step.body}</p>
          </li>
        {/each}
      </ol>
    {/if}

    <section class="remix no-print" aria-labelledby="remix-title">
      <h2 id="remix-title">{t('library_remix_title')}</h2>
      {#if !remixing}
        <p class="meta">{t('library_remix_off')}</p>
      {:else}
        <p>{t('library_remix_about', { name: project.credit_name })}</p>
        <div class="actions">
          {#if project.program}
            <button
              type="button"
              class="button secondary"
              disabled={opening}
              onclick={() => openInEditor(true)}
            >
              {t('library_remix_copy')}
            </button>
          {/if}
          <a class="button secondary" href={remixShareHref(project.id, lang)}>
            {t('library_remix_share')}
          </a>
        </div>
      {/if}
      {#if (project.remixes ?? []).length > 0}
        <h3>{t('library_remixes')}</h3>
        <ul>
          {#each project.remixes ?? [] as r (r.id)}
            <li>
              <a href={projectHref(r.id, lang)}>{r.title}</a>
              · {t('library_by', { name: r.credit_name })}
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <h2>{t('library_licence_title')}</h2>
    <p class="meta">{t('library_licence')}</p>
    <ProjectReport project={project.id} {t} />
    <p class="no-print"><a href={`${prefix}/projects/`}>{t('library_back')}</a></p>
  </article>
{/if}

<style>
  .project {
    min-width: 0;
  }

  .meta {
    margin: 0 0 var(--space-1);
    font-size: var(--text-sm);
  }

  .photos {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
    margin: var(--space-4) 0;
    padding: 0;
    list-style: none;
  }

  img {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 4 / 3;
    object-fit: cover;
    border-radius: var(--radius);
    background: var(--color-surface-2);
  }

  .featured {
    margin: 0 0 var(--space-1);
    color: var(--color-accent);
    font-size: var(--text-sm);
    font-weight: 700;
  }

  .description {
    font-size: 1.0625rem;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin: var(--space-4) 0;
  }

  .actions button,
  .actions a {
    min-height: var(--tap);
    border: 2px solid var(--color-accent);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .actions .secondary {
    background: var(--color-surface);
    color: var(--color-text);
  }

  .price {
    font-size: var(--text-sm);
  }

  .steps {
    padding-left: var(--space-5, 1.5rem);
  }

  .steps li {
    margin-bottom: var(--space-4);
  }

  .steps img {
    margin-bottom: var(--space-2);
  }

  @media print {
    .no-print {
      display: none !important;
    }

    .photos {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .steps li {
      break-inside: avoid;
    }

    .steps img {
      max-width: 60%;
    }
  }
</style>
