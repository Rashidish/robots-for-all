// Templates an organiser can run an event from (event builder EV-30, EV-5): the published
// templates in content/events, each with the competition format it runs on. The database keeps
// the list organisers may actually use (migration 0105) and refuses any other.

export interface EventTemplateChoice {
  id: string;
  version: number;
  title: string;
  format: string;
}

/** A choice's value in a select: "<id>@<version>". */
export const choiceValue = (t: Pick<EventTemplateChoice, 'id' | 'version'>) =>
  `${t.id}@${t.version}`;
export function parseChoice(v: string): { id: string; version: number } | null {
  const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)@([1-9][0-9]{0,3})$/.exec(v);
  return m?.[1] && m[2] ? { id: m[1], version: Number(m[2]) } : null;
}

/** The templates for a format, the built-in one first; a choice shows only when there are two. */
export function choicesFor(
  all: EventTemplateChoice[],
  format: string,
  builtIn: string | undefined
) {
  return all
    .filter((t) => t.format === format)
    .sort((a, b) =>
      a.id === builtIn ? -1 : b.id === builtIn ? 1 : a.title.localeCompare(b.title)
    );
}
