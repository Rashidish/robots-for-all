// The fit check by rendering (docs/specs/the-build.md TB-20, TB-j2). The back office runs no page
// scripts, so it links to /build/fit/ on the drafts site with the issue's editions in the link's
// fragment: the browser draws each page per language side by side and measures it. A fragment is
// never sent to a server. The editions carry no learner's name (TB-f); pictures stay behind, and
// the sample's stand in for the slots the issue fills.
import { dropsOf } from './fit';
import { editorPages, readForm } from './form';
import { blank, type Learners, PICTURE_SLOTS, type PictureSlot } from './issue';

export interface FitLink {
  /** YYYY-MM */
  month: string;
  number: number;
  /** One edition per language, English first. */
  editions: Record<string, Learners>;
  /** The picture slots the issue fills. */
  pictures: PictureSlot[];
}

const toBase64Url = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const fromBase64Url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** The link's fragment, without the "#". */
export function encodeFitLink(link: FitLink): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(link)));
}

/**
 * An edition rebuilt slot by slot through the editor's own form, so only the fields the pages
 * draw come through, each a string; null when it isn't one.
 */
export function cleanEdition(v: unknown): Learners | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const l = v as Partial<Learners>;
  const b = blank();
  const obj = <T extends object>(x: unknown, d: T): T =>
    x && typeof x === 'object' && !Array.isArray(x) ? { ...d, ...(x as T) } : d;
  const list = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
  try {
    const merged: Learners = {
      ...b,
      cover: obj(l.cover, b.cover),
      note: typeof l.note === 'string' ? l.note : '',
      news: list(l.news),
      did: { ...obj(l.did, b.did), items: list(obj(l.did, b.did).items) },
      maker: l.maker ? obj(l.maker, { name: '', job: '', quote: '' }) : null,
      story: { ...obj(l.story, b.story), steps: list(l.story?.steps), links: list(l.story?.links) },
      robot: {
        ...obj(l.robot, b.robot),
        labels: list(l.robot?.labels),
        articles: list<Learners['robot']['articles'][number]>(l.robot?.articles).length
          ? list(l.robot?.articles)
          : b.robot.articles
      },
      missions: list(l.missions),
      winners: l.winners
        ? { ...obj(l.winners, { title: '', places: [] }), places: list(l.winners.places) }
        : null,
      coming: list(l.coming),
      back: {
        quiz: list(l.back?.quiz),
        bug: obj(l.back?.bug, b.back.bug),
        teaser: obj(l.back?.teaser, b.back.teaser)
      }
    };
    const values = new Map<string, string>();
    for (const page of editorPages(merged))
      for (const f of page.fields) values.set(f.name, typeof f.value === 'string' ? f.value : '');
    for (const d of dropsOf({ ...merged, drops: list<string>(l.drops) }))
      values.set(`drop.${d}`, 'yes');
    return readForm((n) => values.get(n) ?? null);
  } catch {
    return null;
  }
}

/** The link from its fragment, or null when it is missing or broken. */
export function decodeFitLink(fragment: string): FitLink | null {
  try {
    const raw = JSON.parse(
      new TextDecoder().decode(fromBase64Url(fragment.replace(/^#/, '')))
    ) as Partial<FitLink>;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(raw.month))) return null;
    const editions: Record<string, Learners> = {};
    for (const [lang, ed] of Object.entries(raw.editions ?? {})) {
      const clean = /^[a-z]{2,3}$/.test(lang) ? cleanEdition(ed) : null;
      if (clean) editions[lang] = clean;
    }
    if (Object.keys(editions).length === 0) return null;
    return {
      month: String(raw.month),
      number: Number.isInteger(raw.number) ? Number(raw.number) : 1,
      editions,
      pictures: (Array.isArray(raw.pictures) ? raw.pictures : []).filter((s): s is PictureSlot =>
        (PICTURE_SLOTS as readonly string[]).includes(s)
      )
    };
  } catch {
    return null;
  }
}
