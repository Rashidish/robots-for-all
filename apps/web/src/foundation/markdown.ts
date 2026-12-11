// Our own small Markdown renderer for foundation lessons (ADR-0028): only the Markdown our
// lessons use. Every character of the lesson is escaped first, so no HTML from a lesson ever
// reaches a page; then headings, paragraphs, lists, quotes, bold, italics, code, and links to
// our own pages are made from the escaped text. A picture is a line of its own,
// `![what it shows](picture:name.webp)`, shown only from the lesson's own pictures (FO-c4a).

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

/** Links only to our own pages (a path, not another site) or to a place on the page. */
const OWN_LINK = /^(\/(?!\/)[A-Za-z0-9/_\-.~%]*(#[A-Za-z0-9_-]*)?|#[A-Za-z0-9_-]+)$/;

/** Inline Markdown on one escaped line: code, links, bold, italics. */
function inline(raw: string): string {
  const codes: string[] = [];
  // Code first, so nothing inside it is touched; kept aside and put back at the end. The
  // marker uses "<", which escaped text never holds.
  let s = escapeHtml(raw).replace(/`([^`]+)`/g, (_, c: string) => {
    codes.push(`<code>${c}</code>`);
    return `<c${codes.length - 1}>`;
  });
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text: string, href: string) =>
    OWN_LINK.test(href) ? `<a href="${href}">${text}</a>` : text
  );
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^\w*])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>');
  s = s.replace(/(^|[^\w])_([^_\s][^_]*?)_(?!\w)/g, '$1<em>$2</em>');
  return s.replace(/<c(\d+)>/g, (_, n: string) => codes[Number(n)] ?? '');
}

/** A picture line: `![what it shows](picture:name.webp)`. */
export const PICTURE_LINE = /^!\[([^\]]*)\]\(picture:([a-z0-9][a-z0-9-]{0,38}\.(?:webp|jpg))\)$/;
/** Where a lesson's pictures may come from: the lesson store's signed links or the phone's copy
 * (as data, which the site's content policy allows, where it allows no blob: links). */
const PICTURE_SRC =
  /^(\/lesson-store\/picture\/[A-Za-z0-9/_\-.?=&]+|data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/=]+)$/;

/**
 * Turns a lesson body into HTML. Headings get ids from their words, for links within a page.
 * `pictures` maps a picture's name to where to load it from; a picture not there shows its words.
 */
export function renderMarkdown(md: string, pictures: Record<string, string> = {}): string {
  const out: string[] = [];
  let para: string[] = [];
  let list: { tag: 'ul' | 'ol'; items: string[] } | null = null;
  let quote: string[] = [];

  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`);
    para = [];
    if (list) {
      out.push(
        `<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`
      );
    }
    list = null;
    if (quote.length) out.push(`<blockquote><p>${inline(quote.join(' '))}</p></blockquote>`);
    quote = [];
  };

  for (const line of md.replace(/\r\n?/g, '\n').split('\n')) {
    const text = line.trim();
    const heading = /^(#{2,3})\s+(.+)$/.exec(text);
    const bullet = /^[-*]\s+(.+)$/.exec(text);
    const numbered = /^\d{1,3}[.)]\s+(.+)$/.exec(text);
    const quoted = /^>\s?(.*)$/.exec(text);
    const picture = PICTURE_LINE.exec(text);
    if (text === '') {
      flush();
    } else if (picture) {
      flush();
      const alt = escapeHtml(picture[1] ?? '');
      const src = pictures[picture[2] ?? ''];
      out.push(
        src && PICTURE_SRC.test(src)
          ? `<figure><img src="${escapeHtml(src)}" alt="${alt}" loading="lazy"></figure>`
          : `<p>${alt}</p>`
      );
    } else if (heading) {
      flush();
      const level = heading[1]?.length === 2 ? 'h2' : 'h3';
      const words = heading[2] ?? '';
      const id = words
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      out.push(`<${level} id="${id}">${inline(words)}</${level}>`);
    } else if (bullet || numbered) {
      const tag = bullet ? 'ul' : 'ol';
      if (para.length || quote.length || (list && list.tag !== tag)) flush();
      list ??= { tag, items: [] };
      list.items.push((bullet ?? numbered)?.[1] ?? '');
    } else if (quoted) {
      if (para.length || list) flush();
      quote.push(quoted[1] ?? '');
    } else if (list && /^\s{2,}/.test(line)) {
      // An indented line carries on the list item above.
      const last = list.items.length - 1;
      list.items[last] = `${list.items[last] ?? ''} ${text}`;
    } else {
      if (list || quote.length) flush();
      para.push(text);
    }
  }
  flush();
  return out.join('\n');
}
