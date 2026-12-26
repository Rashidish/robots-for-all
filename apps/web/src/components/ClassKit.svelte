<script lang="ts">
  // Class kit (robot-parts-next spec §2.3): choose lessons, the number of learners and the group
  // size; the shopping list counts each part by how it's shared and prints on one A4 page. Works
  // without an account; a signed-in teacher can take a class's size from their classes. Nothing
  // is sent anywhere: the lessons chosen live in the address so the list can be shared.
  import { browserClient } from '../account/client';
  import { currentLearner } from '../learner/sessions';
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
    parts: (KitPart & {
      name: string;
      buy: { name: string; url: string; draft: boolean }[];
    })[];
    /** Accounts are on: offer the signed-in teacher's class sizes. */
    accounts: boolean;
    /** The price list is on (modules MOD-g4aq): off, no prices or totals. */
    prices?: boolean;
  }
  let { labels, lessons, parts, accounts, prices = true }: Props = $props();
  const t = (key: string, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce(
      (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );

  const catalogue = new Map(parts.map((p) => [p.id, p]));
  const name = (id: string) => catalogue.get(id)?.name ?? id;
  const known = new Set(lessons.map((l) => l.id));
  const groups = [...new Set(lessons.map((l) => l.group))];

  // Where to buy is for adults (spec §2.6): hidden while a child is using this phone.
  const adult = (() => {
    try {
      return currentLearner(sessionStorage, Date.now()) === null;
    } catch {
      return true;
    }
  })();
  const buyOf = (id: string) => (adult ? (catalogue.get(id)?.buy ?? []) : []);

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
  // Each shop once, with the parts on this list it has (spec §2.6).
  const shops = $derived.by(() => {
    const byShop: { name: string; url: string; draft: boolean; parts: string[] }[] = [];
    for (const line of kit.lines)
      for (const l of buyOf(line.part.id)) {
        let shop = byShop.find((x) => x.name === l.name);
        if (!shop) {
          shop = { name: l.name, url: `${new URL(l.url).origin}/`, draft: l.draft, parts: [] };
          byShop.push(shop);
        }
        shop.parts.push(name(line.part.id));
      }
    return byShop;
  });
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
  <fieldset class="card">
    <legend>{t('kit_lessons')}</legend>
    <p><span class="chip">{t('kit_chosen', { n: chosen.length })}</span></p>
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
  <div class="numbers card">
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

<section class="kit-list card" aria-labelledby="kit-list-title" aria-live="polite">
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
          {#if prices}<span class="price"> · {rand(line.cost)}</span>{/if}
          {#if buyOf(line.part.id).length}
            <details class="buy no-print">
              <summary>{t('buy_title')}</summary>
              {#if line.substitute}
                <p>{t('buy_free_first', { substitute: line.substitute })}</p>
              {/if}
              <ul>
                {#each buyOf(line.part.id) as l (l.url)}
                  <li>
                    <a href={l.url} rel="external noopener">{l.name}</a>
                    {#if l.draft}<span class="muted"> ({t('buy_unchecked')})</span>{/if}
                    <br /><small class="muted">{t('buy_leaves')}</small>
                  </li>
                {/each}
              </ul>
            </details>
          {/if}
        </li>
      {/each}
    </ul>
    {#if prices && kit.real[1] > 0}
      <p class="totals">
        <strong>
          {t('lesson_parts_totals', { stand_ins: rand(kit.standIns), real: rand(kit.real) })}
        </strong>
      </p>
    {/if}
    {#if shops.length}
      <details class="buy">
        <summary>{t('buy_all_title')}</summary>
        <p><small class="muted">{t('buy_leaves')}</small></p>
        <ul>
          {#each shops as shop (shop.name)}
            <li>
              <a href={shop.url} rel="external noopener">{shop.name}</a>
              {#if shop.draft}<span class="muted"> ({t('buy_unchecked')})</span>{/if}: {shop.parts.join(
                ', '
              )}
            </li>
          {/each}
        </ul>
      </details>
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
    <p class="muted small">{t('kit_rule')}{prices ? ` ${t('lesson_parts_unpriced')}` : ''}</p>
    <p class="no-print">
      <button type="button" class="button" onclick={() => window.print()}>{t('kit_print')}</button>
    </p>
  {/if}
</section>

<style>
  fieldset {
    margin: 0 0 1rem;
    min-inline-size: 0;
  }

  .numbers {
    margin-block-end: 1rem;
  }

  .kit-list h2 {
    margin-top: 0;
  }

  .chip {
    display: inline-block;
    padding: 0.125rem var(--space-2);
    border-radius: 999px;
    background: var(--color-gold-tint);
    color: var(--color-on-gold);
    font-size: 0.8125rem;
    font-weight: 700;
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
    list-style: none;
    padding: 0;
  }

  .lines li {
    padding-block: var(--space-2);
    border-block-start: 1px solid var(--color-border);
  }

  /* A warning (brand §2.6): gold tint with gold ink, the gold bar beside it. */
  .adult {
    padding: var(--space-2) var(--space-3);
    border-left: 4px solid var(--color-gold);
    border-radius: var(--radius-card);
    background: var(--color-gold-tint);
    color: var(--color-on-gold);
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

  .buy summary {
    cursor: pointer;
    text-decoration: underline;
  }

  .buy ul {
    padding-left: 1.1rem;
  }

  @media print {
    .card {
      border: 0;
      padding: 0;
    }

    .kit-form,
    .no-print {
      display: none;
    }

    .print-only {
      display: block;
    }
  }
</style>
