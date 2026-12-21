<script lang="ts">
  // A class's progress grid (M5 step 6, FR-14, FR-15): learners by nickname × lessons, from the
  // answer sheets they recorded. Done, "Not yet", built and working, checked. Tap a cell to see
  // the record and spot-check it (mark it checked against the signed paper sheet) or revoke it if
  // it is wrong. Checking is optional, never a gate. The database allows this only for the
  // learner's own teachers and coaches (check_record).
  import type { AccountClient } from '../account/client';
  import { saveFile } from '../account/download';
  import ModuleNotice from './ModuleNotice.svelte';
  import ClassBadgeWall from './ClassBadgeWall.svelte';
  import {
    aiSummary,
    type Cell,
    type GridFilter,
    gridLessons,
    lessonTitle,
    type ProgressRecord,
    progressGrid
  } from '../account/progress';
  import type { SheetSummary } from '../lessons/answers';
  import { LEVELS } from '../lessons/levels';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
    language: string;
    /** The AI helper is on: show the class switch and its weekly count (M6 FR-6). */
    helper?: boolean;
    /** The class's name, for the class badge wall and its poster (badge wall BW-5, BW-7). */
    className?: string;
    /** A club or family group (LW-19): progress by level, not by phase. */
    byLevel?: boolean;
  }
  let {
    client,
    labels,
    classId,
    language,
    helper = false,
    className = '',
    byLevel = false
  }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let roster = $state<{ id: string; nickname: string }[] | null>(null);
  let records = $state<ProgressRecord[]>([]);
  let sheets = $state<Record<string, SheetSummary>>({});
  let phase = $state<GridFilter>(null);
  // Each lesson's level (LW-19), from sheets.json: club and family groups filter by level.
  let levels = $state<Record<string, string>>({});
  // The AI lessons on the site (ai-lab AI-24), from sheets.json; none while the AI Lab is off.
  let aiLessons = $state<string[]>([]);
  let open = $state<{ learner: string; lesson: string } | null>(null);
  // Badges (M5 step 7d, FR-15): "badges need a check" for this class, and each learner's badges
  // with a way to revoke one awarded by mistake.
  let needCheck = $state(false);
  let helperAllowed = $state(true);
  // AI-g2: the sound trainer's class switch, shown only while its legal switch is on.
  let soundSwitch = $state(false);
  let soundOn = $state(false);
  // AI-h2: the camera trainer's class switch, the same way.
  let cameraSwitch = $state(false);
  let cameraOn = $state(false);
  let helperCount = $state<number | null>(null);
  let awards = $state<{ id: string; learner_id: string; badge_id: string; awarded_at: string }[]>(
    []
  );
  let wallOff = $state(false);
  const badgeName = (id: string) => t(`badge_${id.replace(/-/g, '_')}_name`);
  let busy = $state(false);
  let error = $state('');
  // Board care (board-care spec BC-3: coding, lab and hardware lessons open only after it) and
  // Microcontroller basics (electronics spec EL-11: a reminder, never a gate): done from the answer
  // sheet, or marked "taught on paper" by the teacher for chosen learners or the whole class.
  const PAPER = [
    { lesson: 'p2-care-01', key: 'care' },
    { lesson: 'p2-mcu-01', key: 'basics' }
  ] as const;
  let paper = $state<Record<string, Set<string>>>({});
  let chosenForPaper = $state<Record<string, string[]>>({});
  const paperOf = (lesson: string, learner: string): 'sheet' | 'paper' | null =>
    grid.get(learner)?.get(lesson)?.done ? 'sheet' : paper[lesson]?.has(learner) ? 'paper' : null;
  const chosenOf = (lesson: string) => chosenForPaper[lesson] ?? [];

  const grid = $derived(progressGrid(records, sheets));
  const lessons = $derived(gridLessons(grid, phase, aiLessons, levels));
  const ai = $derived(
    phase === 'ai'
      ? aiSummary(
          grid,
          (roster ?? []).map((r) => r.id),
          aiLessons,
          awards
        )
      : null
  );
  const chosen = $derived<Cell | undefined>(
    open ? grid.get(open.learner)?.get(open.lesson) : undefined
  );
  const nicknameOf = (id: string) => roster?.find((r) => r.id === id)?.nickname ?? '';

  async function load() {
    const rows = await client.select<{ learner_id: string; learners: { nickname: string } | null }>(
      'class_learners',
      'learner_id,learners(nickname)',
      `class_id=eq.${classId}`
    );
    roster = rows
      .map((r) => ({ id: r.learner_id, nickname: r.learners?.nickname ?? '' }))
      .sort((a, b) => a.nickname.localeCompare(b.nickname));
    const [cls] = await client.select<{
      badges_need_check: boolean;
      helper_allowed: boolean;
      badge_wall_off: boolean;
      ai_sound_on: boolean;
      ai_camera_on: boolean;
    }>(
      'classes',
      'badges_need_check,helper_allowed,badge_wall_off,ai_sound_on,ai_camera_on',
      `id=eq.${classId}`
    );
    needCheck = cls?.badges_need_check ?? false;
    soundOn = cls?.ai_sound_on ?? false;
    cameraOn = cls?.ai_camera_on ?? false;
    cameraSwitch =
      (await client
        .rpc<boolean | null>('legal_switch_on', { p_key: 'ai_lab_camera' })
        .catch(() => null)) === true;
    soundSwitch =
      (await client
        .rpc<boolean | null>('legal_switch_on', { p_key: 'ai_lab_sound' })
        .catch(() => null)) === true;
    helperAllowed = cls?.helper_allowed ?? true;
    wallOff = cls?.badge_wall_off ?? false;
    if (helper) {
      helperCount = await client
        .rpc<number | null>('class_helper_count', { p_class: classId })
        .catch(() => null);
    }
    if (roster.length > 0) {
      awards = await client.select<{
        id: string;
        learner_id: string;
        badge_id: string;
        awarded_at: string;
      }>(
        'badge_awards',
        'id,learner_id,badge_id,awarded_at',
        `learner_id=in.(${roster.map((r) => r.id).join(',')})&revoked_at=is.null`
      );
      const marks = await client.select<{ learner_id: string; lesson_id: string }>(
        'taught_on_paper',
        'learner_id,lesson_id',
        `class_id=eq.${classId}&lesson_id=in.(${PAPER.map((x) => x.lesson).join(',')})`
      );
      paper = Object.fromEntries(
        PAPER.map((x) => [
          x.lesson,
          new Set(marks.filter((r) => r.lesson_id === x.lesson).map((r) => r.learner_id))
        ])
      );
      records = await client.select<ProgressRecord>(
        'sheet_records',
        'id,learner_id,lesson_id,sheet_code,steps_done,i_can,built_working,team_sheet,recorded_at,checked_at,revoked_at',
        `learner_id=in.(${roster.map((r) => r.id).join(',')})`
      );
    }
    try {
      const res = await fetch('/sheets.json');
      if (res.ok) {
        const json = (await res.json()) as {
          sheets: typeof sheets;
          ai?: string[];
          levels?: Record<string, string>;
        };
        sheets = json.sheets;
        aiLessons = json.ai ?? [];
        levels = json.levels ?? {};
      }
    } catch {
      sheets = {};
    }
  }

  async function run(work: () => Promise<void>) {
    busy = true;
    error = '';
    try {
      await work();
    } catch (err) {
      error = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }

  const mark = (c: Cell, revoke: boolean) => {
    if (revoke && !confirm(t('progress_revoke_confirm'))) return;
    return run(async () => {
      await client.rpc('check_record', { p_record: c.record.id, p_revoke: revoke });
      await load();
    });
  };

  const markPaper = (lesson: string, key: string, all: boolean) => {
    if (all && !confirm(t(`progress_${key}_mark_all_confirm`))) return;
    return run(async () => {
      await client.rpc('mark_taught_on_paper', {
        p_class: classId,
        p_learners: all ? null : chosenOf(lesson),
        p_lesson: lesson
      });
      chosenForPaper = { ...chosenForPaper, [lesson]: [] };
      await load();
    });
  };

  const unmarkPaper = (lesson: string, learner: string) =>
    run(async () => {
      await client.rpc('unmark_taught_on_paper', {
        p_class: classId,
        p_learner: learner,
        p_lesson: lesson
      });
      await load();
    });

  const toggleChosen = (lesson: string, learner: string, on: boolean) => {
    const rest = chosenOf(lesson).filter((x) => x !== learner);
    chosenForPaper = { ...chosenForPaper, [lesson]: on ? [...rest, learner] : rest };
  };

  const setNeedCheck = (on: boolean) =>
    run(async () => {
      await client.rpc('set_badges_need_check', { p_class: classId, p_on: on });
      needCheck = on;
    });

  const setHelperAllowed = (on: boolean) =>
    run(async () => {
      await client.rpc('set_helper_allowed', { p_class: classId, p_on: on });
      helperAllowed = on;
    });

  const setSound = (on: boolean) =>
    run(async () => {
      await client.rpc('set_class_ai_sound', { p_class: classId, p_on: on });
      soundOn = on;
    });

  const setCamera = (on: boolean) =>
    run(async () => {
      await client.rpc('set_class_ai_camera', { p_class: classId, p_on: on });
      cameraOn = on;
    });

  const revokeBadge = (a: { id: string; badge_id: string }, nickname: string) => {
    if (!confirm(`${t('progress_revoke_badge_confirm')} ${badgeName(a.badge_id)} (${nickname})`))
      return;
    return run(async () => {
      await client.rpc('revoke_badge', { p_award: a.id });
      await load();
    });
  };

  let printBadge = $state('');
  let printKind = $state<'certificate' | 'card'>('certificate');
  const printClass = () =>
    run(async () => {
      const pdf = await client.certPdf('certificates', {
        class: classId,
        kind: printKind,
        language,
        ...(printBadge ? { badge: printBadge } : {})
      });
      saveFile(pdf, printKind === 'card' ? 'badge-cards.pdf' : 'certificates.pdf');
    });

  const symbol = (c: Cell | undefined) =>
    !c ? '·' : c.done ? (c.checked ? '✔' : '✓') : c.notYet.length ? `◐${c.notYet.length}` : '…';
  const describe = (nickname: string, lesson: string, c: Cell | undefined) =>
    `${nickname}, ${lessonTitle(lesson, sheets, language)}: ${
      !c
        ? t('progress_none')
        : c.done
          ? t('progress_done')
          : c.notYet.length
            ? `${t('progress_not_yet')} ${c.notYet.length}`
            : t('progress_started')
    }${c?.checked ? `, ${t('progress_checked')}` : ''}`;
</script>

<details
  class="progress"
  data-testid="class-progress"
  data-guide="class-progress"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && roster === null && run(load)}
