// Events → Templates (event builder spec EV-3, EV-4, EV-31; ADR-0026): the template builder and
// the review kind for content/events/<id>/template.json. Competition managers build a template
// from blocks with forms generated from each block's schema, mark which settings an organiser may
// change, play a dry run, and save it as a pull request (a person merges it). The review flow then
// sends it for review (only once a dry run on the saved file passes), approves and publishes it;
// those status changes merge from the back office like other content (ADR-0012).
import { prettyJson } from '../../../../packages/settings/src/json';
import { dryRun } from '../../../../packages/events/src/dryrun';
import { fieldsOf, parseSettings, readFields } from '../../../../packages/events/src/forms';
import {
  checkTemplate,
  findBlock,
  LIBRARY,
  runsAs
} from '../../../../packages/events/src/template';
import type { ContentKind, Decision, Item, StatusChange } from './kinds';
import { onlyTopStatusChanged, withTopStatus } from './packs';

export const EVENTS_FOLDER = 'content/events';
export const templatePath = (id: string) => `${EVENTS_FOLDER}/${id}/template.json`;
export const TEMPLATE_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export interface TemplateBlock {
  block: string;
  version: number;
  settings: Record<string, unknown>;
  organiser: string[];
}

export interface TemplateFile {
  id: string;
  version: number;
  title: string;
  about: string;
  format: string | null;
  status: 'draft' | 'in_review' | 'published';
  origin: 'built_in' | 'back_office';
  reviewed_by: string | null;
  blocks: TemplateBlock[];
}

export interface TemplateSummary extends Item {
  version: number;
  blocks: string[];
  origin: string;
}

const statusOf = (v: unknown): Item['status'] =>
  v === 'in_review' || v === 'published' ? v : 'draft';

export function summariseTemplate(id: string, text: string): TemplateSummary {
  const t = JSON.parse(text) as Partial<TemplateFile>;
  return {
    id,
    title: typeof t.title === 'string' ? t.title : id,
    status: statusOf(t.status),
    reviewedBy: typeof t.reviewed_by === 'string' && t.reviewed_by.trim() ? t.reviewed_by : null,
    buildTestedBy: 'n/a',
    version: Number(t.version ?? 1),
    blocks: Array.isArray(t.blocks) ? t.blocks.map((b) => String(b.block)) : [],
    origin: String(t.origin ?? 'back_office')
  };
}

export const TEMPLATE_CHECKLIST: { key: string; label: string }[] = [
  { key: 'dry_run', label: 'I played a dry run and read its schedule, ranking and exports' },
  {
    key: 'rules_match',
    label: 'The settings match the rulebook or format it follows (points, times, penalties)'
  },
  { key: 'locked_right', label: 'Organisers can change only what they should; the rest is locked' },
  { key: 'fair', label: 'Ranking, tie-breakers and knockouts are fair and explained' },
  { key: 'safety', label: 'Inspection covers safety (battery only, no mains, no coin cells)' },
  { key: 'privacy', label: 'It asks for no personal data beyond what its blocks need' }
];

const after = (decision: Decision, name: string | null): StatusChange => {
  switch (decision) {
    case 'sent_for_review':
      return { status: 'in_review' };
    case 'approved':
      return { reviewedBy: name, status: 'published' };
    case 'build_tested':
      return {};
    case 'changes_requested':
    case 'unpublished':
      return { status: 'draft', reviewedBy: null };
  }
};

export const EVENT_TEMPLATE: ContentKind<TemplateSummary> = {
  type: 'event_template',
  noun: 'event template',
  path: templatePath,
  list: { folder: EVENTS_FOLDER, entries: 'dirs', skip: ['starters'] },
  summarise: summariseTemplate,
  withStatus: withTopStatus,
  onlyStatusChanged: onlyTopStatusChanged,
  after: (_t, decision, name) => after(decision, name),
  checklist: TEMPLATE_CHECKLIST
};

/** A dry run of the file on main must pass before it is sent for review (EV-4). */
export function reviewBlocker(text: string): string | null {
  const r = dryRun(JSON.parse(text));
  return r.problems.length === 0
    ? null
    : `The dry run found problems, so it can't go for review yet: ${r.problems.join('; ')}`;
}

/** A new template copied from another (EV-3): a draft at version 1, made in the back office. */
export function copyTemplate(from: TemplateFile, id: string, title: string): TemplateFile {
  return {
    ...structuredClone(from),
    id,
    version: 1,
    title,
    format: null,
    status: 'draft',
    origin: 'back_office',
    reviewed_by: null
  };
}

/** Reads every block's settings and organiser ticks from the builder's form. */
export function readBuilder(
  draft: TemplateFile,
  get: (name: string) => string | null,
  getAll: (name: string) => string[]
): TemplateFile {
  const next = structuredClone(draft);
  next.title = (get('title') ?? draft.title).trim();
  next.about = (get('about') ?? draft.about).trim();
  next.blocks = draft.blocks.map((b, n) => {
    const def = findBlock(b.block, b.version);
    if (!def) return b;
    const settings = readFields(def, `b${n}`, get, getAll);
    const organiser = fieldsOf(def)
      .map((f) => f.key)
      .filter((k) => get(`b${n}.org.${k}`) === 'on');
    return { ...b, settings, organiser };
  });
  return next;
}

