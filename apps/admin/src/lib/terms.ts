// School terms (parent engagement PE-18, migration 0067): the dates Steady supporter counts in.
// Set once a year from the Department of Basic Education's school calendar.

export interface TermRow {
  year: number;
  term: number;
  starts: string;
  ends: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** One term from the form, or what is wrong. Both dates empty removes the term. */
export function termForm(
  form: FormData
):
  | { year: number; term: number; starts: string | null; ends: string | null }
  | { problems: string[] } {
  const problems: string[] = [];
  const year = Number(form.get('year'));
  const term = Number(form.get('term'));
  const starts = String(form.get('starts') ?? '').trim();
  const ends = String(form.get('ends') ?? '').trim();
  if (!Number.isInteger(year) || year < 2024 || year > 2100) problems.push('Year: 2024 to 2100.');
  if (![1, 2, 3, 4].includes(term)) problems.push('Term: 1 to 4.');
  if (!starts && !ends)
    return problems.length ? { problems } : { year, term, starts: null, ends: null };
  if (!DATE.test(starts) || !DATE.test(ends)) problems.push('Give both dates.');
  else {
    if (starts >= ends) problems.push('The term must end after it starts.');
    if (starts.slice(0, 4) !== String(year)) problems.push('The term must start in its year.');
  }
  return problems.length ? { problems } : { year, term, starts, ends };
}