>
  <summary>{t('progress_title')}</summary>
  {#if roster === null}
    <p>{t('account_loading')}</p>
  {:else if roster.length === 0}
    <p class="muted">{t('signin_none')}</p>
  {:else}
    <label for={`phase-${classId}`}>{byLevel ? t('progress_level') : t('progress_phase')}</label>
    <select
      id={`phase-${classId}`}
      onchange={(e) => {
        const v = (e.currentTarget as HTMLSelectElement).value;
        phase = v.startsWith('level:')
          ? { level: v.slice(6) }
          : v === 'python' || v === 'ai'
            ? v
            : v
              ? Number(v)
              : null;
      }}
    >
      {#if byLevel}
        <option value="">{t('progress_all_levels')}</option>
        {#each LEVELS as level (level)}
          <option value={`level:${level}`}>{t(`level_${level}_name`)}</option>
        {/each}
      {:else}
        <option value="">{t('progress_all_phases')}</option>
        <option value="1">1</option>
        <option value="2">2</option>
        <option value="3">3</option>
      {/if}
      <option value="python">{t('progress_python')}</option>
      {#if aiLessons.length > 0}
        <option value="ai">{t('progress_ai')}</option>
      {/if}
    </select>
    {#if ai}
      <div class="ai-view" data-testid="class-ai">
        <p>
          {t('progress_ai_done')
            .replace('{done}', String(ai.done))
            .replace('{all}', String(ai.all))}
        </p>
        <ul>
          {#each ai.badges as b (b.id)}
            <li>
              {t('progress_ai_badge')
                .replace('{badge}', badgeName(b.id))
                .replace('{n}', String(b.n))}
            </li>
          {/each}
        </ul>
        <p class="muted">{t('progress_ai_note')}</p>
      </div>
    {/if}
    <label class="check">
      <input
        type="checkbox"
        checked={needCheck}
        disabled={busy}
        onchange={(e) => setNeedCheck((e.currentTarget as HTMLInputElement).checked)}
      />
      {t('progress_need_check')}
    </label>
    {#if helper}
      <label class="check">
        <input
          type="checkbox"
          checked={helperAllowed}
          disabled={busy}
          onchange={(e) => setHelperAllowed((e.currentTarget as HTMLInputElement).checked)}
        />
        {t('progress_helper_allowed')}
      </label>
      <p class="muted">
        {t('progress_helper_about')}
        {#if helperCount !== null}{t('progress_helper_count')} {helperCount}{/if}
      </p>
    {/if}
    {#if soundSwitch}
      <label class="check">
        <input
          type="checkbox"
          checked={soundOn}
          disabled={busy}
          data-testid="class-ai-sound"
          onchange={(e) => setSound((e.currentTarget as HTMLInputElement).checked)}
        />
        {t('progress_ai_sound')}
      </label>
      <p class="muted">{t('progress_ai_sound_about')}</p>
    {/if}
    {#if cameraSwitch}
      <label class="check">
        <input
          type="checkbox"
          checked={cameraOn}
          disabled={busy}
          data-testid="class-ai-camera"
          onchange={(e) => setCamera((e.currentTarget as HTMLInputElement).checked)}
        />
        {t('progress_ai_camera')}
      </label>
      <p class="muted">{t('progress_ai_camera_about')}</p>
    {/if}
    {#if roster && roster.length > 0}
      {#each PAPER as p (p.lesson)}
        <section
          class="basics"
          aria-labelledby={`${p.key}-${classId}`}
          data-testid={`paper-${p.lesson}`}
        >
          <h4 id={`${p.key}-${classId}`}>{t(`progress_${p.key}_title`)}</h4>
          <p class="muted">{t(`progress_${p.key}_about`)}</p>
          <ul>
            {#each roster as l (l.id)}
              {@const state = paperOf(p.lesson, l.id)}
              <li>
                {#if state === null}
                  <label>
                    <input
                      type="checkbox"
                      checked={chosenOf(p.lesson).includes(l.id)}
                      disabled={busy}
                      onchange={(e) =>
                        toggleChosen(p.lesson, l.id, (e.currentTarget as HTMLInputElement).checked)}
                    />
                    {l.nickname}: {t('progress_basics_not_yet')}
                  </label>
                {:else}
                  <span>
                    {state === 'sheet' ? '✓' : '📄'}
                    {l.nickname}: {state === 'sheet'
                      ? t('progress_basics_sheet')
                      : t('progress_basics_paper')}
                  </span>
                  {#if state === 'paper'}
                    <button
                      type="button"
                      class="link"
                      disabled={busy}
                      onclick={() => unmarkPaper(p.lesson, l.id)}
                    >
                      {t('progress_basics_unmark')}
                      <span class="visually-hidden">{l.nickname}</span>
                    </button>
                  {/if}
                {/if}
              </li>
            {/each}
          </ul>
          <div class="basics-actions">
            <button
              type="button"
              disabled={busy || chosenOf(p.lesson).length === 0}
              onclick={() => markPaper(p.lesson, p.key, false)}
            >
              {t('progress_basics_mark_chosen')}
            </button>
            <button type="button" disabled={busy} onclick={() => markPaper(p.lesson, p.key, true)}>
              {t('progress_basics_mark_all')}
            </button>
          </div>
        </section>
      {/each}
    {/if}
    <p class="muted legend">{t('progress_legend')}</p>
    {#if lessons.length === 0}
      <p class="muted">{t('progress_no_records')}</p>
    {:else}
      <div class="scroll" role="region" aria-label={t('progress_title')} tabindex="-1">
        <table>
          <thead>
            <tr>
              <th scope="col">{t('progress_learner')}</th>
              {#each lessons as lesson (lesson)}
                <th scope="col" title={lessonTitle(lesson, sheets, language)}>
                  {lessonTitle(lesson, sheets, language)}
                </th>
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each roster as l (l.id)}
              <tr>
                <th scope="row">{l.nickname}</th>
                {#each lessons as lesson (lesson)}
                  {@const c = grid.get(l.id)?.get(lesson)}
                  <td>
                    {#if c}
                      <button
                        type="button"
                        class="cell"
                        aria-label={describe(l.nickname, lesson, c)}
                        onclick={() => (open = { learner: l.id, lesson })}
                      >
                        {symbol(c)}
                      </button>
                    {:else}
                      <span aria-label={describe(l.nickname, lesson, c)}>·</span>
                    {/if}
                  </td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
    {#if open && chosen}
      <section class="record" aria-labelledby={`rec-${classId}`}>
        <h4 id={`rec-${classId}`}>
          {nicknameOf(open.learner)}: {lessonTitle(open.lesson, sheets, language)}
        </h4>
        <ul>
          <li>
            {t('progress_recorded')}
            {new Date(chosen.record.recorded_at).toLocaleDateString()}
          </li>
          <li>
            {t('progress_steps')}
            {chosen.steps}{chosen.boxes === null ? '' : ` / ${chosen.boxes}`}
          </li>
          <li>
            {chosen.notYet.length === 0
              ? t('progress_all_yes')
              : `${t('progress_not_yet_items')} ${chosen.notYet.join('; ')}`}
          </li>
          <li>{chosen.record.built_working ? t('progress_built') : t('progress_not_built')}</li>
          {#if chosen.record.team_sheet}<li>{t('progress_team')}</li>{/if}
          {#if chosen.checked}<li>{t('progress_checked')}</li>{/if}
        </ul>
        <p class="buttons">
          {#if !chosen.checked}
            <button
              type="button"
              class="button"
              disabled={busy}
              onclick={() => mark(chosen, false)}
            >
              {t('progress_mark_checked')}
            </button>
          {/if}
          <button type="button" class="plain" disabled={busy} onclick={() => mark(chosen, true)}>
            {t('progress_revoke')}
          </button>
          <button type="button" class="plain" onclick={() => (open = null)}>
            {t('progress_close')}
          </button>
        </p>
      </section>
    {/if}
  {/if}
  {#if roster && roster.length > 0}
    <ClassBadgeWall {client} {labels} {classId} {className} {awards} {nicknameOf} off={wallOff} />
  {/if}
  {#if roster && awards.length > 0}
    <h4>{t('badge_mine')}</h4>
    <ModuleNotice
      module="certificates"
      token={async () => (await client.session())?.accessToken ?? null}
      {labels}
    />
    <div class="print">
      <label for={`pb-${classId}`}>{t('progress_print_badge')}</label>
      <select id={`pb-${classId}`} bind:value={printBadge}>
        <option value="">{t('progress_print_all')}</option>
        {#each [...new Set(awards.map((a) => a.badge_id))] as id (id)}
          <option value={id}>{badgeName(id)}</option>
        {/each}
      </select>
      <label for={`pk-${classId}`}>{t('progress_print_kind')}</label>
      <select id={`pk-${classId}`} bind:value={printKind}>
        <option value="certificate">{t('progress_print_certificates')}</option>
        <option value="card">{t('progress_print_cards')}</option>
      </select>
      <button type="button" class="button" disabled={busy} onclick={printClass}>
        {t('progress_print_download')}
      </button>
      <p class="muted">{t('progress_print_note')}</p>
    </div>
    <ul class="awards">
      {#each roster.filter((l) => awards.some((a) => a.learner_id === l.id)) as l (l.id)}
        <li>
          <strong>{l.nickname}:</strong>
          {#each awards.filter((a) => a.learner_id === l.id) as a (a.id)}
            <span class="award">
              {badgeName(a.badge_id)}
              <button
                type="button"
                class="plain"
                disabled={busy}
                onclick={() => revokeBadge(a, l.nickname)}
              >
                {t('progress_revoke_badge')}
              </button>
            </span>
          {/each}
        </li>
      {/each}
    </ul>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</details>

<style>
  .basics {
    margin: var(--space-4) 0;
    padding: var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }

  .basics ul {
    padding: 0;
    list-style: none;
  }

  .basics li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--tap);
  }

  .basics-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  button.link {
    border: 0;
    background: none;
    color: var(--color-accent);
    text-decoration: underline;
    cursor: pointer;
    min-height: 24px;
  }

  summary {
    min-height: 44px;
    padding-block: 0.6rem;
    cursor: pointer;
  }
  select {
    font: inherit;
    min-height: 44px;
    margin-inline-start: var(--space-2);
  }
  .scroll {
    overflow-x: auto;
    max-width: 100%;
  }
  table {
    border-collapse: collapse;
  }
  th,
  td {
    border: 1px solid var(--color-border);
    padding: 0.25rem;
    text-align: center;
  }
  thead th {
    font-size: 0.75rem;
    font-weight: 600;
    max-width: 6rem;
    overflow-wrap: anywhere;
  }
  tbody th {
    text-align: left;
    white-space: nowrap;
  }
  .cell {
    min-width: 44px;
    min-height: 44px;
    font: inherit;
    border: 0;
    background: var(--color-surface);
    color: var(--color-text);
    cursor: pointer;
  }
  .record {
    margin-block: var(--space-2);
    padding: var(--space-2);
    border-left: 4px solid var(--color-accent);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .button {
    border: 0;
    font: inherit;
    font-weight: 600;
    min-height: 44px;
    cursor: pointer;
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  .print {
    display: grid;
    gap: var(--space-2);
    max-width: 24rem;
    margin-block: var(--space-2);
  }
  .awards li {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
    align-items: center;
    padding-block: 0.25rem;
  }
  .award {
    display: inline-flex;
    gap: 0.25rem;
    align-items: center;
  }
  .error {
    color: var(--color-error);
  }
</style>
