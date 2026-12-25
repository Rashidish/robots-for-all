// Event templates (event builder spec EV-2, EV-5, EV-6; ADR-0026): content/events/<id>/template.json,
// composed of blocks from the library with their settings, checked at build against each block's
// schema and against each other. A template's `version` goes up whenever it changes, and an event
// keeps the version it was created from (EV-5).
import { z } from 'astro/zod';
import { findBlock, LIBRARY } from './blocks';

export * from './blocks';

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const TemplateBlock = z
  .object({
    block: z.string().min(1),
    version: z.number().int().min(1),
    settings: z.record(z.string(), z.unknown()),
    /** Settings an organiser may change when creating an event; every other setting is locked. */
    organiser: z.array(z.string()).default([])
  })
  .strict();

export const Template = z
  .object({
    id: z.string().regex(ID),
    version: z.number().int().min(1),
    title: z.string().min(1).max(80),
    about: z.string().min(1).max(400),
    /** Today's competition format this template carries (EV-6), or null for a new template. */
    format: z
      .enum([
        'sim_challenge',
        'season_run',
        'maze_day',
        'robot_timed',
        'robot_showcase',
        'robot_match',
        'robot_missions'
      ])
      .nullable(),
    status: z.enum(['draft', 'in_review', 'published']),
    origin: z.enum(['built_in', 'back_office']),
    reviewed_by: z.string().nullable(),
    blocks: z.array(TemplateBlock).min(1)
  })
  .strict()
  .refine((t) => t.status !== 'published' || t.reviewed_by !== null, {
    message: 'a published template needs reviewed_by',
    path: ['reviewed_by']
  });
export type Template = z.infer<typeof Template>;

/** Today's formats and the templates that carry them (EV-6; migration 0101 uses the same map). */
export const FORMAT_TEMPLATES = {
  sim_challenge: 'simulator-challenge',
  season_run: 'season-skills-run',
  maze_day: 'surprise-maze-day',
  robot_timed: 'timed-run',
  robot_showcase: 'showcase',
  robot_match: 'robot-matches',
  robot_missions: 'mission-day'
} as const;

/**
 * Checks a template file: its shape, then each block against the library (exists at that version,
 * settings valid, organiser keys are real settings), then the blocks against each other (no block
 * twice, every required block present, no excluded pair, exactly one scoring block). Returns the
 * problems found; an empty list means the template is good.
 */
export function checkTemplate(raw: unknown, folder?: string): string[] {
  const parsed = Template.safeParse(raw);
  if (!parsed.success)
    return parsed.error.issues.map((i) => `${i.path.join('.') || '(file)'}: ${i.message}`);
  const t = parsed.data;
  const problems: string[] = [];
  if (folder !== undefined && folder !== t.id)
    problems.push(`id ${t.id} doesn't match its folder ${folder}`);
  if (t.format !== null && FORMAT_TEMPLATES[t.format] !== t.id)
    problems.push(`format ${t.format} belongs to template ${FORMAT_TEMPLATES[t.format]}`);

  const ids = t.blocks.map((b) => b.block);
  for (const [n, b] of t.blocks.entries()) {
    const at = `blocks.${n} (${b.block})`;
    const def = findBlock(b.block, b.version);
    if (!def) {
      const known = LIBRARY.some((x) => x.id === b.block);
      problems.push(`${at}: ${known ? `no version ${b.version}` : 'no such block'}`);
      continue;
    }
    if (ids.indexOf(b.block) !== n) problems.push(`${at}: used twice`);
    const s = def.settings.safeParse(b.settings);
    if (!s.success)
      for (const i of s.error.issues)
        problems.push(`${at}.settings.${i.path.join('.')}: ${i.message}`);
    for (const k of b.organiser)
      if (!(k in b.settings)) problems.push(`${at}: organiser setting ${k} isn't a setting`);
    for (const r of def.requires)
      if (!ids.includes(r)) problems.push(`${at}: needs the ${r} block`);
    for (const x of def.excludes)
      if (ids.includes(x)) problems.push(`${at}: can't share a template with ${x}`);
  }
  // Certificates in the branding pack's design need the pack on certificates (EV-25, EV-26).
  const cert = t.blocks.find((b) => b.block === 'certificates');
  const brand = t.blocks.find((b) => b.block === 'branding');
  if (
    (cert?.settings as { design?: string } | undefined)?.design === 'branding' &&
    !((brand?.settings as { on?: string[] } | undefined)?.on ?? []).includes('certificates')
  )
    problems.push(
      "certificates in the branding pack's design need the branding block on certificates"
    );
  // A field draw for named categories needs those categories (EV-23).
  const drawn =
    (
      t.blocks.find((b) => b.block === 'field_draw')?.settings as
        { categories?: string[] } | undefined
    )?.categories ?? [];
  const cats = (
    (
      t.blocks.find((b) => b.block === 'categories')?.settings as
        { ranges?: { id: string }[] } | undefined
    )?.ranges ?? []
  ).map((r) => r.id);
  for (const c of drawn)
    if (!cats.includes(c)) problems.push(`field_draw: ${c} is not one of the categories`);
  // A block that refines another present (the project rubric with the exhibition) counts with it.
  const scoring = t.blocks.filter((b) => {
    const def = findBlock(b.block, b.version);
    return def?.role === 'scoring' && !(def.refines !== undefined && ids.includes(def.refines));
  });
  if (scoring.length !== 1)
    problems.push(`needs exactly one scoring block (has ${scoring.length})`);
  return problems;
}

/** A template's settings for one block (after checkTemplate passed), or undefined if absent. */
export function settingsOf<T = Record<string, unknown>>(t: Template, block: string): T | undefined {
  return t.blocks.find((b) => b.block === block)?.settings as T | undefined;
}

export type Format = keyof typeof FORMAT_TEMPLATES;

/**
 * The competition format an event made from this template runs on (EV-30): a built-in template's
 * own format, otherwise the one its scoring block belongs to (a simulator block by its world).
 * Every valid template has exactly one scoring block, so this is null only for a broken one.
 */
export function runsAs(t: Pick<Template, 'format' | 'blocks'>): Format | null {
  if (t.format) return t.format;
  for (const b of t.blocks) {
    if (b.block === 'timed_run') return 'robot_timed';
    if (b.block === 'rubric') return 'robot_showcase';
    if (b.block === 'match_play') return 'robot_match';
    if (b.block === 'mission_sheet') return 'robot_missions';
    // An exhibition (a science fair) runs as a showcase (EV-SF-g2a): real things at a venue,
    // checked in and inspected, judged by people; its stands carry the marks, not runs.
    if (b.block === 'exhibition') return 'robot_showcase';
    if (b.block === 'simulator_entries') {
      const world = b.settings['world'];
      return world === 'season' ? 'season_run' : world === 'maze' ? 'maze_day' : 'sim_challenge';
    }
  }
  return null;
}
