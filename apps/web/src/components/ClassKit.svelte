<script lang="ts">
  // Class kit (robot-parts-next spec §2.3): choose lessons, the number of learners and the group
  // size; the shopping list counts each part by how it's shared and prints on one A4 page. Works
  // without an account; a signed-in teacher can take a class's size from their classes. Nothing
  // is sent anywhere: the lessons chosen live in the address so the list can be shared.
  import { browserClient } from '../account/client';
  import { classKit, lessonsFromQuery, type KitNeed, type KitPart } from '../parts/kit';

  interface KitLesson {
    id: string;
    title: string;
    group: string;
    needs: KitNeed[];
  }
  interface Props {
    labels: Record<string, string>;
    lessons: KitLesson[];
    parts: (KitPart & { name: string })[];
    /** Accounts are on: offer the signed-in teacher's class sizes. */
    accounts: boolean;
  }
  let { labels, lessons, parts, accounts }: Props = $props();
  const t = (key: string, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce(
      (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );

  const catalogue = new Map(parts.map((p) => [p.id, p]));
  const name = (id: string) => catalogue.get(id)?.name ?? id;
  const known = new Set(lessons.map((l) => l.id));
  const groups = [...new Set(lessons.map((l) => l.group))];

  let chosen = $state<string[]>(lessonsFromQuery(location.search, known));
  let learners = $state(30);
  let groupSize = $state(4);
  let classes = $state<{ name: string; size: number }[]>([]);

  const kit = $derived(
    classKit(
      lessons.filter((l) => chosen.includes(l.id)),
      catalogue,
      learners,
      groupSize
    )
  );
  const rand = ([lo, hi]: [number, number]) => (lo === hi ? `R${lo}` : `R${lo}–R${hi}`);
  const per = (p: KitPart) =>
    t(
      p.per === 'learner'
        ? 'kit_per_learner'
        : p.per === 'group'
          ? 'kit_per_group'
          : 'kit_per_class'
    );

  // Keep the chosen lessons in the address (shareable, and the Back button keeps them).
  $effect(() => {
    // Lesson ids are lower-case words and digits, so the commas can stay readable.
    const search = chosen.length ? `?lessons=${chosen.join(',')}` : '';
    history.replaceState(history.state, '', `${location.pathname}${search}${location.hash}`);
  });

  // A signed-in teacher's classes, for their sizes only (counts, no names of learners).
  $effect(() => {
    if (!accounts) return;
    const client = browserClient();
    void (async () => {
      try {
        if (!(await client.session())) return;
        const rows = await client.select<{ name: string; class_learners: unknown[] }>(
          'classes',
          'name,class_learners(learner_id)'
        );
        classes = rows
          .map((r) => ({ name: r.name, size: r.class_learners.length }))
          .filter((c) => c.size > 0);
      } catch {
        // Offline or signed out: type the number instead.
      }
    })();
  });
</script>

<form class="kit-form" onsubmit={(e) => e.preventDefault()}>
  <fieldset>
    <legend>{t('kit_lessons')}</legend>
    <p class="muted">{t('kit_chosen', { n: chosen.length })}</p>
    {#each groups as group (group)}
      <details open={lessons.some((l) => l.group === group && chosen.includes(l.id))}>
        <summary>{group}</summary>
        <ul>
          {#each lessons.filter((l) => l.group === group) as l (l.id)}
            <li>
              <label class="check">
                <input type="checkbox" value={l.id} bind:group={chosen} />
                {l.title}
              </label>
            </li>
          {/each}
        </ul>
      </details>
    {/each}
  </fieldset>
  <div class="numbers">
    <label>
      {t('kit_learners')}
      <input type="number" min="1" max="500" inputmode="numeric" bind:value={learners} />
    </label>
    <label>
      {t('kit_group_size')}
      <input type="number" min="1" max="10" inputmode="numeric" bind:value={groupSize} />
    </label>
    {#if classes.length}
      <label>
        {t('kit_my_class')}
        <select
          onchange={(e) => {
            const n = Number((e.currentTarget as HTMLSelectElement).value);
            if (n) learners = n;
          }}
        >
          <option value="">—</option>
          {#each classes as c, i (i)}
            <option value={c.size}>{t('kit_class_option', { name: c.name, n: c.size })}</option>
          {/each}
        </select>
      </label>
    {/if}
  </div>
</form>

<section class="kit-list" aria-labelledby="kit-list-title" aria-live="polite">
  <h2 id="kit-list-title">{t('kit_list_title')}</h2>
  {#if kit.lines.length === 0 && kit.also.length === 0}
    <p class="muted">{t('kit_none')}</p>
  {:else}
    <p class="summary">
      {t('kit_summary', { learners, groups: kit.groups })}
    </p>
    <ol class="print-only">
      {#each lessons.filter((l) => chosen.includes(l.id)) as l (l.id)}
        <li>{l.title}</li>
      {/each}
    </ol>
    <ul class="lines">
      {#each kit.lines as line (line.part.id)}
        <li>
          <strong>{line.count} × {name(line.part.id)}</strong>
          <span class="muted"> ({per(line.part)})</span>
          {#if line.substitute}
            <span class="muted"> · {t('lesson_substitute', { substitute: line.substitute })}</span>
          {/if}
          <span class="price"> · {rand(line.cost)}</span>
        </li>
      {/each}
    </ul>
    {#if kit.real[1] > 0}
      <p class="totals">
        <strong>
          {t('lesson_parts_totals', { stand_ins: rand(kit.standIns), real: rand(kit.real) })}
        </strong>
      </p>
    {/if}
    {#if kit.adultHelp.length}
      <p class="adult" role="note">
        {t('kit_adult', { parts: kit.adultHelp.map((p) => name(p.id)).join(', ') })}
      </p>
    {/if}
    {#if kit.also.length}
      <h3>{t('kit_also')}</h3>
      <ul>
        {#each kit.also as a (a.item)}
          <li>{a.qty} × {a.item}</li>
        {/each}
      </ul>
    {/if}
    <p class="muted small">{t('kit_rule')} {t('lesson_parts_unpriced')}</p>
    <p class="no-print">
      <button type="button" class="button" onclick={() => window.print()}>{t('kit_print')}</button>
    </p>
  {/if}
</section>

<style>
  fieldset {
    border: 0;
    padding: 0;
    margin: 0 0 1rem;
  }

  legend {
    font-weight: 700;
  }

  details ul {
    list-style: none;
    padding-left: 0.5rem;
  }

  summary {
    cursor: pointer;
    font-weight: 600;
    padding: 0.4rem 0;
  }

  .check {
    display: flex;
    gap: 0.5rem;
    align-items: flex-start;
    padding: 0.35rem 0;
  }

  .check input {
    min-width: 1.25rem;
    min-height: 1.25rem;
  }

  .numbers {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 1.25rem;
  }

  .numbers label {
    display: grid;
    gap: 0.25rem;
  }

  .numbers input {
    width: 7rem;
    font: inherit;
    padding: 0.4rem;
  }

  .lines {
    padding-left: 1.1rem;
  }

  .lines li {
    margin: 0.35rem 0;
  }

  .adult {
    border-left: 4px solid var(--warning, #b25e09);
    padding-left: 0.6rem;
  }

  .small {
    font-size: 0.9rem;
  }

  button.button {
    border: 0;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .print-only {
    display: none;
  }

  @media print {
    .kit-form,
    .no-print {
      display: none;
    }

    .print-only {
      display: block;
    }
  }
</style>
