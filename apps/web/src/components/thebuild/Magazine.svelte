<script lang="ts">
  // The Build · for learners (docs/specs/the-build.md TB-1 to TB-4, TB-8): the eight A5 pages,
  // drawn from an issue's fixed slots. A slot left empty closes up (TB-3, packages/thebuild
  // layout()); no placeholder text is ever drawn. Pages are paper: white, or the night backdrop
  // for the cover and back cover (brand §10), whatever the device's dark mode. Every size is in
  // A5 units (a page is 560 wide), so a page reads the same on a phone, a projector and paper.
  // Actions are lines in petrol ("Try it → Lessons › …"), never buttons and never off our app.
  import type { Learners, Level, PictureSlot } from '../../../../../packages/thebuild/src/issue';
  import { layout, LEVEL_NAMES, LEVELS } from '../../../../../packages/thebuild/src/issue';
  import type { Special } from '../../../../../packages/thebuild/src/special';

  interface Props {
    labels: Record<string, string>;
    issue: Learners;
    /** YYYY-MM */
    month: string;
    number: number;
    lang: string;
    pictures: Partial<Record<PictureSlot, { src: string; alt: string }>>;
    /** Pages to draw (1 to 8); all by default. */
    only?: number[] | null;
    sample?: boolean;
    /** Two pages side by side, as a printed magazine opens (the flipbook on a wide screen). */
    spread?: boolean;
    /** A special edition (TB-21): its four pages are drawn instead of the monthly eight. */
    special?: Special | null;
  }
  let {
    labels,
    issue,
    month,
    number,
    lang,
    pictures,
    only = null,
    sample = false,
    spread = false,
    special = null
  }: Props = $props();

  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t(key));
  const shown = (n: number) => !only || only.includes(n);

  const date = $derived(new Date(`${month}-01T12:00:00Z`));
  const monthName = $derived(
    new Intl.DateTimeFormat(lang, { month: 'long', timeZone: 'UTC' }).format(date)
  );
  const monthYear = $derived(
    new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date)
  );
  const shortDate = (iso: string) =>
    new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
      new Date(`${iso}T12:00:00Z`)
    );
  const view = $derived(layout(issue));
  const worldName = (id: string) => t(`world_${id.replaceAll('-', '_')}_name`);
  // Starter · Pro · Expert stay in English in every language (hand-off v1.6 §3e.5).
  const levelName = (l: Level) => LEVEL_NAMES[l];
  const paragraphs = (s: string) => s.split(/\n\s*\n/).filter((p) => p.trim());
  const PLACES = ['build_place_one', 'build_place_two', 'build_place_three'];
  const story = $derived(paragraphs(issue.story.body));
  const TITLES = [
    'build_cover_story',
    'build_inside',
    'build_did',
    'build_cover_story',
    'build_how',
    'build_robot',
    'build_missions',
    'build_back'
  ];
  // "Page 3 of 8: Learners who did it" (hand-off §3c).
  const answers = $derived(
    `${issue.back.quiz.map((q, i) => `${i + 1}. ${q.a}`).join(' · ')} · ${t('build_answer_bug')} ${issue.back.bug.answer}`
  );
  const pageLabel = (n: number) => fill('build_page', { n, title: t(TITLES[n - 1] ?? '') });

  // The special edition's four pages (TB-21, hand-off §2b).
  const SPECIAL_TITLES = [
    'build_special_cover',
    'build_special_story',
    'build_special_run',
    'build_back'
  ];
  const specialLabel = (n: number) =>
    fill('build_page_special', { n, title: t(SPECIAL_TITLES[n - 1] ?? '') });
  const specialStory = $derived(special ? paragraphs(special.story.body) : []);
  const eventDate = $derived(
    special?.event.date
      ? new Intl.DateTimeFormat(lang, {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC'
        }).format(new Date(`${special.event.date}T12:00:00Z`))
      : ''
  );
  const trailPoints = $derived(
    special ? special.run.trail.map((p) => `${String(p.x)},${String(p.y)}`).join(' ') : ''
  );
</script>