/** Default settings for a block added in the builder: the first value each field allows. */
export function blankBlock(id: string): TemplateBlock | null {
  const def = LIBRARY.filter((b) => b.id === id).sort((a, b) => b.version - a.version)[0];
  if (!def) return null;
  const settings: Record<string, unknown> = {};
  for (const f of fieldsOf(def)) {
    if (f.kind === 'number') settings[f.key] = f.min ?? 0;
    else if (f.kind === 'boolean') settings[f.key] = false;
    else if (f.kind === 'choice') settings[f.key] = f.options[0];
    else if (f.kind === 'multi') settings[f.key] = f.options.slice(0, 1);
    else if (f.kind === 'fixed') settings[f.key] = f.value;
    else if (f.kind === 'json') settings[f.key] = structuredClone(f.example);
    else
      settings[f.key] = f.options.map((o) => ({
        id: o,
        ...Object.fromEntries(f.columns.map((c) => [c.key, c.max ?? c.min ?? 1]))
      }));
  }
  return { block: def.id, version: def.version, settings, organiser: [] };
}

export type BuilderAction =
  { kind: 'add'; block: string } | { kind: 'remove'; at: number } | { kind: 'up'; at: number };

export function applyAction(draft: TemplateFile, action: BuilderAction): TemplateFile {
  const next = structuredClone(draft);
  if (action.kind === 'add') {
    const b = blankBlock(action.block);
    if (b && !next.blocks.some((x) => x.block === b.block)) next.blocks.push(b);
  } else if (action.kind === 'remove') {
    next.blocks.splice(action.at, 1);
  } else if (action.at > 0 && action.at < next.blocks.length) {
    const [b] = next.blocks.splice(action.at, 1);
    if (b) next.blocks.splice(action.at - 1, 0, b);
  }
  return next;
}

/** Everything wrong with a draft: settings per block, then the template checks. */
export function problemsOf(draft: TemplateFile): string[] {
  const out: string[] = [];
  for (const b of draft.blocks) {
    const def = findBlock(b.block, b.version);
    if (!def) continue;
    const r = parseSettings(def, b.settings);
    if (!r.ok) out.push(...r.problems);
  }
  if (draft.title.length === 0) out.push('title: give the template a title');
  if (draft.about.length === 0) out.push('about: say what the template is for');
  return out.length > 0 ? out : checkTemplate(draft, draft.id);
}

/**
 * The file to save: a changed template becomes a draft at the next version (EV-5: events keep the
 * version they were created from), so it goes through review again. Nothing changed, nothing saved.
 */
export function fileToSave(
  draft: TemplateFile,
  onMain: TemplateFile | null
): { text: string; file: TemplateFile } | null {
  const body = (t: TemplateFile) =>
    JSON.stringify({ title: t.title, about: t.about, blocks: t.blocks });
  if (onMain && body(onMain) === body(draft)) return null;
  const file: TemplateFile = {
    ...draft,
    version: onMain ? onMain.version + 1 : draft.version,
    status: 'draft',
    reviewed_by: null
  };
  return { text: prettyJson(file), file };
}

/** A branch name for a builder save, unique per second: admin/event-template-x-20261206-101500. */
export function builderBranch(id: string, now: Date): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  return `admin/event-template-${id}-${stamp}`;
}

/**
 * What to record for organisers (EV-30, migration 0105) about the template file on main: a
 * published version becomes available for new events; any other status takes that version away
 * (only if it was recorded). Null when there is nothing to record or the template is broken.
 */
export function organiserRecord(
  file: TemplateFile,
  recorded: boolean
): {
  p_id: string;
  p_version: number;
  p_format: string;
  p_available: boolean;
  p_scoring: Record<string, unknown> | null;
} | null {
  const format = runsAs(file as Parameters<typeof runsAs>[0]);
  if (!format) return null;
  const available = file.status === 'published';
  if (!available && !recorded) return null;
  // What the referee's phone, event day and the database run the event with: a mission
  // template's sheets, timer and draw (EV-d), and any template's checklist (inspection version 2),
  // badges, practice slots, boards, qualifying and knockout (EV-e); branding, awards and
  // certificates and exports (EV-f).
  const of = (id: string, version?: number) =>
    file.blocks.find((b) => b.block === id && (version === undefined || b.version === version))
      ?.settings ?? null;
  const rules: Record<string, unknown> = {
    ...(format === 'robot_missions'
      ? {
          sheets: of('mission_sheet')?.['sheets'] ?? [],
          timer: of('round_timer'),
          draw: of('field_draw')
        }
      : {}),
    inspection: of('inspection', 2),
    accreditation: of('accreditation'),
    practice: of('practice'),
    boards: of('boards'),
    qualifying: of('qualifying'),
    knockout: of('knockout_score'),
    // Branding, award names and limits, and certificates (EV-f).
    branding: of('branding'),
    awards: of('awards', 2),
    certificates: of('certificates', 2),
    // Which exports, and the post-event report's headings (EV-27).
    exports: of('exports'),
    // The table plan's project categories the organiser picks from (EV-93, EV-SF-g2a).
    table_plan: of('table_plan') ? { categories: of('table_plan')?.['categories'] ?? [] } : null
  };
  const kept = Object.entries(rules).filter(
    ([k, v]) => v !== null || k === 'timer' || k === 'draw'
  );
  const p_scoring = kept.some(([, v]) => v !== null) ? Object.fromEntries(kept) : null;
  return {
    p_id: file.id,
    p_version: file.version,
    p_format: format,
    p_available: available,
    p_scoring
  };
}
