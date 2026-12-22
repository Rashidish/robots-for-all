// Partners and funders register FR-b2a (docs/specs/funders-register.md FR-15; migration 0371):
// links and uploads. A pasted link is read politely like the collectors' pages (our own name,
// robots rules, https only, no login, a size cap); an uploaded PDF is read in memory and never
// stored. Organisation names are found by matching the words against the register, the known
// funder names and funder-shaped names; a person ticks the ones to add. Simple rules only: no AI
// calls (FR-27).

import {
  matchRules,
  pageText,
  robotsAllows,
  type Rules,
  safeUrl,
  USER_AGENT
} from './funder-collect';

export const MAX_PAGE_BYTES = 600_000;
export const MAX_PDF_BYTES = 10_000_000;
const TIMEOUT_MS = 15_000;
const MAX_NAMES = 40;

export interface FoundPlan extends Rules {
  register: { id: string; name: string; card: string }[];
  known: string[];
}
export interface Found {
  name: string;
  /** the organisation already in the register, if any */
  id: string | null;
  card: string | null;
  /** from the known funder names list (not only the shape of the words) */
  known: boolean;
  excerpt: string;
  fit_tags: string[];
  kind: string | null;
}

/** As fr_name_key in the database: lower case, letters and digits, without "the", "(Pty) Ltd"… */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(the|pty|ltd|limited|npc|inc|nfp)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Where a name appears as whole words (any case, spaces matched loosely). */
const nameRe = (name: string) =>
  new RegExp(
    `(?<![A-Za-z0-9])${name.trim().split(/\s+/).map(escape).join('\\s+')}(?![A-Za-z0-9])`,
    'i'
  );

