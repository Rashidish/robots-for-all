// Partners and funders register FR-b1 (docs/specs/funders-register.md FR-11, FR-12, FR-14;
// migration 0370): the collectors. Feeds (RSS and Atom) and watched pages are read politely
// (robots rules, our own name, https only, no login, small pages), each item or page change is
// matched against the fit-tag and kind keywords, dates and rand amounts are picked out by
// patterns, and the result goes to the database as a "to check" card or onto the low match list.
// Simple rules only: no AI calls (FR-27).

export const AGENT = 'RobotsForAllBot';
export const USER_AGENT = `${AGENT}/1.0 (+https://robotsforall.org.za/about/; funders register)`;
const MAX_BYTES = 600_000;
const TIMEOUT_MS = 10_000;
/** Items in a new feed older than this only count as seen (no flood of old cards). */
const NEW_FEED_DAYS = 30;

// --- Matching (FR-14) ------------------------------------------------------------------------

export interface Rules {
  fit_tags: { id: string; keywords: string[] }[];
  kinds: Record<string, string[]>;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hits = (text: string, keyword: string) => {
  const k = keyword.trim().toLowerCase();
  if (!k) return 0;
  return (text.match(new RegExp(`(?<![a-z0-9])${escape(k)}(?![a-z0-9])`, 'g')) ?? []).length;
};

/** The fit tags with a keyword in the text, and the kind with the most keyword hits (if any). */
export function matchRules(text: string, rules: Rules): { tags: string[]; kind: string | null } {
  const t = text.toLowerCase();
  const tags = rules.fit_tags
    .filter((g) => g.keywords.some((k) => hits(t, k) > 0))
    .map((g) => g.id);
  let kind: string | null = null;
  let best = 0;
  for (const [k, words] of Object.entries(rules.kinds)) {
    const n = words.reduce((sum, w) => sum + hits(t, w), 0);
    if (n > best) {
      best = n;
      kind = k;
    }
  }
  return { tags, kind };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const TRIGGER =
  '(?:closing date|closes|closing|deadline|due date|due|apply by|applications close|submissions? (?:close|due|deadline)|no later than|submit by)';
const iso = (y: number, m: number, d: number): string | null => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
};

/** A date at the start of the text, in the usual ways ("31 March 2027", "March 31", "2027-03-31", "31/03/2027"). */
function leadingDate(s: string, today: string): string | null {
  const year = Number(today.slice(0, 4));
  const noYear = (m: number, d: number) => {
    const a = iso(year, m, d);
    if (a && a >= today) return a;
    return iso(year + 1, m, d);
  };
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/);
  if (m) return iso(Number(m[3]), Number(m[2]), Number(m[1]));
  m = s.match(
    new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\.?,?(?:\\s+(\\d{4}))?`, 'i')
  );
  if (m) {
    const mon = MONTHS.indexOf((m[2] ?? '').slice(0, 3).toLowerCase()) + 1;
    return m[3] ? iso(Number(m[3]), mon, Number(m[1])) : noYear(mon, Number(m[1]));
  }
  m = s.match(new RegExp(`^${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?(?:\\s+(\\d{4}))?`, 'i'));
  if (m) {
    const mon = MONTHS.indexOf((m[1] ?? '').slice(0, 3).toLowerCase()) + 1;
    return m[3] ? iso(Number(m[3]), mon, Number(m[2])) : noYear(mon, Number(m[2]));
  }
  return null;
}

/**
 * The deadline: the earliest date from today on that follows a word like "closing date",
 * "deadline" or "apply by" (within a few words). Past dates are ignored.
 */
export function findDeadline(text: string, today: string): string | null {
  const re = new RegExp(`${TRIGGER}\\b[^0-9a-z]{0,6}(?:(?:is|on|of|by|date|:|-)\\s*){0,3}`, 'gi');
  let best: string | null = null;
  for (const m of text.matchAll(re)) {
    const d = leadingDate(text.slice((m.index ?? 0) + m[0].length).trimStart(), today);
    if (d && d >= today && (!best || d < best)) best = d;
  }
  return best;
}

const SCALE: Record<string, number> = {
  k: 1e3,
  m: 1e6,
  mil: 1e6,
  million: 1e6,
  bn: 1e9,
  billion: 1e9
};

/** The biggest rand amount in the text ("R 500 000", "R1.5 million", "R2m", "R250k", "ZAR 80,000"). */
export function findAmount(text: string): number | null {
  const re =
    /(?:\bZAR\s?|(?<![A-Za-z])R\s?)(\d{1,3}(?:[ ,\u00a0]\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?)(?:\s?(million|mil|bn|billion|m|k)\b)?/g;
  let best: number | null = null;
  for (const m of text.matchAll(re)) {
    const raw = m[1] ?? '';
    const grouped = /^\d{1,3}(?:[ ,\u00a0]\d{3})+(?:\.\d+)?$/.test(raw);
    const n = grouped ? Number(raw.replace(/[ ,\u00a0]/g, '')) : Number(raw.replace(',', '.'));
    const v = Math.round(n * (SCALE[(m[2] ?? '').toLowerCase()] ?? 1));
    if (Number.isFinite(v) && v > 0 && v <= 1e9 && (best === null || v > best)) best = v;
  }
  return best;
}

/** The name of an organisation already in the register that the text mentions (longest first). */
export function knownName(
  text: string,
  names: readonly { name: string; website: string | null }[]
): { name: string; website: string | null } | null {
  const t = text.toLowerCase();
  const found = names
    .filter((n) => n.name.trim().length >= 4 && hits(t, n.name) > 0)
    .sort((a, b) => b.name.length - a.name.length);
  return found[0] ?? null;
}

/** A name like "Hope Education Trust" or "Department of Science and Innovation" in the text. */
export function patternName(text: string): string | null {
  const m = text.match(
    /\b((?:[A-Z][\w&'’-]*\s+){1,5}(?:Foundation|Trust|Fund|Agency|Commission|Council|SETA)|Department of (?:[A-Z][a-z]+)(?:\s+(?:and\s+)?[A-Z][a-z]+){0,4}|[A-Z]{2,}[A-Za-z]*\s+SETA)\b/
  );
  return m?.[1]?.trim() ?? null;
}

// --- Reading feeds and pages -----------------------------------------------------------------

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  ndash: '–',
  mdash: '—',
  hellip: '…'
};
export function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENTITIES[e.toLowerCase()] ?? all;
  });
}
const cdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
const strip = (s: string) =>
  s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/?[a-z][^>]*>/gi, ' ');
/** Plain text from feed XML; escaped HTML in a description is decoded, then its tags removed. */
const plain = (s: string) =>
  decode(strip(decode(strip(cdata(s)))))
    .replace(/\s+/g, ' ')
    .trim();

export interface FeedItem {
  /** guid, id or link, to know the item again */
  id: string;
  title: string;
  link: string;
  text: string;
  published: string | null;
}

const tag = (block: string, name: string): string | null => {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? (m[1] ?? '') : null;
};

/** RSS 2.0 items or Atom entries (at most 50), as plain text. */
export function parseFeed(xml: string): FeedItem[] {
  const blocks = [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].slice(0, 50);
  return blocks.map((b) => {
    const block = b[2] ?? '';
    const atomLink =
      block.match(/<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i)?.[1] ??
      block.match(/<link\b[^>]*href=["']([^"']+)["']/i)?.[1];
    const link = decode(cdata(atomLink ?? tag(block, 'link') ?? '')).trim();
    const title = plain(tag(block, 'title') ?? '');
    const body = plain(
      tag(block, 'description') ??
        tag(block, 'summary') ??
        tag(block, 'content') ??
        tag(block, 'content:encoded') ??
        ''
    );
    const when = plain(
      tag(block, 'pubDate') ?? tag(block, 'published') ?? tag(block, 'updated') ?? ''
    );
    const t = when ? Date.parse(when) : NaN;
    return {
      id: plain(tag(block, 'guid') ?? tag(block, 'id') ?? '') || link || title,
      title,
      link,
      text: body,
      published: Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10)
    };
  });
}

/** A page's readable text, one line per block (headings, paragraphs, list items, rows). */
export function pageText(html: string): string {
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html;
  return body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, ' ')
    .replace(
      /<\/?(p|div|li|h[1-6]|tr|td|th|br|section|article|header|footer|table|ul|ol|dd|dt)\b[^>]*>/gi,
      '\n'
    )
    .replace(/<[^>]+>/g, ' ')
    .split('\n')
    .map((l) => decode(l).replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 1)
    .join('\n');
}

/** The lines of the new text that weren't in the old one (FR-12 "what changed"). */
export function changedLines(before: string, after: string): string[] {
  const old = new Set(before.split('\n'));
  return [...new Set(after.split('\n').filter((l) => l && !old.has(l)))];
}

/**
 * Whether robots.txt lets us read the path: the group for our name, else the "*" group; the
 * longest matching Allow or Disallow wins (ties go to Allow); "*" and "$" in paths are understood.
 */
export function robotsAllows(robots: string, path: string, agent = AGENT): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let current: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = (m[1] ?? '').toLowerCase();
    const value = (m[2] ?? '').trim();
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (current && (key === 'allow' || key === 'disallow'))
        current.rules.push({ allow: key === 'allow', path: value });
    }
  }
  const mine = groups.filter((g) =>
    g.agents.some((a) => a !== '*' && agent.toLowerCase().includes(a))
  );
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap(
    (g) => g.rules
  );
  let best: { allow: boolean; path: string } | null = null;
  for (const r of rules) {
    if (!r.path) continue;
    const re = new RegExp(
      `^${r.path
        .split('*')
        .map((p) => escape(p).replace(/\\\$$/, '$'))
        .join('.*')}`
    );
    if (!re.test(path)) continue;
    if (
      !best ||
      r.path.length > best.path.length ||
      (r.path.length === best.path.length && r.allow)
    )
      best = r;
  }
  return best ? best.allow : true;
}

/** Only https on the normal port, a host name (no IP addresses, no localhost), no user or password. */
export function safeUrl(v: string): URL | null {
  let u: URL;
  try {
    u = new URL(v.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  const h = u.hostname.toLowerCase();
  if (!h.includes('.') || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local'))
    return null;
  if (/^[\d.]+$/.test(h) || h.startsWith('[')) return null;
  return u;
}

export async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// --- A run -----------------------------------------------------------------------------------

export interface Source {
  id: string;
  kind: 'feed' | 'page';
  url: string;
  label: string;
  funder_name: string | null;
  last_checked_at: string | null;
  last_text: string | null;
}
export interface Plan extends Rules {
  sources: Source[];
  names: { name: string; website: string | null }[];
}
export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;
export interface RunResult {
  checked: number;
  cards: number;
  low: number;
  problems: { label: string; status: string }[];
}

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** Reads a URL politely: our name, no cookies or login, a timeout and a size cap. */
export async function politeGet(
  fetcher: Fetch,
  url: string
): Promise<{ status: number; body: string }> {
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
    if (len > MAX_BYTES) return { status: 413, body: '' };
    const body = r.ok ? (await r.text()).slice(0, MAX_BYTES) : '';
    return { status: r.status, body };
  } finally {
    clearTimeout(timer);
  }
}

const addDays = (isoDay: string, n: number) => {
  const d = new Date(`${isoDay}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** What an item becomes: a card (with its labels, deadline and amount) or a low match. */
export function shapeItem(
  item: { title: string; text: string; url: string },
  source: Pick<Source, 'kind' | 'url' | 'label' | 'funder_name'>,
  plan: Pick<Plan, 'fit_tags' | 'kinds' | 'names'>,
  today: string
): { card: Record<string, unknown> } | { low: Record<string, unknown> } {
  const text = `${item.title}\n${item.text}`;
  const { tags, kind } = matchRules(text, plan);
  const excerpt = short(item.text || item.title, 2000);
  if (tags.length === 0)
    return { low: { title: short(item.title || source.label, 300), url: item.url, excerpt } };
  const known = source.funder_name ? null : knownName(text, plan.names);
  const name = source.funder_name ?? known?.name ?? patternName(text) ?? short(item.title, 160);
  const website = source.funder_name
    ? source.kind === 'page'
      ? `https://${new URL(source.url).hostname}`
      : null
    : (known?.website ?? null);
  return {
    card: {
      name,
      website,
      fact: short(item.title || `${source.label} changed`, 300),
      url: item.url,
      excerpt,
      fit_tags: tags,
      kind,
      title: short(item.title, 200),
      deadline: findDeadline(text, today),
      amount: findAmount(text)
    }
  };
}

/**
 * One run of the collectors over the sources in the plan (FR-11, FR-12): each feed's new items
 * and each watched page's changed lines become cards or low matches; a new page is only stored
 * (nothing changed yet); a robots refusal or failure is recorded and shown, never worked around.
 */
export async function runCollectors(
  plan: Plan,
  rpc: Rpc,
  fetcher: Fetch,
  today: string
): Promise<RunResult> {
  const result: RunResult = { checked: 0, cards: 0, low: 0, problems: [] };
  const robots = new Map<string, string>();
  const allowed = async (u: URL) => {
    if (!robots.has(u.origin)) {
      try {
        const r = await politeGet(fetcher, `${u.origin}/robots.txt`);
        // A missing robots.txt allows everything; a server error or refusal allows nothing.
        robots.set(
          u.origin,
          r.status >= 500 || r.status === 401 || r.status === 403
            ? 'User-agent: *\nDisallow: /'
            : r.body
        );
      } catch {
        robots.set(u.origin, 'User-agent: *\nDisallow: /');
      }
    }
    return robotsAllows(robots.get(u.origin) ?? '', `${u.pathname}${u.search}`);
  };
  const done = async (s: Source, status: string, text: string | null = null) => {
    await rpc('fr_collector_checked', { p_id: s.id, p_status: status, p_text: text });
    result.checked++;
    if (status !== 'ok' && !status.startsWith('ok:'))
      result.problems.push({ label: s.label, status });
  };
  const send = async (s: Source, shaped: ReturnType<typeof shapeItem>, key?: string) => {
    const extra = { collector_id: s.id, ...(key ? { item_key: key } : {}) };
    if ('card' in shaped) {
      await rpc('fr_collect_card', { p: { ...shaped.card, ...extra } });
      result.cards++;
    } else {
      await rpc('fr_collect_low', { p: { ...shaped.low, ...extra } });
      result.low++;
    }
  };

  for (const s of plan.sources) {
    const u = safeUrl(s.url);
    if (!u) {
      await done(s, 'not a public https address');
      continue;
    }
    try {
      if (!(await allowed(u))) {
        await done(s, 'robots rules ask us not to read it');
        continue;
      }
      const page = await politeGet(fetcher, u.href);
      if (page.status === 401 || page.status === 403) {
        await done(s, 'needs a login or refused: not read');
        continue;
      }
      if (page.status === 413) {
        await done(s, 'too big to read');
        continue;
      }
      if (page.status >= 400 || !page.body) {
        await done(s, `could not read it (${page.status})`);
        continue;
      }
      if (s.kind === 'feed') {
        const items = parseFeed(page.body);
        if (items.length === 0) {
          await done(s, 'no feed items found');
          continue;
        }
        const keyed = await Promise.all(items.map(async (i) => ({ i, key: await sha256(i.id) })));
        const unseen = new Set(
          ((await rpc('fr_unseen', { p_collector: s.id, p_keys: keyed.map((k) => k.key) })) as
            string[] | null) ?? []
        );
        const cutoff = addDays(today, -NEW_FEED_DAYS);
        const old: string[] = [];
        for (const { i, key } of keyed) {
          if (!unseen.has(key)) continue;
          if (s.last_checked_at === null && (!i.published || i.published < cutoff)) {
            old.push(key);
            continue;
          }
          const link = safeUrl(i.link)?.href ?? (i.link.startsWith('http') ? i.link : u.href);
          await send(
            s,
            shapeItem({ title: i.title, text: i.text, url: link }, s, plan, today),
            key
          );
        }
        if (old.length) await rpc('fr_mark_seen', { p_collector: s.id, p_keys: old });
        await done(s, 'ok');
      } else {
        const text = pageText(page.body);
        if (s.last_text === null) {
          await done(s, 'ok: first read stored', text);
          continue;
        }
        const added = changedLines(s.last_text, text);
        if (added.length > 0)
          await send(
            s,
            shapeItem(
              { title: `${s.label} changed`, text: short(added.join('\n'), 2000), url: u.href },
              s,
              plan,
              today
            )
          );
        await done(s, added.length > 0 ? 'ok: changed' : 'ok: no change', text);
      }
    } catch {
      await done(s, 'could not read it (no answer)');
    }
  }
  return result;
}

// --- The funding inbox (FR-13; FR-b2b, migrations 0372 and 0373) -----------------------------

export interface InboxMail {
  id: string;
  sender_domain: string;
  subject: string;
  body_type: 'html' | 'text';
  body: string;
  collector: Pick<Source, 'id' | 'url' | 'label' | 'funder_name'>;
}

const SKIP_LINK = /unsubscribe|optout|opt-out|preferences|view.*(?:browser|online)|mailto:/i;

/** The first https link in a piece of mail that isn't an unsubscribe or "view online" link. */
function firstLink(html: string): string | null {
  for (const m of html.matchAll(/https:\/\/[^\s"'<>)]+/gi)) {
    const u = safeUrl(decode(m[0]));
    if (u && !SKIP_LINK.test(u.href)) return u.href;
  }
  return null;
}

/**
 * A newsletter's items (FR-13): in HTML, each heading with what follows it up to the next heading;
 * plain text, or HTML without headings, is one item named by the subject. At most 30.
 */
export function mailItems(
  mail: Pick<InboxMail, 'subject' | 'body_type' | 'body'>
): { title: string; text: string; link: string | null }[] {
  if (mail.body_type === 'html') {
    const body = mail.body
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, ' ');
    const heads = [...body.matchAll(/<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1>/gi)];
    if (heads.length > 0) {
      const items = heads.map((h, i) => {
        const start = (h.index ?? 0) + h[0].length;
        const end = heads[i + 1]?.index ?? body.length;
        const rest = body.slice(start, end);
        return {
          title: short(pageText(h[2] ?? '').replace(/\n/g, ' '), 300),
          text: short(pageText(rest), 2000),
          link: firstLink(h[0] + rest)
        };
      });
      return items.filter((i) => i.title || i.text).slice(0, 30);
    }
    return [{ title: mail.subject, text: short(pageText(body), 2000), link: firstLink(body) }];
  }
  const text = mail.body.replace(/\r\n/g, '\n').trim();
  return [{ title: mail.subject, text: short(text, 2000), link: firstLink(text) }];
}

/**
 * Reads the waiting funding mail (FR-13): each mail's items become cards or low matches by the
 * FR-14 rules, as a feed's would, seen once each; then the mail is marked taken (its body
 * cleared). A mail that fails stays waiting for the next run.
 */
export async function runInbox(
  mails: InboxMail[],
  plan: Pick<Plan, 'fit_tags' | 'kinds' | 'names'>,
  rpc: Rpc,
  today: string
): Promise<RunResult> {
  const result: RunResult = { checked: 0, cards: 0, low: 0, problems: [] };
  for (const mail of mails) {
    const c = mail.collector;
    const source = {
      kind: c.funder_name ? ('page' as const) : ('feed' as const),
      url: c.url,
      label: c.label,
      funder_name: c.funder_name
    };
    try {
      const items = mailItems(mail);
      let cards = 0;
      // Seen once each, so a run that stopped part-way doesn't add an item twice.
      const keys = await Promise.all(items.map((_, i) => sha256(`${mail.id}:${i}`)));
      const unseen = new Set(
        ((await rpc('fr_unseen', { p_collector: c.id, p_keys: keys })) as string[] | null) ?? []
      );
      for (const [i, item] of items.entries()) {
        const key = keys[i] ?? '';
        if (!unseen.has(key)) continue;
        const shaped = shapeItem(
          { title: item.title, text: item.text, url: item.link ?? c.url },
          source,
          plan,
          today
        );
        const extra = { collector_id: c.id, item_key: key };
        if ('card' in shaped) {
          await rpc('fr_collect_card', { p: { ...shaped.card, ...extra } });
          result.cards++;
          cards++;
        } else {
          await rpc('fr_collect_low', { p: { ...shaped.low, ...extra } });
          result.low++;
        }
      }
      await rpc('fr_inbox_taken', {
        p_id: mail.id,
        p_status: `ok: ${items.length} ${items.length === 1 ? 'item' : 'items'}, ${cards} to check`
      });
      result.checked++;
    } catch {
      result.problems.push({ label: `${c.label} (${mail.subject})`, status: 'could not be read' });
    }
  }
  return result;
}

// --- Re-checks (FR-20; migration 0378) --------------------------------------------------------

export interface Recheck {
  id: string;
  url: string;
  name: string;
}

/**
 * Re-reads kept organisations' sources due a check (90 days), politely as the collectors do: a
 * page that can't be read is flagged dead (a robots refusal too, as we may no longer read it), and
 * the database flags one whose text changed since the last check. Returns how many were flagged.
 */
export async function runRechecks(
  due: readonly Recheck[],
  rpc: Rpc,
  fetcher: Fetch
): Promise<{ checked: number; flagged: number }> {
  const out = { checked: 0, flagged: 0 };
  const robots = new Map<string, string>();
  for (const s of due) {
    const u = safeUrl(s.url);
    let status = 'ok';
    let hash: string | null = null;
    try {
      if (!u) status = 'not a public https address';
      else {
        if (!robots.has(u.origin)) {
          const r = await politeGet(fetcher, `${u.origin}/robots.txt`).catch(() => null);
          robots.set(
            u.origin,
            !r || r.status >= 500 || r.status === 401 || r.status === 403
              ? 'User-agent: *\nDisallow: /'
              : r.body
          );
        }
        if (!robotsAllows(robots.get(u.origin) ?? '', `${u.pathname}${u.search}`))
          status = 'robots rules ask us not to read it';
        else {
          const page = await politeGet(fetcher, u.href);
          if (page.status >= 400 || !page.body) status = `could not read it (${page.status})`;
          else hash = await sha256(pageText(page.body));
        }
      }
    } catch {
      status = 'could not reach it';
    }
    const flag = await rpc('fr_source_checked', { p_id: s.id, p_status: status, p_hash: hash });
    out.checked++;
    if (flag) out.flagged++;
  }
  return out;
}
