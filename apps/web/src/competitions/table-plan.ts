// The table plan (EV-91, EV-SF-e; migration 0440) and the judging-hall rule (EV-92, EV-SF-f;
// migration 0441): the forms the organiser fills in, what is sent, and how a table, a project ID
// and a closed hall are shown on passes, the desk, the big screen and My event.
import {
  CATEGORY_CODE,
  HALL_RULE_LIMITS,
  PROJECT_CATEGORIES,
  rowLabel,
  TABLE_PLAN_LIMITS
} from '../../../../packages/events/src/blocks';

export interface PlanTable {
  id: string;
  row: string;
  number: number;
  width_cm: number;
  depth_cm: number;
}
export interface PlanHall {
  id: string;
  name: string;
  rows: { label: string; tables: number; width_cm: number; depth_cm: number }[];
  tables: PlanTable[];
}
export interface TableAt {
  hall: string;
  hall_id: string;
  row: string;
  number: number;
  width_cm: number;
  depth_cm: number;
}
export interface PlanProject {
  stand_id: string;
  name: string;
  team: string | null;
  category: string | null;
  code: string | null;
  table_id: string | null;
  table: TableAt | null;
}
/** A project category the organiser picks from (EV-93): its code, name and sub-categories. */
export interface ProjectCategory {
  code: string;
  name: string;
  subs: string[];
}
export interface TablePlan {
  id: string;
  on: boolean;
  can_edit: boolean;
  /** The event's template's categories (migration 0455); [] when it has none. */
  categories?: ProjectCategory[];
  halls: PlanHall[];
  projects: PlanProject[];
}
export interface HallClosure {
  id?: string;
  hall: string | null;
  hall_name: string | null;
  starts_at: string;
  ends_at: string;
}
/** A team's own project with its table (my_project_tables). */
export interface MyProjectTable {
  competition_id: string;
  team_id: string;
  name: string;
  code: string;
  table: TableAt | null;
}
/** A pass with the judging times that close a hall to it (my_pass_halls). */
export interface PassHalls {
  pass: string;
  competition: string;
  adults_wait: boolean;
  closed: { hall_name: string | null; starts_at: string; ends_at: string }[];
}

export interface RowForm {
  label: string;
  tables: string;
  width: string;
  depth: string;
}
export interface HallForm {
  id: string | null;
  name: string;
  rows: RowForm[];
}

const D = TABLE_PLAN_LIMITS;

/** A new row after the hall's last one, with the default table size. */
export const newRow = (rows: readonly RowForm[]): RowForm => ({
  label: rowLabel(rows.length),
  tables: '10',
  width: String(D.widthCm.default),
  depth: String(D.depthCm.default)
});

export const hallForm = (halls: readonly PlanHall[]): HallForm[] =>
  halls.map((h) => ({
    id: h.id,
    name: h.name,
    rows: h.rows.map((r) => ({
      label: r.label,
      tables: String(r.tables),
      width: String(r.width_cm),
      depth: String(r.depth_cm)
    }))
  }));