const SHAPES =
  /\b((?:[A-Z][\w&'’-]*\s+){1,5}(?:Foundation|Trust|Fund|Agency|Commission|Council|SETA)|Department of (?:[A-Z][a-z]+)(?:\s+(?:and\s+)?[A-Z][a-z]+){0,4}|[A-Z]{2,}[A-Za-z]*\s+SETA)\b/g;
/** Words that start a sentence rather than a name ("The", "Our", "With"…), dropped from the front. */
const LEADING =
  /^(?:The|This|That|These|Our|Their|Its|His|Her|A|An|And|With|From|By|For|To|Of|In|On|At|As|Thanks|Thank|Funded|Supported|Sponsored|Partners?)\s+/;

/** Every funder-shaped name in the text, once each, in the order found. */
export function patternNames(text: string): string[] {
  const out = new Map<string, string>();
  for (const m of text.matchAll(SHAPES)) {
    let n = (m[1] ?? '').replace(/\s+/g, ' ').trim();
    while (LEADING.test(n)) n = n.replace(LEADING, '');
    if (n.split(' ').length < 2 && !/^Department of /.test(n)) continue;
    const k = nameKey(n);
    if (k.length >= 4 && !out.has(k)) out.set(k, n);
  }
  return [...out.values()];
}

/** Up to three lines of the text around the name, at most 600 characters. */
function excerptFor(lines: string[], re: RegExp): string {
  const at = lines.filter((l) => re.test(l)).slice(0, 3);
  const s = at.join(' … ');
  return s.length > 600 ? `${s.slice(0, 599)}…` : s;
}

/**
 * The organisations the text names: ones in the register, known funder names and funder-shaped
 * names (FR-15), each with the lines it appears in and the fit tags and kind those lines match.
 * Register names come first, then known names, then shapes; at most 40.
 */
export function findNames(text: string, plan: FoundPlan): Found[] {
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const out: Found[] = [];
  const add = (name: string, id: string | null, card: string | null, known: boolean) => {
    const k = nameKey(name);
    if (k.length < 4 || seen.has(k) || out.length >= MAX_NAMES) return;
    const re = nameRe(name);
    const excerpt = excerptFor(lines, re);
    if (!excerpt) return;
    seen.add(k);
    const { tags, kind } = matchRules(excerpt, plan);
    out.push({ name, id, card, known, excerpt, fit_tags: tags, kind });
  };
  const byKey = new Map(plan.register.map((r) => [nameKey(r.name), r]));
  for (const r of [...plan.register].sort((a, b) => b.name.length - a.name.length))
    if (nameRe(r.name).test(text)) add(r.name, r.id, r.card, false);
  for (const n of [...plan.known].sort((a, b) => b.length - a.length))
    if (nameRe(n).test(text)) {
      const r = byKey.get(nameKey(n));
      add(r?.name ?? n, r?.id ?? null, r?.card ?? null, true);
    }
  for (const n of patternNames(lines.join('\n'))) {
    const r = byKey.get(nameKey(n));
    add(r?.name ?? n, r?.id ?? null, r?.card ?? null, false);
  }
  return out;
}

// --- PDFs --------------------------------------------------------------------------------------

const latin1 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000)
    s += String.fromCharCode(...b.subarray(i, Math.min(i + 0x8000, b.length)));
  return s;
};

async function inflate(data: Uint8Array): Promise<Uint8Array | null> {
  try {
    const ds = new DecompressionStream('deflate');
    const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(ds);
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

const ESC: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };

/** The words in a page's content stream: strings shown with Tj, TJ, ' and ", lines kept. */
export function contentText(content: string): string {
  let out = '';
  let i = 0;
  let inText = false;
  let pending: string[] = [];
  const n = content.length;
  const flushLine = () => {
    if (!out.endsWith('\n')) out += '\n';
  };
  while (i < n) {
    const c = content[i] as string;
    if (c === '(') {
      // a literal string, with nesting and escapes
      let depth = 1;
      let s = '';
      i++;
      while (i < n && depth > 0) {
        const d = content[i] as string;
        if (d === '\\') {
          const e = content[i + 1] ?? '';
          if (/[0-7]/.test(e)) {
            const oct = content.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] ?? '0';
            s += String.fromCharCode(parseInt(oct, 8));
            i += 1 + oct.length;
            continue;
          }
          if (e === '\r' || e === '\n') {
            i += e === '\r' && content[i + 2] === '\n' ? 3 : 2;
            continue;
          }
          s += ESC[e] ?? e;
          i += 2;
          continue;
        }
        if (d === '(') depth++;
        if (d === ')') depth--;
        if (depth > 0) s += d;
        i++;
      }
      if (inText) pending.push(s);
      continue;
    }
    if (c === '<' && content[i + 1] !== '<') {
      const end = content.indexOf('>', i);
      if (end < 0) break;
      const hex = content.slice(i + 1, end).replace(/\s+/g, '');
      // single-byte hex strings only; two-byte glyph codes (zero or control bytes) need the
      // font's own map, which isn't read here
      if (inText) {
        let s = '';
        for (let j = 0; j + 1 < hex.length; j += 2)
          s += String.fromCharCode(parseInt(hex.slice(j, j + 2), 16));
        if (![...s].some((ch) => ch.charCodeAt(0) < 0x20)) pending.push(s);
      }
      i = end + 1;
      continue;
    }
    if (c === '-' || c === '.' || (c >= '0' && c <= '9')) {
      const num = content.slice(i).match(/^-?\d*\.?\d+/)?.[0] ?? c;
      if (inText && Number(num) < -180) pending.push(' ');
      i += num.length;
      continue;
    }
    if (/[A-Za-z'"*]/.test(c)) {
      const op = content.slice(i).match(/^[A-Za-z'"*]+/)?.[0] ?? c;
      i += op.length;
      if (op === 'BT') {
        inText = true;
        pending = [];
      } else if (op === 'ET') {
        inText = false;
        flushLine();
        pending = [];
      } else if (inText && (op === 'Tj' || op === 'TJ')) {
        out += pending.join('');
        pending = [];
      } else if (inText && (op === "'" || op === '"')) {
        flushLine();
        out += pending.join('');
        pending = [];
      } else if (inText && (op === 'Td' || op === 'TD' || op === 'T*' || op === 'Tm')) {
        if (out && !out.endsWith('\n') && !out.endsWith(' ')) out += op === 'Tm' ? '\n' : ' ';
        if (op === 'T*' || op === 'TD') flushLine();
        pending = pending.filter((p) => p !== ' ');
      } else if (inText) {
        pending = pending.filter((p) => p !== ' ' || op === 'TJ');
      }
      continue;
    }
    i++;
  }
  return out;
}

/**
 * The words of a PDF, read in memory: each Flate-compressed (or plain) content stream's shown
 * text. Fonts, images and other streams are skipped. Text drawn with two-byte glyph codes (some
 * fonts) can't be read this way: the result is then mostly empty and the page says so.
 */
export async function pdfText(bytes: Uint8Array): Promise<string> {
  const raw = latin1(bytes);
  if (!raw.startsWith('%PDF-')) return '';
  const parts: string[] = [];
  const re = /(?<!end)stream\r?\n/g;
  let m: RegExpExecArray | null;
  let total = 0;
  while ((m = re.exec(raw)) !== null) {
    const objAt = raw.lastIndexOf(' obj', m.index);
    if (objAt < 0 || m.index - objAt > 4000) continue;
    const dict = raw.slice(objAt, m.index);
    const start = m.index + m[0].length;
    let end = raw.indexOf('endstream', start);
    if (end < 0) break;
    re.lastIndex = end + 9;
    const length = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/)?.[1];
    if (length && start + Number(length) <= end) end = start + Number(length);
    else while (end > start && /[\r\n ]/.test(raw[end - 1] ?? '')) end--;
    if (/\/Subtype\s*\/Image|\/Type\s*\/(XRef|ObjStm|Metadata|EmbeddedFile)/.test(dict)) continue;
    if (/\/Length[123]\b|\/Subtype\s*\/(Type1C|CIDFontType0C|OpenType)/.test(dict)) continue;
    const filters = dict.match(/\/Filter\s*(\[[^\]]*\]|\/\w+)/)?.[1] ?? '';
    if (filters && filters.replace(/[[\]\s]/g, '') !== '/FlateDecode') continue;
    const data = bytes.subarray(start, end);
    let text: string;
    if (filters) {
      const out = await inflate(data);
      if (!out) continue;
      text = latin1(out);
    } else text = latin1(data);
    if (!/\bBT\b/.test(text) || /begincmap/.test(text)) continue;
    const t = contentText(text);
    if (t.trim()) {
      parts.push(t);
      total += t.length;
      if (total > 400_000) break;
    }
  }
  return parts
    .join('\n')
    .split('\n')
    .map((l) =>
      l
        .replace(/\p{Cc}/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((l) => l.length > 1)
    .join('\n');
}

/** Whether text is mostly readable words (not glyph codes): letters and spaces, a few words. */
export function readable(text: string): boolean {
  const sample = text.slice(0, 20_000);
  if (sample.replace(/\s/g, '').length < 40) return false;
  const good = (sample.match(/[A-Za-z0-9 .,;:'’()&-]/g) ?? []).length;
  return good / sample.length > 0.8 && (sample.match(/[A-Za-z]{3,}/g) ?? []).length >= 8;
}

// --- Reading a link ----------------------------------------------------------------------------

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
export type LinkRead =
  { ok: true; text: string; pdf: boolean; url: string } | { ok: false; why: string };

async function get(fetcher: Fetch, url: string, cap: number) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetcher(url, {
      headers: { 'user-agent': USER_AGENT, accept: '*/*' },
      redirect: 'follow',
      credentials: 'omit',
      signal: ctrl.signal
    });
    const len = Number(r.headers.get('content-length') ?? 0);
    if (len > cap) return { status: 413, type: '', body: new Uint8Array() };
    const body = r.ok ? new Uint8Array(await r.arrayBuffer()) : new Uint8Array();
    if (body.length > cap) return { status: 413, type: '', body: new Uint8Array() };
    return { status: r.status, type: r.headers.get('content-type') ?? '', body };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Reads one pasted link politely (FR-15, as FR-12): https only, robots rules first (a missing
 * robots.txt allows, a refusal or server error doesn't), our own name, no login, a page up to
 * 600 KB or a PDF up to 10 MB.
 */
export async function readLink(link: string, fetcher: Fetch): Promise<LinkRead> {
  const u = safeUrl(link);
  if (!u) return { ok: false, why: 'Use a public https address (no login, no IP address).' };
  try {
    const robots = await get(fetcher, `${u.origin}/robots.txt`, MAX_PAGE_BYTES);
    const rules =
      robots.status >= 500 || robots.status === 401 || robots.status === 403
        ? 'User-agent: *\nDisallow: /'
        : new TextDecoder().decode(robots.body);
    if (!robotsAllows(rules, `${u.pathname}${u.search}`))
      return { ok: false, why: "That site's robots rules ask us not to read it." };
    const r = await get(fetcher, u.href, MAX_PDF_BYTES);
    if (r.status === 401 || r.status === 403)
      return { ok: false, why: 'It needs a login or refused us: not read.' };
    if (r.status === 413) return { ok: false, why: 'It is too big to read (over 10 MB).' };
    if (r.status >= 400 || r.body.length === 0)
      return { ok: false, why: `It could not be read (${r.status}).` };
    const isPdf = /application\/pdf/i.test(r.type) || latin1(r.body.subarray(0, 5)) === '%PDF-';
    if (isPdf) return { ok: true, pdf: true, url: u.href, text: await pdfText(r.body) };
    if (r.body.length > MAX_PAGE_BYTES)
      return { ok: false, why: 'The page is too big to read (over 600 KB).' };
    return { ok: true, pdf: false, url: u.href, text: pageText(new TextDecoder().decode(r.body)) };
  } catch {
    return { ok: false, why: 'It could not be read (no answer).' };
  }
}
