<script lang="ts">
  // Programmes in the Foundation console (foundations FO-b1; spec FO-6 to FO-9). The admin makes a
  // programme (name, grade band, terms or weeks), puts lessons in order with a term or week and a
  // note for facilitators, sees its CAPS coverage, and assigns it to centres or classes.
  // Facilitators read it, notes included. A lesson that is no longer on the site is flagged.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import { GRADE_BANDS } from '../account/classes';
  import {
    addable,
    capsCoverage,
    foundationIndex,
    type IndexCode,
    type IndexLesson,
    lessonHref,
    missingLessons,
    move,
    type ProgrammeItem
  } from '../foundation/programmes';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    org: string;
    admin: boolean;
    centres: { id: string; name: string }[];
    classes: { id: string; name: string; centre_id: string | null }[];
  }
  let { client, labels, org, admin, centres, classes }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  interface Programme {
    id: string;
    name: string;
    grade_band: string;
    pacing: 'terms' | 'weeks';
    length: number;
  }
  interface Assignment {
    id: string;
    programme_id: string;
    centre_id: string | null;
    class_id: string | null;
  }

  let programmes = $state<Programme[]>([]);
  let assignments = $state<Assignment[]>([]);
  let index = $state<IndexLesson[]>([]);
  let codes = $state<IndexCode[]>([]);
  let open = $state('');
  let items = $state<ProgrammeItem[]>([]);
  let adding = $state('');
  let target = $state('');
  let busy = $state(false);
  let message = $state('');

  let newName = $state('');
  let newBand = $state('mixed');
  let newPacing = $state<'terms' | 'weeks'>('terms');
  let newLength = $state(4);

  const current = $derived(programmes.find((p) => p.id === open) ?? null);
  const missing = $derived(missingLessons(items, index));
  const coverage = $derived(current ? capsCoverage(items, current.grade_band, index, codes) : null);
  const choices = $derived(current ? addable(items, current.grade_band, index) : []);
  const title = (id: string) => index.find((l) => l.id === id)?.title ?? id;
  const slotLabel = (p: Programme, n: number) =>
    fill(t(p.pacing === 'terms' ? 'foundation_programme_term' : 'foundation_programme_week'), {
      n
    });
  const placeName = (a: Assignment) =>
    a.centre_id
      ? fill(t('foundation_programme_at_centre'), {
          name: centres.find((c) => c.id === a.centre_id)?.name ?? ''
        })
      : (classes.find((c) => c.id === a.class_id)?.name ?? '');

  async function run(work: () => Promise<void>, done = '') {
    busy = true;
    message = '';
    try {
      await work();
      message = done;
    } catch (err) {
      message =
        err instanceof AccountError && err.status < 500 && err.message
          ? err.message
          : t('account_error');
    } finally {
      busy = false;
    }
  }

  async function load() {
    programmes = await client.select<Programme>(
      'foundation_programmes',
      'id,name,grade_band,pacing,length',
      `organisation_id=eq.${org}&order=name`
    );
    const ids = programmes.map((p) => p.id).join(',');
    assignments = ids
      ? await client.select<Assignment>(
          'foundation_programme_assignments',
          'id,programme_id,centre_id,class_id',
          `programme_id=in.(${ids})`
        )
      : [];
    if (open) await openProgramme(open);
  }

  async function openProgramme(id: string) {
    open = id;
    items = await client.select<ProgrammeItem>(
      'foundation_programme_lessons',
      'lesson_id,slot,note',
      `programme_id=eq.${id}&order=position`
    );
  }

  onMount(() => {
    void run(async () => {
      try {
        const res = await fetch('/programme-lessons.json');
        if (res.ok) {
          const data = (await res.json()) as { lessons: IndexLesson[]; caps: IndexCode[] };
          index = data.lessons;
          codes = data.caps;
        }
      } catch {
        // Offline: lesson ids show instead of titles.
      }
      // The foundation's own published lessons can join its programmes too (FO-c3).
      const own = await client.select<Parameters<typeof foundationIndex>[0][number]>(
        'foundation_lessons',
        'id,title,phase,grades,front',
        `organisation_id=eq.${org}&status=eq.published&order=title`
      );
      index = [...foundationIndex(own), ...index];
      await load();
    });
  });

  const create = () =>
    run(async () => {
      const id = await client.rpc<string>('save_foundation_programme', {
        p_org: org,
        p_id: null,
        p_name: newName.trim(),
        p_grade_band: newBand,
        p_pacing: newPacing,
        p_length: newLength
      });
      newName = '';
      open = id;
      await load();
    }, t('foundation_saved'));

  const saveLessons = () =>
    run(async () => {
      await client.rpc('set_programme_lessons', {
        p_programme: open,
        p_items: items.map((i) => ({
          lesson_id: i.lesson_id,
          slot: i.slot,
          note: i.note?.trim() || null
        }))
      });
      await openProgramme(open);
    }, t('foundation_saved'));

  const assign = () =>
    run(async () => {
      const [kind, id] = target.split(':');
      await client.rpc('assign_programme', {
        p_programme: open,
        p_centre: kind === 'centre' ? id : null,
        p_class: kind === 'class' ? id : null
      });
      target = '';
      await load();
    }, t('foundation_saved'));

  const unassign = (id: string) =>
    run(async () => {
      await client.rpc('unassign_programme', { p_assignment: id });
      await load();
    });

  const remove = () =>
    run(async () => {
      if (!confirm(t('foundation_programme_remove_confirm'))) return;
      await client.rpc('remove_foundation_programme', { p_programme: open });
      open = '';
      items = [];
      await load();
    });

  function add() {
    if (!adding) return;
    items = [...items, { lesson_id: adding, slot: null, note: null }];
    adding = '';
  }
