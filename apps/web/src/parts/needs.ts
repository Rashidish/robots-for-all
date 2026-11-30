// A lesson's "What you need" lines (robot-parts-next spec §2.2): its own parts, each with its
// catalogue part when it names one, plus a catalogue part for each Machines and Electronics topic
// the lesson uses that isn't listed yet (one obvious part per topic, added once).
import type { NeedLine, Part } from '../../../../packages/settings/src/parts';

interface LessonParts {
  parts: readonly {
    item: string;
    qty: number;
    substitute?: string | undefined;
    part?: string | undefined;
  }[];
  machines: readonly string[];
  electronics: readonly string[];
}

export function lessonNeeds(
  data: LessonParts,
  catalogue: ReadonlyMap<string, Part>,
  partName: (id: string) => string
): NeedLine[] {
  const needs: NeedLine[] = data.parts.map((p) => ({
    item: p.item,
    qty: p.qty,
    substitute: p.substitute,
    part: p.part ? catalogue.get(p.part) : undefined
  }));
  const listed = new Set(needs.flatMap((n) => (n.part ? [n.part.id] : [])));
  const listedTopics = new Set(
    needs.flatMap((n) => [n.part?.machine, n.part?.electronic].filter((x): x is string => !!x))
  );
  for (const [field, ids] of [
    ['machine', data.machines],
    ['electronic', data.electronics]
  ] as const)
    for (const topic of ids) {
      if (listedTopics.has(topic)) continue;
      const part = [...catalogue.values()].find((x) => x[field] === topic && !listed.has(x.id));
      if (!part) continue;
      listed.add(part.id);
      listedTopics.add(topic);
      needs.push({ item: partName(part.id), qty: 1, part });
    }
  return needs;
}