const whole = (s: string, min: number, max: number): number | null => {
  const n = Number(s.trim());
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

/** What save_table_plan_halls takes, or null when something is out of bounds. */
export function hallsPayload(form: readonly HallForm[]) {
  if (form.length > D.halls) return null;
  const names = new Set<string>();
  const out = [];
  for (const h of form) {
    const name = h.name.trim();
    if (name.length < 1 || name.length > D.hallName || names.has(name.toLowerCase())) return null;
    names.add(name.toLowerCase());
    if (h.rows.length < 1 || h.rows.length > D.rows) return null;
    const labels = new Set<string>();
    const rows = [];
    for (const r of h.rows) {
      const label = r.label.trim().toUpperCase();
      const tables = whole(r.tables, 1, D.tablesPerRow);
      const width = whole(r.width, D.widthCm.min, D.widthCm.max);
      const depth = whole(r.depth, D.depthCm.min, D.depthCm.max);
      if (!/^[A-Z]{1,2}$/.test(label) || labels.has(label)) return null;
      if (tables === null || width === null || depth === null) return null;
      labels.add(label);
      rows.push({ label, tables, width_cm: width, depth_cm: depth });
    }
    out.push({ ...(h.id ? { id: h.id } : {}), name, rows });
  }
  return out;
}

/** A category code as typed (eng → ENG), or null when it isn't 2 to 5 letters. */
export const categoryCode = (s: string): string | null => {
  const c = s.trim().toUpperCase();
  return CATEGORY_CODE.test(c) ? c : null;
};

/** A table as shown: "Main hall · B4". */
export const tableName = (t: Pick<TableAt, 'hall' | 'row' | 'number'>) =>
  `${t.hall} · ${t.row}${t.number}`;

/** The table plan's tables, hall by hall, with the project on each (for the big screen). */
export function hallBoard(plan: TablePlan) {
  const on = new Map(plan.projects.filter((p) => p.table_id).map((p) => [p.table_id, p]));
  return plan.halls.map((h) => ({
    id: h.id,
    name: h.name,
    rows: h.rows.map((r) => ({
      label: r.label,
      tables: h.tables
        .filter((x) => x.row === r.label)
        .map((x) => ({ id: x.id, number: x.number, project: on.get(x.id) ?? null }))
    }))
  }));
}

export interface ClosureForm {
  hall: string;
  from: string;
  to: string;
}

/** A time as the datetime-local box shows it, in the phone's own time. */
export const localInput = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const closureForm = (times: readonly HallClosure[]): ClosureForm[] =>
  times.map((c) => ({
    hall: c.hall ?? '',
    from: localInput(c.starts_at),
    to: localInput(c.ends_at)
  }));

/** What save_hall_closures takes, or null when a time is missing, backwards or too long. */
export function closuresPayload(form: readonly ClosureForm[]) {
  if (form.length > HALL_RULE_LIMITS.times) return null;
  const out = [];
  for (const c of form) {
    const from = new Date(c.from);
    const to = new Date(c.to);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null;
    const ms = to.getTime() - from.getTime();
    if (ms <= 0 || ms > HALL_RULE_LIMITS.hours * 3_600_000) return null;
    out.push({ hall: c.hall || null, starts_at: from.toISOString(), ends_at: to.toISOString() });
  }
  return out;
}

/** The judging time closing this hall now (hall null: the venue's door), if any. */
export const closedNow = (
  times: readonly Pick<HallClosure, 'hall' | 'starts_at' | 'ends_at'>[],
  hall: string | null,
  at: number
) =>
  times.find(
    (c) =>
      (hall === null ? c.hall === null : c.hall === null || c.hall === hall) &&
      at >= Date.parse(c.starts_at) &&
      at < Date.parse(c.ends_at)
  ) ?? null;

/** "09:00–12:00", in the phone's own time. */
export const timeSpan = (from: string, to: string) => {
  const hm = (iso: string) => {
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  return `${hm(from)}–${hm(to)}`;
};

/**
 * The categories the organiser picks from (EV-SF-g2a): the event's template's, else the 13 every
 * table plan starts with. A code typed by hand stays possible ("Another code").
 */
export const planCategories = (plan: Pick<TablePlan, 'categories'>): ProjectCategory[] =>
  plan.categories && plan.categories.length > 0 ? plan.categories : PROJECT_CATEGORIES;

/** The picker's choice for a project's code: '' none, a listed code, or 'other' (typed). */
export const categoryChoice = (code: string, list: ProjectCategory[]): string =>
  code.trim() === ''
    ? ''
    : list.some((c) => c.code === code.trim().toUpperCase())
      ? code.trim().toUpperCase()
      : 'other';

/** A listed category's name for a project's code, or null. */
export const categoryName = (code: string | null, list: ProjectCategory[]): string | null =>
  code === null ? null : (list.find((c) => c.code === code)?.name ?? null);