</script>

<section class="programmes" aria-labelledby="fo-programmes">
  <h2 id="fo-programmes">{t('foundation_programmes')}</h2>
  {#if programmes.length === 0}<p>{t('foundation_programmes_none')}</p>{/if}
  <ul class="list">
    {#each programmes as p (p.id)}
      <li>
        <button
          type="button"
          class="plain"
          aria-expanded={open === p.id}
          onclick={() => run(() => openProgramme(p.id))}
        >
          {p.name}
        </button>
        · {p.grade_band} · {fill(t(`foundation_programme_length_${p.pacing}`), { n: p.length })}
        {#each assignments.filter((a) => a.programme_id === p.id) as a (a.id)}
          <span class="tag">{placeName(a)}</span>
        {/each}
      </li>
    {/each}
  </ul>

  {#if current}
    <article class="card" aria-labelledby="fo-programme-open">
      <h3 id="fo-programme-open">{current.name}</h3>
      {#if missing.length}
        <p class="error" role="alert">
          {fill(t('foundation_programme_missing'), { n: missing.length })}
        </p>
      {/if}
      <ol class="lessons">
        {#each items as item, i (item.lesson_id)}
          <li class:gone={missing.includes(item.lesson_id)}>
            {#if missing.includes(item.lesson_id)}
              <strong>{item.lesson_id}</strong> <span>{t('foundation_programme_gone')}</span>
            {:else}
              <a href={lessonHref(item.lesson_id)}>{title(item.lesson_id)}</a>
            {/if}
            {#if admin}
              <label for={`fo-slot-${i}`}>{t('foundation_programme_when')}</label>
              <select
                id={`fo-slot-${i}`}
                value={item.slot ?? ''}
                onchange={(e) => {
                  const v = e.currentTarget.value;
                  items[i] = { ...item, slot: v ? Number(v) : null };
                }}
              >
                <option value="">{t('foundation_programme_any_time')}</option>
                {#each Array.from({ length: current.length }, (_, k) => k + 1) as n (n)}
                  <option value={n}>{slotLabel(current, n)}</option>
                {/each}
              </select>
              <label for={`fo-note-${i}`}>{t('foundation_programme_note')}</label>
              <input
                id={`fo-note-${i}`}
                maxlength="500"
                value={item.note ?? ''}
                oninput={(e) => (items[i] = { ...item, note: e.currentTarget.value })}
              />
              <span class="actions">
                <button
                  type="button"
                  class="plain"
                  disabled={i === 0}
                  aria-label={fill(t('foundation_programme_up'), { name: title(item.lesson_id) })}
                  onclick={() => (items = move(items, i, -1))}
                >
                  ↑
                </button>
                <button
                  type="button"
                  class="plain"
                  disabled={i === items.length - 1}
                  aria-label={fill(t('foundation_programme_down'), { name: title(item.lesson_id) })}
                  onclick={() => (items = move(items, i, 1))}
                >
                  ↓
                </button>
                <button
                  type="button"
                  class="plain danger"
                  onclick={() => (items = items.filter((_, k) => k !== i))}
                >
                  {t('foundation_programme_take_out')}
                </button>
              </span>
            {:else}
              {#if item.slot}<span> · {slotLabel(current, item.slot)}</span>{/if}
              {#if item.note}<p class="note">{item.note}</p>{/if}
            {/if}
          </li>
        {/each}
      </ol>

      {#if admin}
        <label for="fo-add-lesson">{t('foundation_programme_add')}</label>
        <select id="fo-add-lesson" bind:value={adding}>
          <option value="">{t('foundation_programme_choose')}</option>
          {#each choices as l (l.id)}<option value={l.id}>{l.title}</option>{/each}
        </select>
        <button type="button" class="plain" disabled={!adding} onclick={add}>
          {t('foundation_programme_add_button')}
        </button>
        <button type="button" class="button" disabled={busy} onclick={saveLessons}>
          {t('foundation_programme_save')}
        </button>
      {/if}

      {#if coverage}
        <details>
          <summary>
            {fill(t('foundation_programme_caps'), {
              covered: coverage.covered.length,
              all: coverage.covered.length + coverage.open.length
            })}
          </summary>
          <h4>{t('foundation_programme_caps_covered')}</h4>
          <ul>
            {#each coverage.covered as c (c.code.code)}
              <li>
                <strong>{c.code.code}</strong>
                {c.code.summary} · {c.lessons.map(title).join(', ')}
              </li>
            {:else}
              <li>{t('foundation_programme_caps_none')}</li>
            {/each}
          </ul>
          <h4>{t('foundation_programme_caps_open')}</h4>
          <ul>
            {#each coverage.open as c (c.code)}
              <li><strong>{c.code}</strong> {c.summary}</li>
            {/each}
          </ul>
        </details>
      {/if}

      {#if admin}
        <h4>{t('foundation_programme_assigned')}</h4>
        <ul>
          {#each assignments.filter((a) => a.programme_id === current.id) as a (a.id)}
            <li>
              {placeName(a)}
              <button type="button" class="plain danger" onclick={() => unassign(a.id)}>
                {t('foundation_programme_unassign')}
              </button>
            </li>
          {:else}
            <li>{t('foundation_programme_unassigned')}</li>
          {/each}
        </ul>
        <label for="fo-assign">{t('foundation_programme_assign_to')}</label>
        <select id="fo-assign" bind:value={target}>
          <option value="">{t('foundation_programme_choose')}</option>
          {#each centres as c (c.id)}
            <option value={`centre:${c.id}`}>
              {fill(t('foundation_programme_at_centre'), { name: c.name })}
            </option>
          {/each}
          {#each classes as k (k.id)}<option value={`class:${k.id}`}>{k.name}</option>{/each}
        </select>
        <button type="button" class="button" disabled={busy || !target} onclick={assign}>
          {t('foundation_programme_assign')}
        </button>
        <button type="button" class="plain danger" disabled={busy} onclick={remove}>
          {t('foundation_programme_remove')}
        </button>
      {/if}
    </article>
  {/if}

  {#if admin}
    <form
      onsubmit={(e) => {
        e.preventDefault();
        void create();
      }}
    >
      <h3>{t('foundation_programme_new')}</h3>
      <label for="fo-prog-name">{t('foundation_programme_name')}</label>
      <input id="fo-prog-name" minlength="2" maxlength="80" required bind:value={newName} />
      <label for="fo-prog-band">{t('foundation_programme_band')}</label>
      <select id="fo-prog-band" bind:value={newBand}>
        {#each GRADE_BANDS as b (b)}<option value={b}>{b}</option>{/each}
      </select>
      <label for="fo-prog-pacing">{t('foundation_programme_pacing')}</label>
      <select
        id="fo-prog-pacing"
        bind:value={newPacing}
        onchange={() => (newLength = newPacing === 'terms' ? 4 : 40)}
      >
        <option value="terms">{t('foundation_programme_pacing_terms')}</option>
        <option value="weeks">{t('foundation_programme_pacing_weeks')}</option>
      </select>
      <label for="fo-prog-length">{t('foundation_programme_length')}</label>
      <input
        id="fo-prog-length"
        type="number"
        min="1"
        max={newPacing === 'terms' ? 4 : 52}
        required
        bind:value={newLength}
      />
      <button type="submit" class="button" disabled={busy}>{t('foundation_programme_make')}</button>
    </form>
  {/if}
  <p role="status">{message}</p>
</section>

<style>
  .programmes form,
  .programmes article {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    max-width: 24rem;
    margin-block: var(--space-4);
  }
  .programmes input,
  .programmes select {
    max-width: 100%;
    font: inherit;
    padding: 0.6rem;
    min-height: 44px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  .programmes button {
    min-height: 44px;
    min-width: 44px;
    justify-self: start;
  }
  .lessons li {
    display: grid;
    gap: var(--space-2);
    margin-block: var(--space-4);
    overflow-wrap: anywhere;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .tag {
    display: inline-block;
    margin-inline-start: var(--space-2);
    padding: 0 var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  .gone {
    border-inline-start: 4px solid var(--color-error);
    padding-inline-start: var(--space-2);
  }
  summary {
    min-height: 44px;
    display: flex;
    align-items: center;
    cursor: pointer;
  }
</style>
