// Lesson library filters (M2 spec FR-9). Pure logic, shared by the page script and unit tests,
// and by the community project list (project library PL-5: one filter bar for both).

export interface Filters {
  grade: number | null;
  mechanism: string | null;
  /** Highest cost in rand, or null for any. */
  maxCost: number | null;
  /** A Machines topic the lesson uses (machines spec FR-13), or null for any. */
  machine: string | null;
  /** "Parts I have" (project library PL-5): catalogue part ids, or null for any. Only lessons and
   * projects whose catalogue parts are all in it match; household things never count. */
  have: string[] | null;
}

export interface Filterable {
  grades: number[];
  mechanism: string;
  cost: number;
  machines: string[];
  /** Catalogue parts it needs. */
  parts?: string[];
}

export function matches(lesson: Filterable, f: Filters): boolean {
  return (
    (f.grade === null || lesson.grades.includes(f.grade)) &&
    (f.mechanism === null || lesson.mechanism === f.mechanism) &&
    (f.maxCost === null || lesson.cost <= f.maxCost) &&
    (f.machine === null || lesson.machines.includes(f.machine)) &&
    (f.have === null || (lesson.parts ?? []).every((p) => f.have?.includes(p)))
  );
}

const num = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null);

const word = (v: string | null) => (v && /^[a-z-]+$/.test(v) ? v : null);

const PART = /^[a-z]+(-[a-z]+)*$/; // the catalogue's part ids

/** Part ids from "?have=hobby-motor,aa-battery"; bad ids are left out, an empty list is "any". */
export function partsFrom(v: string | null): string[] | null {
  const ids = [...new Set((v ?? '').split(',').filter((id) => PART.test(id)))].slice(0, 200);
  return ids.length ? ids : null;
}

/** Reads filters from a URL query (?grade=4&mechanism=gear&cost=10&machine=crank&have=a,b); bad
 * values mean "any". */
export function fromQuery(params: URLSearchParams): Filters {
  return {
    grade: num(params.get('grade')),
    mechanism: word(params.get('mechanism')),
    maxCost: num(params.get('cost')),
    machine: word(params.get('machine')),
    have: partsFrom(params.get('have'))
  };
}

/** Writes filters back to a query string, leaving out "any". */
export function toQuery(f: Filters): string {
  const p = new URLSearchParams();
  if (f.grade !== null) p.set('grade', String(f.grade));
  if (f.mechanism !== null) p.set('mechanism', f.mechanism);
  if (f.maxCost !== null) p.set('cost', String(f.maxCost));
  if (f.machine !== null) p.set('machine', f.machine);
  if (f.have !== null) p.set('have', f.have.join(','));
  const s = p.toString();
  return s ? `?${s}` : '';
}