<div class={spread ? 'magazine spread' : 'magazine'} {lang}>
  {#if special}
    {#if shown(1)}
      <article class="page night cover" aria-label={specialLabel(1)}>
        {#if pictures.cover}
          <img class="cover-picture" src={pictures.cover.src} alt={pictures.cover.alt} />
        {/if}
        <div class="cover-top">
          <img class="logo" src="/icons/logo-reverse.svg" alt="Robots For All" />
          <span class="free">{t('build_free')}</span>
        </div>
        <img class="masthead" src="/thebuild/masthead.svg" alt="The Build" />
        <p class="by">
          <em>{t('build_by')}</em>
          <span class="build-chip gold">{fill('build_special_chip', { date: eventDate })}</span>
        </p>
        <div class="cover-foot">
          <p class="special-band">{fill('build_special_band', { event: special.event.name })}</p>
          <h1 class="cover-line">{special.cover.line}</h1>
          <p class="deck">{special.cover.deck}</p>
          <ul class="teasers">
            <li>
              <span class="gold-text">{t('build_special_teaser_results')}</span>
              {t('build_special_teaser_results_text')}
            </li>
            <li>
              <span class="aqua-text">{t('build_special_teaser_run')}</span>
              {t('build_special_teaser_run_text')}
            </li>
            <li>
              <span class="lilac-text">{t('build_special_teaser_turn')}</span>
              {t('build_special_teaser_turn_text')}
            </li>
          </ul>
        </div>
      </article>
    {/if}

    {#if shown(2)}
      <article class="page paper left tab-gold" aria-label={specialLabel(2)}>
        <header class="head" aria-hidden="true">
          <span>{t('build_running_head')}</span><span>{special.event.name}</span>
        </header>
        <p class="kicker petrol">
          {fill('build_special_kicker', { event: special.event.name, date: eventDate })}
        </p>
        <h2 class="title big">{special.story.headline}</h2>
        <p class="standfirst special-standfirst">{special.story.standfirst}</p>
        <div class="columns">
          {#each specialStory as p, i (i)}
            <p class={i === 0 ? 'drop' : ''}>{p}</p>
          {/each}
        </div>
        <h3 class="visually-hidden">{t('build_special_numbers')}</h3>
        <ul class="big-numbers">
          {#each special.story.numbers as n, i (i)}
            <li><strong>{n.value}</strong><span>{n.label}</span></li>
          {/each}
        </ul>
        {#if special.story.quote}
          <blockquote class="pull">
            “{special.story.quote}”
            <footer class="quote-by">{special.story.quoteBy}</footer>
          </blockquote>
        {/if}
        <h3 class="headline">{t('build_special_tips')}</h3>
        <p class="special-note">{t('build_special_tips_intro')}</p>
        <ol class="steps">
          {#each special.story.tips as tip, i (i)}
            <li><span class="step-num" aria-hidden="true">{i + 1}</span><span>{tip}</span></li>
          {/each}
        </ol>
        <footer class="foot">
          <span class="folio" aria-hidden="true">2</span>{#if sample}<span>
              {t('build_sample')}
            </span>{/if}
        </footer>
      </article>
    {/if}

    {#if shown(3)}
      <article class="page paper right tab-petrol" aria-label={specialLabel(3)}>
        <header class="head" aria-hidden="true">
          <span>{t('build_running_head')}</span><span>{eventDate}</span>
        </header>
        <p class="kicker petrol">{t('build_special_teaser_run')}</p>
        <h2 class="title">{t('build_special_run')}</h2>
        <div class="run-grid">
          <div class="world run-world">
            <img
              src={`/build/worlds/${special.event.world}.svg`}
              alt={fill('build_special_world_alt', { world: worldName(special.event.world) })}
            />
            {#if special.run.size && special.run.trail.length > 1}
              <!-- prettier-ignore -->
              <svg class="trail" viewBox={`0 0 ${String(special.run.size.w)} ${String(special.run.size.h)}`} preserveAspectRatio="none" aria-hidden="true"><!-- not an icon: the winning run over the world -->
                <polyline points={trailPoints} />
              </svg>
            {/if}
            <span class="world-tag">
              {fill('build_world', { world: worldName(special.event.world) })}
            </span>
          </div>
          <div>
            <h3 class="headline">{t('build_special_missions')}</h3>
            <ol class="run-missions">
              {#each special.run.missions as m, i (i)}<li>{m}</li>{/each}
            </ol>
          </div>
        </div>
        <table class="results">
          <caption class="headline">{t('build_special_results')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('build_special_place')}</th>
              <th scope="col">{t('build_special_team')}</th>
              <th scope="col">{t('build_special_where')}</th>
              <th scope="col">{t('build_special_time')}</th>
              <th scope="col">{t('build_special_points')}</th>
            </tr>
          </thead>
          <tbody>
            {#each special.run.results as r, i (i)}
              <tr class={r.rank === 1 ? 'winner' : ''}>
                <td>{r.rank}</td>
                <th scope="row">
                  {r.team}{#if r.rank === 1}<span class="visually-hidden">
                      · {t('build_special_winner')}
                    </span>{/if}
                </th>
                <td>{r.where}</td>
                <td>{r.time}</td>
                <td>{r.points}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        <p class="special-note">{fill('build_special_scoring', { rule: special.run.scoring })}</p>
        <footer class="foot">
          {#if sample}<span>{t('build_sample')}</span>{/if}<span class="folio" aria-hidden="true">
            3
          </span>
        </footer>
      </article>
    {/if}

    {#if shown(4)}
      <article class="page night back-cover" aria-label={specialLabel(4)}>
        <header class="head on-night" aria-hidden="true">
          <span>{t('build_running_head')}</span><span>{t('build_back')}</span>
        </header>
        <p class="kicker gold-text">{t('build_your_turn')}</p>
        <h2 class="title on-night">{t('build_special_turn_title')}</h2>
        <p>{fill('build_special_turn_body', { world: worldName(special.event.world) })}</p>
        <p class="mission-meta">
          {#each LEVELS as l (l)}<span class={`build-chip level-${l}`}>{levelName(l)}</span>{/each}
        </p>
        {#if special.back.record}
          <p class="record-line">
            <strong>{t('build_special_record')}:</strong>
            {special.back.record}
          </p>
        {/if}
        <p>
          <a class="try on-night" href={`/code/#world=${special.event.world}`}>
            {fill('build_play', { world: worldName(special.event.world) })}
          </a>
        </p>
        <h3 class="headline on-night">{t('build_special_thanks')}</h3>
        <ul class="thanks">
          {#each special.back.teams as team, i (i)}<li>{team}</li>{/each}
        </ul>
        <p>{t('build_special_thanks_line')}</p>
        <div class="next">
          <p class="kicker lilac-text">{t('build_special_next')}</p>
          <h3 class="title on-night">{special.back.next.headline}</h3>
          <p><em>{special.back.next.deck}</em></p>
          {#if special.back.next.link}
            <p>
              <a class="try on-night" href={special.back.next.link.href}>
                {fill('build_try', { where: special.back.next.link.label })}
              </a>
            </p>
          {/if}
        </div>
        <footer class="back-foot">
          <img class="stacked" src="/icons/logo-stacked-reverse.svg" alt="Robots For All" />
          <div>
            <p class="serif"><em>{t('build_tagline')}</em></p>
            <p>{t('build_footer')}</p>
            {#if sample}<p class="sample-note">{t('build_sample')}</p>{/if}
          </div>
        </footer>
      </article>
    {/if}
  {:else}
    {#if shown(1)}
      <article class="page night cover" aria-label={pageLabel(1)}>
        {#if pictures.cover}
          <img class="cover-picture" src={pictures.cover.src} alt={pictures.cover.alt} />
        {/if}
        <div class="cover-top">
          <img class="logo" src="/icons/logo-reverse.svg" alt="Robots For All" />
          <span class="free">{t('build_free')}</span>
        </div>
        <!-- The parts masthead (brand/newsletter/the-build-masthead.svg): one picture, one name. -->
        <img class="masthead" src="/thebuild/masthead.svg" alt="The Build" />
        <p class="by">
          <em>{t('build_by')}</em>
          <span class="build-chip gold">{fill('build_issue', { number, month: monthYear })}</span>
        </p>
        <div class="cover-foot">
          <p class="kicker gold-text">{t('build_cover_story')}</p>
          <h1 class="cover-line">{issue.cover.line}</h1>
          <p class="deck">{issue.cover.deck}</p>
          <ul class="teasers">
            {#if view.winners}
              <li>
                <span class="gold-text">{t('build_teaser_winners')}</span>
                {view.winners.title}
              </li>
            {/if}
            <li>
              <span class="aqua-text">{t('build_teaser_build')}</span>
              {t('build_teaser_levels')}
            </li>
            {#if issue.maker}
              <li>
                <span class="lilac-text">{t('build_teaser_meet')}</span>
                {t('build_teaser_maker')}
              </li>
            {/if}
          </ul>
        </div>
      </article>
    {/if}

    {#if shown(2)}
      <article class="page paper left tab-blue" aria-label={pageLabel(2)}>
        <header class="head" aria-hidden="true">
          <span>{t('build_running_head')}</span><span>{monthYear}</span>
        </header>
        <div class="inside">
          <div>
            <h2 class="title">{t('build_inside')}</h2>
            <ol class="contents">
              <li>
                <span class="num">3</span>
                <span>
                  <strong>{t('build_did')}</strong>
                  {[
                    issue.did.items.length ? issue.did.headline : '',
                    issue.maker ? t('build_maker') : ''
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </li>
              <li>
                <span class="num">4</span>
                <span><strong>{t('build_cover_story')}</strong> {issue.story.headline}</span>
              </li>
              <li>
                <span class="num">6</span>
                <span><strong>{t('build_robot')}</strong> {issue.robot.headline}</span>
              </li>
              <li>
                <span class="num">7</span>
                <span><strong>{t('build_missions')}</strong> {t('build_missions_sub')}</span>
              </li>
              <li>
                <span class="num">8</span>
                <span><strong>{t('build_back')}</strong> {t('build_back_sub')}</span>
              </li>
            </ol>
          </div>
          <aside class="note">
            <p class="kicker petrol">{t('build_note')}</p>
            {#each paragraphs(issue.note) as p, i (i)}
              <p class={i === 0 ? 'serif' : ''}>{p}</p>
            {/each}
            <p class="sign"><em>{t('build_note_sign')}</em></p>
          </aside>
        </div>
        {#if view.newsColumns.some((c) => c.length)}
          <div class="section">
            <div class="section-head">
              <h2 class="title small">{t('build_news')}</h2>
              <span class="tag">{t('build_news_tag')}</span>
            </div>
            <div class="news">
              {#each view.newsColumns as column, c (c)}
                <div class="column">
                  {#each column as n, i (i)}
                    <article class="story-item">
                      <p class="kicker blue">{n.place}</p>
                      <h3 class="headline">{n.headline}</h3>
                      <p>{n.body}</p>
                      <p class="source">{fill('build_from', { source: n.source })}</p>
                    </article>
                  {/each}
                </div>
              {/each}
            </div>
          </div>
        {/if}
        <footer class="foot">
          <span class="folio" aria-hidden="true">2</span>{#if sample}<span>
              {t('build_sample')}
            </span>{/if}
        </footer>
      </article>
    {/if}

    {#if shown(3)}
      <article class="page paper right tab-petrol" aria-label={pageLabel(3)}>
        <header class="head" aria-hidden="true">
          <span>{t('build_running_head')}</span><span>{monthYear}</span>
        </header>
        {#if issue.did.items.length}
          <p class="kicker petrol">{t('build_did')}</p>
          <h2 class="title">{issue.did.headline}</h2>
          <p class="standfirst">{issue.did.standfirst}</p>
          <ol class="did">
            {#each view.did as d, i (i)}
              <li class={`did-${i + 1}`}>
                <span class="big-num" aria-hidden="true">{i + 1}</span>
                <div>
                  <p class="kicker">{d.kicker}</p>
                  <h3 class="headline">{d.headline}</h3>
                  <p>{d.body}</p>
                  {#if d.names?.length}
                    <p class="did-names">
                      {fill('build_did_names', { names: d.names.join(', ') })}
                    </p>
                  {/if}
                  <p class="source">{fill('build_from', { source: d.source })}</p>
                </div>
              </li>
            {/each}
          </ol>
          <p class="names">
            <strong>{t('build_names_ask')}</strong>{view.namesShort
              ? ''
              : ` ${t('build_names_rule')}`}
          </p>
        {/if}
        {#if issue.maker}
          <div class={view.makerGrows ? 'maker grows' : 'maker'}>
            {#if pictures.maker}
              <img src={pictures.maker.src} alt={pictures.maker.alt} />
            {/if}
            <div>
              <p class="kicker petrol">{t('build_maker')}</p>
              <h3 class="headline">{issue.maker.name}</h3>
              <p>{issue.maker.job}</p>
              {#if issue.maker.quote}<p class="quote">“{issue.maker.quote}”</p>{/if}
            </div>
          </div>
        {/if}
        <footer class="foot">
          {#if sample}<span>{t('build_sample')}</span>{/if}<span class="folio" aria-hidden="true">
            3
          </span>
        </footer>
      </article>
    {/if}

    {#if shown(4)}
      <article class="page paper left spread-left" aria-label={pageLabel(4)}>
        <div class="spread-picture">
          {#if pictures.story}
            <img class="half first" src={pictures.story.src} alt={pictures.story.alt} />
          {/if}
          <header class="head on-night" aria-hidden="true">
            <span>{t('build_running_head')}</span><span>{t('build_cover_story')}</span>
          </header>
        </div>
        <div class="spread-text">
          <p class="kicker gold-ink">{t('build_cover_story')}</p>
          <h2 class="title big">{issue.story.headline}</h2>
          <p class="standfirst">{issue.story.standfirst}</p>
          {#if view.byline}
            <p class="byline">{fill('build_words', { byline: issue.story.byline })}</p>
          {/if}
          <div class="columns">
            {#each story as p, i (i)}
              <p class={i === 0 ? 'drop' : ''}>{p}</p>
            {/each}
          </div>
        </div>
        <footer class="foot">
          <span class="folio" aria-hidden="true">4</span>{#if sample}<span>
              {t('build_sample')}
            </span>{/if}
        </footer>
      </article>
    {/if}

    {#if shown(5)}
      <article class="page paper right spread-right" aria-label={pageLabel(5)}>
        <div class="spread-picture">
          {#if pictures.story}
            <img class="half second" src={pictures.story.src} alt="" />
          {/if}
          <header class="head on-night" aria-hidden="true">
            <span>{monthYear}</span><span>{t('build_tagline')}</span>
          </header>
        </div>
        <div class="spread-text">
          <h2 class="title small">{t('build_how')}</h2>
          <ol class="steps">
            {#each issue.story.steps as s, i (i)}
              <li>
                <span class="step-num" aria-hidden="true">{i + 1}</span><span>
                  <strong>{s.title}.</strong>
                  {s.body}
                </span>
              </li>
            {/each}
          </ol>
          {#if issue.story.quote}
            <blockquote class="pull">“{issue.story.quote}”</blockquote>
          {/if}
          <p class="source">{fill('build_from', { source: issue.story.source })}</p>
          {#each issue.story.links as k, i (i)}
            <p><a class="try" href={k.href}>{fill('build_try', { where: k.label })}</a></p>
          {/each}
        </div>
        <footer class="foot">
          {#if sample}<span>{t('build_sample')}</span>{/if}<span class="folio" aria-hidden="true">
            5
          </span>
        </footer>
      </article>
    {/if}

    {#if shown(6)}
      <article class="page paper left tab-violet" aria-label={pageLabel(6)}>
        <header class="head" aria-hidden="true">
          <span>{t('build_running_head')}</span><span>{monthYear}</span>
        </header>
        <div class="robot-top">
          <div>
            <p class="kicker violet">{t('build_robot')}</p>
            <h2 class="title">{issue.robot.headline}</h2>
            {#if view.robotStandfirst}<p class="standfirst">{issue.robot.standfirst}</p>{/if}
          </div>
          <figure class="cutout">
            {#if pictures.robot}
              <img src={pictures.robot.src} alt={pictures.robot.alt} />
            {/if}
            {#if issue.robot.labels.length}
              <figcaption>
                <ul class="labels">
                  {#each issue.robot.labels as label, i (i)}
                    <li class={`dot-${i + 1}`}>{label}</li>
                  {/each}
                </ul>
              </figcaption>
            {/if}
          </figure>
        </div>
        <div class="section">
          {#each issue.robot.articles as a (a.level)}
            <article class="level-article">
              <div>
                <span class={`build-chip level-${a.level}`}>{levelName(a.level)}</span>
                <h3 class="headline">{a.headline}</h3>
                <p>{a.body}</p>
              </div>
              <aside class={`fact fact-${a.level}`}>
                <p class="kicker">{t('build_did_you_know')}</p>
                <p class="serif">{a.fact}</p>
              </aside>
            </article>
          {/each}
        </div>
        {#if issue.robot.link}
          <p>
            <a class="try" href={issue.robot.link.href}>
              {fill('build_try', { where: issue.robot.link.label })}
            </a>
          </p>
        {/if}
        <footer class="foot">
          <span class="folio" aria-hidden="true">6</span>{#if sample}<span>
              {t('build_sample')}
            </span>{/if}
        </footer>
      </article>
    {/if}

    {#if shown(7)}
      <article class="page paper right tab-gold" aria-label={pageLabel(7)}>
        <header class="head" aria-hidden="true">
          <span>{t('build_running_head')}</span><span>{monthYear}</span>
        </header>
        <div class="section-head missions-head">
          <div>
            <p class="kicker petrol">{t('build_missions')}</p>
            <h2 class="title">{fill('build_missions_title', { month: monthName })}</h2>
          </div>
          <p class="note-small">{t('build_missions_note')}</p>
        </div>
        <div class="missions">
          {#each issue.missions as mission, i (i)}
            <article class="mission">
              <div class="world">
                <img
                  src={`/build/worlds/${mission.world}.svg`}
                  alt={fill('build_world_alt', {
                    world: worldName(mission.world),
                    challenge: t(`world_${mission.world.replaceAll('-', '_')}_challenge`)
                  })}
                />
                <span class="world-tag">
                  {fill('build_world', { world: worldName(mission.world) })}
                </span>
              </div>
              <p class="mission-meta">
                <span class={`build-chip level-${mission.level}`}>{levelName(mission.level)}</span>
                <span
                  class="gears"
                  role="img"
                  aria-label={fill('build_gears', { n: mission.gears })}
                >
                  {#each [1, 2, 3] as g (g)}<span class={g <= mission.gears ? 'gear on' : 'gear'}
                    ></span>{/each}
                </span>
                {#if view.recordJoin && mission.record}<span class="record">
                    {mission.record}
                  </span>{/if}
              </p>
              <h3 class="headline">{mission.title}</h3>
              <p>{mission.story}</p>
              {#if mission.record && !view.recordJoin}<p class="record">{mission.record}</p>{/if}
              <p>
                <a class="try" href={`/code/#world=${mission.world}`}>
                  {fill('build_play', { world: worldName(mission.world) })}
                </a>
              </p>
            </article>
          {/each}
        </div>
        {#if view.winners || view.coming.length}
          <div class="strip">
            {#if view.winners}
              <div>
                <p class="kicker">{fill('build_winners', { title: view.winners.title })}</p>
                <ol class="places">
                  {#each view.winners.places as p, i (i)}
                    <li>
                      <span class="place">{t(PLACES[i] ?? '')}</span>
                      <strong>{p.team}</strong>
                      {#if p.result}<span>{p.result}</span>{/if}
                    </li>
                  {/each}
                </ol>
              </div>
            {/if}
            {#if view.coming.length}
              <div class="coming">
                <p class="kicker">{t('build_coming')}</p>
                <ul>
                  {#each view.coming as c, i (i)}
                    <li><strong>{shortDate(c.date)}</strong> · {c.what}</li>
                  {/each}
                </ul>
              </div>
            {/if}
          </div>
        {/if}
        <footer class="foot">
          {#if sample}<span>{t('build_sample')}</span>{/if}<span class="folio" aria-hidden="true">
            7
          </span>
        </footer>
      </article>
    {/if}

    {#if shown(8)}
      <article class="page night back-cover" aria-label={pageLabel(8)}>
        <header class="head on-night" aria-hidden="true">
          <span>{t('build_running_head')}</span><span>{t('build_back')}</span>
        </header>
        <p class="kicker gold-text">{t('build_quiz')}</p>
        <h2 class="title on-night">{t('build_quiz_title')}</h2>
        <ol class="quiz">
          {#each issue.back.quiz as q, i (i)}
            <li><span class="quiz-num" aria-hidden="true">{i + 1}</span>{q.q}</li>
          {/each}
        </ol>
        <div class="back-grid">
          <div>
            <p class="kicker lilac-text">{t('build_bug')}</p>
            <h3 class="headline on-night">{issue.back.bug.question}</h3>
            <pre class="bug"><code>{issue.back.bug.code}</code></pre>
          </div>
          <div>
            <p class="kicker gold-text">{t('build_your_turn')}</p>
            <h3 class="headline on-night">{t('build_your_turn_title')}</h3>
            <p>{t('build_your_turn_body')}</p>
            <p>
              <a class="try on-night" href="/projects/mine/">
                {fill('build_try', { where: t('build_your_turn_link') })}
              </a>
            </p>
          </div>
        </div>
        <!-- Upside down on the page for the eye only; a screen reader reaches the answers through
           Show answers, after the questions (hand-off §3c). -->
        <p class="answers" aria-hidden="true">
          <strong>{t('build_answers')}</strong>
          {answers}
        </p>
        <details class="show-answers">
          <summary>{t('build_show_answers')}</summary>
          <p>{answers}</p>
        </details>
        <div class="next">
          <p class="kicker lilac-text">{t('build_next')}</p>
          <h3 class="title on-night">{issue.back.teaser.headline}</h3>
          <p><em>{issue.back.teaser.deck}</em></p>
        </div>
        <footer class="back-foot">
          <img class="stacked" src="/icons/logo-stacked-reverse.svg" alt="Robots For All" />
          <div>
            <p class="serif"><em>{t('build_tagline')}</em></p>
            <p>{t('build_footer')}</p>
            {#if sample}<p class="sample-note">{t('build_sample')}</p>{/if}
          </div>
        </footer>
      </article>
    {/if}
  {/if}
</div>

<style>
  .magazine {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
  }
  .magazine.spread {
    flex-direction: row;
    align-items: flex-start;
    justify-content: center;
    gap: 0;
  }
  .magazine.spread .page {
    inline-size: 50%;
  }
  /* One A5 page: 560 units wide, 792 high. */
  .page {
    /* Without container units (old browsers), sized from the screen. */
    --u: calc(min(100vw - 2rem, 560px) / 560);
    container-type: inline-size;
    position: relative;
    box-sizing: border-box;
    inline-size: 100%;
    max-inline-size: var(--build-page-max, 560px);
    aspect-ratio: 560 / 792;
    overflow: hidden;
    /* 28, 34 and 44 of 560: percentages follow the page's width. */
    padding: 5% 6.07% 7.86%;
    font-family: var(--font-body);
    font-size: calc(13 * var(--u));
    line-height: 1.45;
    color: var(--color-build-ink);
    background: var(--color-build-paper);
    box-shadow: 0 1px 4px rgb(0 0 0 / 15%); /* real colour: the paper's shadow */
  }
  @supports (width: 1cqw) {
    .page > * {
      --u: calc(100cqw / 560);
      font-size: calc(13 * var(--u));
    }
  }
  .page p,
  .page h2,
  .page h3,
  .page ol,
  .page ul {
    margin: 0;
  }
  .night {
    color: var(--color-build-on-night);
    background: linear-gradient(
      var(--color-build-night-1),
      var(--color-build-night-2) 60%,
      var(--color-build-night-3)
    );
  }
  .serif,
  .title,
  .headline,
  .standfirst,
  .cover-line,
  .deck,
  .by em,
  .quote,
  .pull,
  .big-num,
  .num,
  .quiz-num,
  .place,
  .note .serif {
    font-family: var(--font-serif);
  }
  .title {
    font-size: calc(34 * var(--u));
    line-height: 1.1;
    font-weight: 700;
    color: var(--color-build-ink);
  }
  .title.big {
    font-size: calc(40 * var(--u));
  }
  .title.small {
    font-size: calc(24 * var(--u));
  }
  .headline {
    font-size: calc(18 * var(--u));
    line-height: 1.2;
    font-weight: 700;
    color: var(--color-build-ink);
    margin-block: calc(2 * var(--u)) calc(3 * var(--u));
  }
  .on-night,
  .night .title,
  .night .headline {
    color: var(--color-build-on-night);
  }
  .standfirst {
    font-style: italic;
    font-size: calc(14.5 * var(--u));
    color: var(--color-build-muted);
    margin-block: calc(6 * var(--u)) calc(10 * var(--u));
  }
  .kicker {
    font-size: calc(10.5 * var(--u));
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .petrol,
  .try {
    color: var(--color-build-petrol);
  }
  .blue {
    color: var(--color-build-blue);
  }
  .violet {
    color: var(--color-build-violet);
  }
  .gold-ink {
    color: var(--color-build-on-gold);
  }
  .gold-text {
    color: var(--color-build-gold);
  }
  .lilac-text {
    color: var(--color-build-lilac);
  }
  .aqua-text {
    color: var(--color-build-aqua);
  }
  .did-names {
    font-size: calc(10.5 * var(--u));
    font-weight: 700;
    margin-block-start: calc(3 * var(--u));
  }
  .source {
    font-size: calc(10.5 * var(--u));
    font-style: italic;
    color: var(--color-build-muted);
    margin-block-start: calc(3 * var(--u));
  }
  .try {
    /* A target of at least 24 px however small the page is drawn (WCAG 2.5.8). */
    display: inline-flex;
    align-items: center;
    min-block-size: 24px;
    font-weight: 700;
    font-size: calc(13 * var(--u));
    text-decoration: none;
    margin-block-start: calc(4 * var(--u));
  }
  .try:hover,
  .try:focus-visible {
    text-decoration: underline;
  }
  .try {
    border: 0;
    padding: 0;
    background: none;
  }
  .try.on-night {
    color: var(--color-build-gold);
  }
  .build-chip {
    display: inline-block;
    padding: calc(2 * var(--u)) calc(10 * var(--u));
    border-radius: 999px;
    font-size: calc(10.5 * var(--u));
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .gold,
  .level-starter {
    background: var(--color-build-gold);
    color: var(--color-build-on-gold);
  }
  .level-pro {
    background: var(--color-build-lilac);
    color: var(--color-build-on-lilac);
  }
  .level-expert {
    background: var(--color-build-aqua);
    color: var(--color-build-on-aqua);
  }

  /* Running head and folio */
  .head {
    display: flex;
    justify-content: space-between;
    gap: 1em;
    font-size: calc(10.5 * var(--u));
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    padding-block-end: calc(5 * var(--u));
    border-block-end: 1px solid currentColor;
    margin-block-end: calc(14 * var(--u));
  }
  .foot {
    position: absolute;
    inset-inline: calc(34 * var(--u));
    inset-block-end: calc(16 * var(--u));
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    font-size: calc(10 * var(--u));
    color: var(--color-build-muted);
  }
  .folio {
    font-family: var(--font-serif);
    font-weight: 700;
    font-size: calc(15 * var(--u));
    color: var(--color-build-ink);
  }
  /* Section tab: a 14 px bar on the outer edge at the top. */
  .page[class*='tab-']::before {
    content: '';
    position: absolute;
    inset-block-start: 0;
    block-size: calc(120 * var(--u));
    inline-size: calc(14 * var(--u));
  }
  .left[class*='tab-']::before {
    inset-inline-start: 0;
  }
  .right[class*='tab-']::before {
    inset-inline-end: 0;
  }
  .tab-blue::before {
    background: var(--color-build-blue);
  }
  .tab-petrol::before {
    background: var(--color-build-petrol);
  }
  .tab-violet::before {
    background: var(--color-build-violet);
  }
  .tab-gold::before {
    background: var(--color-build-gold);
  }
  .section {
    border-block-start: calc(3 * var(--u)) solid var(--color-build-ink);
    padding-block-start: calc(10 * var(--u));
    margin-block-start: calc(14 * var(--u));
  }
  .section-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1em;
  }
  .tag,
  .note-small {
    font-size: calc(10.5 * var(--u));
    font-weight: 700;
    color: var(--color-build-muted);
    text-transform: uppercase;
  }
  .note-small {
    text-transform: none;
    font-weight: 400;
    text-align: end;
    max-inline-size: 40%;
  }

  /* Page 1: cover */
  .cover {
    display: flex;
    flex-direction: column;
    padding-block-end: calc(22 * var(--u));
  }
  .cover > :not(.cover-picture) {
    position: relative;
  }
  .cover-picture {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
  }
  .cover-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .logo {
    block-size: calc(30 * var(--u));
    inline-size: auto;
  }
  .free {
    font-size: calc(11 * var(--u));
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .masthead {
    display: block;
    inline-size: calc(500 * var(--u));
    block-size: auto;
    margin-block-start: calc(10 * var(--u));
    border-block-end: calc(1.5 * var(--u)) dashed var(--color-build-on-night-muted);
    padding-block-end: calc(4 * var(--u));
  }
  .by {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-block-start: calc(8 * var(--u));
    font-size: calc(17 * var(--u));
  }
  .cover-foot {
    margin-block-start: auto;
  }
  .cover-line {
    font-size: calc(48 * var(--u));
    line-height: 1.05;
    font-weight: 700;
    margin-block: calc(4 * var(--u));
  }
  .deck {
    font-style: italic;
    font-size: calc(15 * var(--u));
    color: var(--color-build-on-night-muted);
  }
  .teasers {
    display: flex;
    flex-wrap: wrap;
    gap: calc(4 * var(--u)) calc(20 * var(--u));
    list-style: none;
    padding: calc(10 * var(--u)) 0 0;
    margin-block-start: calc(14 * var(--u));
    border-block-start: 1px solid var(--color-build-on-night-muted);
    font-size: calc(12 * var(--u));
    font-weight: 600;
  }
  .teasers span {
    font-weight: 800;
    text-transform: uppercase;
  }

  /* Page 2: inside */
  .inside {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: calc(22 * var(--u));
  }
  .contents {
    list-style: none;
    padding: 0;
    margin-block-start: calc(8 * var(--u));
  }
  .contents li {
    display: flex;
    gap: calc(12 * var(--u));
    padding-block: calc(6 * var(--u));
    border-block-end: 1px solid var(--color-build-line);
    color: var(--color-build-muted);
  }
  .contents strong {
    display: block;
    color: var(--color-build-ink);
  }
  .num {
    font-size: calc(22 * var(--u));
    font-weight: 700;
    color: var(--color-build-petrol);
    min-inline-size: 1em;
  }
  .note {
    background: var(--color-build-box);
    padding: calc(16 * var(--u));
    display: flex;
    flex-direction: column;
    gap: calc(8 * var(--u));
    color: var(--color-build-muted);
  }
  .note .serif {
    font-size: calc(15 * var(--u));
    color: var(--color-build-ink);
  }
  .sign {
    font-family: var(--font-serif);
    color: var(--color-build-ink);
  }
  .news {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: calc(22 * var(--u));
    margin-block-start: calc(8 * var(--u));
  }
  .story-item {
    padding-block: calc(8 * var(--u));
    border-block-end: 1px solid var(--color-build-line);
    color: var(--color-build-muted);
  }

  /* Page 3: learners who did it, meet a maker */
  .did {
    list-style: none;
    padding: 0;
    border-block-start: calc(3 * var(--u)) solid var(--color-build-ink);
  }
  .did li {
    display: grid;
    grid-template-columns: calc(66 * var(--u)) minmax(0, 1fr);
    padding-block: calc(9 * var(--u));
    border-block-end: 1px solid var(--color-build-line);
  }
  .did .kicker {
    color: var(--color-build-ink);
  }
  .big-num {
    font-size: calc(46 * var(--u));
    font-weight: 700;
    line-height: 1;
    -webkit-text-stroke: 1px var(--color-build-ink);
  }
  .did-1 .big-num {
    color: var(--color-build-gold);
  }
  .did-2 .big-num {
    color: var(--color-build-lilac);
  }
  .did-3 .big-num {
    color: var(--color-build-aqua);
  }
  .names {
    margin-block-start: calc(10 * var(--u));
    font-size: calc(11.5 * var(--u));
  }
  .maker {
    display: flex;
    gap: calc(18 * var(--u));
    align-items: center;
    background: var(--color-build-box);
    padding: calc(14 * var(--u)) calc(18 * var(--u));
    margin-block-start: calc(12 * var(--u));
  }
  .maker img {
    inline-size: calc(84 * var(--u));
    block-size: auto;
  }
  .maker.grows {
    flex-direction: column;
    align-items: flex-start;
    padding: calc(24 * var(--u));
  }
  .maker.grows img {
    inline-size: calc(160 * var(--u));
  }
  .quote {
    font-style: italic;
    margin-block-start: calc(4 * var(--u));
  }

  /* Pages 4 and 5: the cover story spread, one picture across both pages */
  .spread-left,
  .spread-right {
    padding: 0;
  }
  .spread-picture {
    position: relative;
    block-size: calc(372 * var(--u));
    overflow: hidden;
    background: var(--color-build-night-1);
    color: var(--color-build-on-night);
  }
  .spread-picture .head {
    position: absolute;
    inset-inline: calc(34 * var(--u));
    inset-block-start: calc(20 * var(--u));
  }
  .half {
    position: absolute;
    inset-block: 0;
    block-size: 100%;
    inline-size: 200%;
    max-inline-size: none;
    object-fit: cover;
  }
  .half.first {
    inset-inline-start: 0;
  }
  .half.second {
    inset-inline-start: -100%;
  }
  .spread-text {
    padding: calc(22 * var(--u)) calc(34 * var(--u)) 0;
  }
  .byline {
    font-size: calc(10.5 * var(--u));
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-build-muted);
    margin-block-end: calc(8 * var(--u));
  }
  .columns {
    columns: 2;
    column-gap: calc(22 * var(--u));
  }
  .columns p + p {
    margin-block-start: calc(6 * var(--u));
  }
  .drop::first-letter {
    float: left;
    font-family: var(--font-serif);
    font-weight: 700;
    font-size: calc(46 * var(--u));
    line-height: 0.8;
    padding-inline-end: calc(6 * var(--u));
    color: var(--color-build-petrol);
  }
  .steps {
    list-style: none;
    padding: 0;
    margin-block: calc(8 * var(--u)) calc(12 * var(--u));
    display: flex;
    flex-direction: column;
    gap: calc(6 * var(--u));
  }
  .steps li {
    display: flex;
    gap: calc(8 * var(--u));
  }
  .step-num {
    flex: none;
    display: inline-grid;
    place-items: center;
    inline-size: calc(20 * var(--u));
    block-size: calc(20 * var(--u));
    border-radius: 50%;
    background: var(--color-build-gold);
    color: var(--color-build-on-gold);
    font-weight: 700;
    font-size: calc(11 * var(--u));
  }
  .pull {
    margin: calc(6 * var(--u)) 0;
    padding-block: calc(8 * var(--u));
    border-block: calc(2 * var(--u)) solid var(--color-build-gold);
    font-style: italic;
    font-size: calc(19 * var(--u));
    line-height: 1.3;
  }

  /* Page 6: this month's robot */
  .robot-top {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: calc(12 * var(--u));
    align-items: center;
  }
  .cutout {
    margin: 0;
  }
  .cutout img {
    inline-size: 100%;
    block-size: auto;
  }
  .labels {
    list-style: none;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: calc(4 * var(--u)) calc(12 * var(--u));
    font-size: calc(10.5 * var(--u));
    font-weight: 700;
    text-transform: uppercase;
  }
  .labels li::before {
    content: '';
    display: inline-block;
    inline-size: calc(8 * var(--u));
    block-size: calc(8 * var(--u));
    border-radius: 50%;
    margin-inline-end: calc(4 * var(--u));
    background: var(--color-build-gold);
  }
  .labels .dot-2::before {
    background: var(--color-build-lilac);
  }
  .labels .dot-3::before {
    background: var(--color-build-aqua);
  }
  .level-article {
    display: grid;
    grid-template-columns: minmax(0, 1fr) calc(130 * var(--u));
    gap: calc(16 * var(--u));
    padding-block: calc(8 * var(--u));
    border-block-end: 1px solid var(--color-build-line);
  }
  .level-article:last-child {
    border-block-end: 0;
  }
  .level-article .headline {
    margin-block-start: calc(5 * var(--u));
  }
  .fact {
    padding-inline-start: calc(10 * var(--u));
    border-inline-start: calc(3 * var(--u)) solid var(--color-build-gold);
    align-self: start;
  }
  .fact-pro {
    border-color: var(--color-build-lilac);
  }
  .fact-expert {
    border-color: var(--color-build-aqua);
  }
  .fact .kicker {
    color: var(--color-build-muted);
  }

  /* Page 7: mission board */
  .missions-head {
    padding-block-end: calc(8 * var(--u));
    border-block-end: calc(3 * var(--u)) solid var(--color-build-ink);
    margin-block-end: calc(10 * var(--u));
  }
  .missions {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: calc(10 * var(--u)) calc(18 * var(--u));
  }
  .mission {
    font-size: calc(12 * var(--u));
  }
  .mission .headline {
    font-size: calc(17 * var(--u));
  }
  .world {
    position: relative;
    border: 1px solid var(--color-build-line);
    aspect-ratio: 480 / 192;
    overflow: hidden;
  }
  .world img {
    inline-size: 100%;
    block-size: 100%;
    object-fit: contain;
    background: var(--color-build-paper);
  }
  .world-tag {
    position: absolute;
    inset-inline-start: 0;
    inset-block-end: 0;
    padding: calc(2 * var(--u)) calc(6 * var(--u));
    background: var(--color-build-night-1);
    color: var(--color-build-on-night);
    font-size: calc(9.5 * var(--u));
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .mission-meta {
    display: flex;
    align-items: center;
    gap: calc(8 * var(--u));
    margin-block-start: calc(5 * var(--u));
  }
  .mission-meta .record {
    margin-block-start: 0;
  }
  .gears {
    display: inline-flex;
    gap: calc(3 * var(--u));
  }
  .gear {
    inline-size: calc(10 * var(--u));
    block-size: calc(10 * var(--u));
    border-radius: 50%;
    border: calc(2 * var(--u)) dotted var(--color-build-muted);
  }
  .gear.on {
    border-color: var(--color-build-on-gold);
    background: var(--color-build-gold);
  }
  .record {
    font-weight: 700;
    color: var(--color-build-violet);
    margin-block-start: calc(3 * var(--u));
  }
  .strip {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: calc(14 * var(--u));
    margin-block-start: calc(10 * var(--u));
    padding: calc(10 * var(--u)) calc(14 * var(--u));
    background: var(--color-build-gold);
    color: var(--color-build-on-gold);
  }
  .places {
    list-style: none;
    padding: 0;
    display: flex;
    gap: calc(14 * var(--u));
    margin-block-start: calc(4 * var(--u));
  }
  .places li {
    display: flex;
    flex-direction: column;
    font-size: calc(11 * var(--u));
  }
  .place {
    font-size: calc(20 * var(--u));
    font-weight: 700;
  }
  .coming {
    border-inline-start: 1px solid var(--color-build-on-gold);
    padding-inline-start: calc(14 * var(--u));
  }
  .coming ul {
    list-style: none;
    padding: 0;
    font-size: calc(11.5 * var(--u));
    margin-block-start: calc(4 * var(--u));
  }

  /* Page 8: back cover */
  .back-cover {
    font-size: calc(13 * var(--u));
  }
  .back .title {
    font-weight: 400;
  }
  .quiz {
    list-style: none;
    padding: 0;
    margin-block: calc(8 * var(--u));
    border-block-start: 1px solid var(--color-build-gold);
  }
  .quiz li {
    display: flex;
    gap: calc(14 * var(--u));
    align-items: baseline;
    padding-block: calc(6 * var(--u));
    border-block-end: 1px solid var(--color-build-gold);
  }
  .quiz-num {
    font-size: calc(22 * var(--u));
    font-weight: 700;
    color: var(--color-build-gold);
  }
  .back-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: calc(20 * var(--u));
    margin-block-start: calc(10 * var(--u));
  }
  .bug {
    background: none;
    border: 0;
    border-radius: 0;
    color: var(--color-build-on-night);
    margin: calc(6 * var(--u)) 0 0;
    padding-inline-start: calc(10 * var(--u));
    border-inline-start: calc(3 * var(--u)) solid var(--color-build-gold);
    font-size: calc(12 * var(--u));
    line-height: 1.5;
    white-space: pre;
    overflow: hidden;
  }
  /* A real control for screen readers and keyboards; on paper the upside-down line is enough. */
  .show-answers {
    font-size: calc(11 * var(--u));
    color: var(--color-build-on-night-muted);
  }
  .show-answers summary {
    display: inline-flex;
    align-items: center;
    min-block-size: 24px;
    cursor: pointer;
    text-decoration: underline;
  }
  @media print {
    .show-answers {
      display: none;
    }
  }
  .answers {
    margin-block-start: calc(12 * var(--u));
    transform: rotate(180deg);
    font-size: calc(10.5 * var(--u));
    color: var(--color-build-on-night-muted);
  }
  .next {
    margin-block-start: calc(26 * var(--u));
    padding-block: calc(10 * var(--u));
    border-block: calc(2 * var(--u)) solid var(--color-build-lilac);
  }
  .next .title {
    font-size: calc(28 * var(--u));
  }
  .back-foot {
    position: absolute;
    inset-inline: calc(34 * var(--u));
    inset-block-end: calc(20 * var(--u));
    display: flex;
    gap: calc(24 * var(--u));
    align-items: center;
    font-size: calc(11.5 * var(--u));
  }
  .stacked {
    block-size: calc(72 * var(--u));
    inline-size: auto;
  }
  .back-foot .serif {
    font-size: calc(17 * var(--u));
  }
  .sample-note {
    color: var(--color-build-on-night-muted);
  }

  /* The special edition (TB-21, hand-off §2b). */
  .special-band {
    display: inline-block;
    margin: 0 0 calc(6 * var(--u));
    padding: calc(4 * var(--u)) calc(12 * var(--u));
    background: var(--color-build-gold);
    color: var(--color-build-on-gold);
    font-size: calc(12 * var(--u));
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .big-numbers {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: calc(8 * var(--u));
    margin: calc(10 * var(--u)) 0;
    padding: calc(8 * var(--u)) 0;
    list-style: none;
    border-block: 1px solid var(--color-build-line);
  }
  .big-numbers li {
    display: flex;
    flex-direction: column;
    gap: calc(2 * var(--u));
  }
  .big-numbers strong {
    font-family: var(--font-serif);
    font-size: calc(30 * var(--u));
    line-height: 1;
    color: var(--color-build-ink);
  }
  .big-numbers span {
    font-size: calc(11 * var(--u));
    color: var(--color-build-muted);
  }
  .quote-by {
    margin-block-start: calc(4 * var(--u));
    font-style: normal;
    font-weight: 700;
    font-size: calc(12 * var(--u));
  }
  .quote-by::before {
    content: '— ';
  }
  .run-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
    gap: calc(14 * var(--u));
    align-items: start;
  }
  .run-world {
    position: relative;
  }
  .trail {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
  }
  .trail polyline {
    fill: none;
    stroke: var(--color-build-gold);
    stroke-width: calc(4 * var(--u));
    stroke-linecap: round;
    stroke-linejoin: round;
    vector-effect: non-scaling-stroke;
  }
  .run-missions {
    margin: 0;
    padding-inline-start: calc(18 * var(--u));
    font-size: calc(13 * var(--u));
  }
  .results {
    inline-size: 100%;
    margin-block: calc(12 * var(--u)) calc(6 * var(--u));
    border-collapse: collapse;
    font-size: calc(12 * var(--u));
  }
  .special-note {
    margin-block: calc(4 * var(--u));
    font-size: calc(10.5 * var(--u));
    color: var(--color-build-muted);
  }
  .special-standfirst {
    margin-block-end: calc(10 * var(--u));
  }
  .results caption {
    text-align: start;
    margin-block-end: calc(4 * var(--u));
  }
  .results th,
  .results td {
    padding: calc(4 * var(--u)) calc(5 * var(--u));
    border-block-end: 1px solid var(--color-build-line);
    text-align: start;
  }
  .results thead th {
    font-size: calc(10 * var(--u));
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-build-muted);
  }
  .results .winner {
    background: var(--color-build-box);
    font-weight: 700;
  }
  .results .winner td:first-child {
    box-shadow: inset calc(4 * var(--u)) 0 0 var(--color-build-gold);
  }
  .record-line {
    margin-block: calc(6 * var(--u));
  }
  .thanks {
    display: flex;
    flex-wrap: wrap;
    gap: calc(4 * var(--u)) calc(12 * var(--u));
    margin: calc(6 * var(--u)) 0;
    padding: 0;
    list-style: none;
    font-size: calc(12 * var(--u));
  }
  .thanks li::after {
    content: ' ·';
    color: var(--color-build-on-night-muted);
  }
  .thanks li:last-child::after {
    content: '';
  }

  @media print {
    .magazine {
      display: block;
    }
    /* The site's print rules hide every header and footer; the pages' running heads and folios
       print (base.css). */
    .page .head,
    .page .foot,
    .page .back-foot {
      display: flex !important;
    }
    .page,
    .page > * {
      --u: calc(148mm / 560);
    }
    .page {
      inline-size: 148mm;
      max-inline-size: none;
      block-size: 210mm;
      box-shadow: none;
      break-after: page;
      print-color-adjust: exact;
    }
  }
</style>
