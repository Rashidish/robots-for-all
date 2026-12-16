// Certificates and badge cards as PDFs (M5 FR-26 to FR-30, step 8b), drawn in this Worker only.
// The learner's name is decrypted in memory by the caller and passed in; it is never logged,
// cached or stored, and the PDF is the only place it appears (FR-24). Fonts: Noto Sans (OFL),
// subset into each PDF, so every letter of South Africa's languages prints.
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, type PDFFont, type PDFImage, type PDFPage, rgb } from 'pdf-lib';
import qrcode from 'qrcode-generator';
import { drawableSvg, svgShapes } from './svg';

export interface CertificateData {
  /** The certificate name, or null for a blank line (no name, or consent b withdrawn: FR-25). */
  name: string | null;
  badgeName: string;
  badgeAbout: string;
  badgeSvg: string;
  /** "Sizwe Primary", "Sizwe Primary (not yet verified)" or "Robots For All". */
  label: string;
  date: string;
  code: string;
  /** Words in the certificate's language. */
  words: {
    title: string;
    awardedTo: string;
    forBadge: string;
    awardedByRfa: string;
    check: string;
  };
  site: string;
  /**
   * An outside organisation's branding (event builder EV-25, EV-26): its name, logos and colour
   * lead; Robots For All shows small at the foot when `runsOn` is set.
   */
  brand?: {
    names: string[];
    logos: string[];
    colour: string | null;
    runsOn: string | null;
  };
}

export interface Fonts {
  regular: Uint8Array;
  bold: Uint8Array;
}

// Brand colours (docs/brand.md §2.5: certificates print in ink and petrol).
const INK = rgb(0x1e / 255, 0x2a / 255, 0x2c / 255);
const BASE_ACCENT = rgb(0x08 / 255, 0x7e / 255, 0x8b / 255);
const ACCENT = BASE_ACCENT;
const hex = (h: string) => {
  const n = parseInt(h.replace('#', ''), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

function drawBadge(page: PDFPage, svg: string, x: number, top: number, width: number) {
  const { width: w, shapes } = svgShapes(svg);
  const scale = width / w;
  for (const s of shapes) {
    page.drawSvgPath(s.d, {
      x,
      y: top,
      scale,
      ...(s.fill ? { color: hex(s.fill), opacity: s.opacity } : {}),
      ...(s.stroke ? { borderColor: hex(s.stroke), borderWidth: s.strokeWidth * scale } : {})
    });
  }
}

function drawQr(page: PDFPage, text: string, x: number, y: number, size: number) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  const cell = size / n;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (q.isDark(r, c)) {
        page.drawRectangle({
          x: x + c * cell,
          y: y + (n - 1 - r) * cell,
          width: cell,
          height: cell,
          color: INK
        });
      }
    }
  }
}

/** Lines of text no wider than `width`, broken at spaces. */
export function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(next, size) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function centred(
  page: PDFPage,
  text: string,
  font: PDFFont,
  size: number,
  cx: number,
  y: number,
  color = INK
) {
  page.drawText(text, { x: cx - font.widthOfTextAtSize(text, size) / 2, y, size, font, color });
}

/** Largest size (down to `min`) at which `text` fits in `width`. */
const fit = (text: string, font: PDFFont, size: number, width: number, min = 12) => {
  let s = size;
  while (s > min && font.widthOfTextAtSize(text, s) > width) s -= 1;
  return s;
};

/** A logo ready to draw: an embedded PNG, or an SVG drawn as paths. */
type Logo = { png: PDFImage } | { svg: string };

const LOGO_HEIGHT = 38;
const logoWidth = (l: Logo) => {
  if ('png' in l) return (l.png.width / l.png.height) * LOGO_HEIGHT;
  const { width, height } = svgShapes(l.svg);
  return height > 0 ? (width / height) * LOGO_HEIGHT : LOGO_HEIGHT;
};

/** Logos side by side, centred, their tops at `top`, each at most 200 points wide. */
function drawLogos(page: PDFPage, logos: Logo[], cx: number, top: number) {
  const widths = logos.map((l) => Math.min(200, logoWidth(l)));
  let x = cx - (widths.reduce((a, b) => a + b, 0) + 24 * (logos.length - 1)) / 2;
  logos.forEach((l, i) => {
    const w = widths[i] ?? LOGO_HEIGHT;
    if ('png' in l) {
      const h = Math.min(LOGO_HEIGHT, (l.png.height / l.png.width) * w);
      page.drawImage(l.png, { x, y: top - h, width: w, height: h });
    } else drawBadge(page, l.svg, x, top, w);
    x += w + 24;
  });
}

/** The logos of a data URL list that can be drawn (PNG, or SVG made only of drawable shapes). */
async function embedLogos(
  doc: PDFDocument,
  urls: string[],
  cache: Map<string, Logo | null>
): Promise<Logo[]> {
  const out: Logo[] = [];
  for (const url of urls) {
    if (!cache.has(url)) {
      let logo: Logo | null = null;
      try {
        const [head, data] = url.split(',', 2);
        const bytes = Uint8Array.from(atob(data ?? ''), (ch) => ch.charCodeAt(0));
        if (head === 'data:image/png;base64') logo = { png: await doc.embedPng(bytes) };
        else if (head === 'data:image/svg+xml;base64') {
          const svg = new TextDecoder().decode(bytes);
          if (drawableSvg(svg)) logo = { svg };
        }
      } catch {
        logo = null;
      }
      cache.set(url, logo);
    }
    const found = cache.get(url);
    if (found) out.push(found);
  }
  return out;
}

function certificatePage(
  doc: PDFDocument,
  fonts: { regular: PDFFont; bold: PDFFont },
  c: CertificateData,
  logos: Logo[] = []
) {
  const page = doc.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();
  const cx = width / 2;
  const ACCENT = c.brand?.colour ? hex(c.brand.colour) : BASE_ACCENT;
  page.drawRectangle({
    x: 24,
    y: 24,
    width: width - 48,
    height: height - 48,
    borderColor: ACCENT,
    borderWidth: 4
  });
  page.drawRectangle({
    x: 34,
    y: 34,
    width: width - 68,
    height: height - 68,
    borderColor: ACCENT,
    borderWidth: 1
  });
  if (c.brand) {
    // The outside organisation leads: its logos (or names) at the top; Robots For All small at
    // the foot as the service provider.
    if (logos.length > 0) drawLogos(page, logos, cx, height - 44);
    else {
      const names = c.brand.names.join(' · ');
      centred(
        page,
        names,
        fonts.bold,
        fit(names, fonts.bold, 14, width - 140, 9),
        cx,
        height - 80,
        ACCENT
      );
    }
    if (c.brand.runsOn) centred(page, c.brand.runsOn, fonts.regular, 8, cx, 40, INK);
  } else centred(page, 'Robots For All', fonts.bold, 14, cx, height - 80, ACCENT);
  centred(page, c.words.title, fonts.bold, 34, cx, height - 125);
  drawBadge(page, c.badgeSvg, cx - 75, height - 160, 150);
  let y = height - 370;
  centred(page, c.words.awardedTo, fonts.regular, 14, cx, y);
  y -= 46;
  if (c.name) {
    centred(page, c.name, fonts.bold, fit(c.name, fonts.bold, 30, width - 140), cx, y);
  } else {
    page.drawLine({
      start: { x: cx - 160, y: y - 4 },
      end: { x: cx + 160, y: y - 4 },
      thickness: 1,
      color: INK
    });
  }
  y -= 40;
  centred(page, c.words.forBadge, fonts.regular, 14, cx, y);
  y -= 34;
  centred(
    page,
    c.badgeName,
    fonts.bold,
    fit(c.badgeName, fonts.bold, 24, width - 140),
    cx,
    y,
    ACCENT
  );
  y -= 26;
  for (const line of wrap(c.badgeAbout, fonts.regular, 12, width - 180)) {
    centred(page, line, fonts.regular, 12, cx, y);
    y -= 17;
  }
  y -= 18;
  const by = c.label === 'Robots For All' ? c.words.awardedByRfa : c.label;
  centred(page, by, fonts.bold, fit(by, fonts.bold, 15, width - 140), cx, y);
  y -= 22;
  centred(page, c.date, fonts.regular, 13, cx, y);
  const url = `${c.site}/verify/#${c.code}`;
  drawQr(page, url, 60, 60, 78);
  page.drawText(c.code, { x: 152, y: 112, size: 14, font: fonts.bold, color: INK });
  for (const [i, line] of wrap(
    `${c.words.check} ${c.site.replace(/^https?:\/\//, '')}/verify/`,
    fonts.regular,
    10,
    width - 220
  ).entries()) {
    page.drawText(line, { x: 152, y: 92 - i * 13, size: 10, font: fonts.regular, color: INK });
  }
}

function cardsPage(
  doc: PDFDocument,
  fonts: { regular: PDFFont; bold: PDFFont },
  cards: CertificateData[]
) {
  const page = doc.addPage([595.28, 841.89]); // A4: four A6 cards
  const w = 595.28 / 2;
  const h = 841.89 / 2;
  cards.forEach((c, i) => {
    const x0 = (i % 2) * w;
    const y0 = (1 - Math.floor(i / 2)) * h;
    const cx = x0 + w / 2;
    page.drawRectangle({
      x: x0 + 12,
      y: y0 + 12,
      width: w - 24,
      height: h - 24,
      borderColor: ACCENT,
      borderWidth: 2,
      borderDashArray: [4, 3]
    });
    drawBadge(page, c.badgeSvg, cx - 55, y0 + h - 30, 110);
    let y = y0 + h - 190;
    centred(page, c.badgeName, fonts.bold, fit(c.badgeName, fonts.bold, 18, w - 50), cx, y, ACCENT);
    y -= 30;
    if (c.name) centred(page, c.name, fonts.bold, fit(c.name, fonts.bold, 18, w - 50), cx, y);
    else
      page.drawLine({
        start: { x: cx - 90, y: y - 3 },
        end: { x: cx + 90, y: y - 3 },
        thickness: 1,
        color: INK
      });
    y -= 24;
    const by = c.label === 'Robots For All' ? c.words.awardedByRfa : c.label;
    centred(page, by, fonts.regular, fit(by, fonts.regular, 11, w - 50, 8), cx, y);
    y -= 16;
    centred(page, c.date, fonts.regular, 11, cx, y);
    drawQr(page, `${c.site}/verify/#${c.code}`, x0 + 30, y0 + 30, 54);
    page.drawText(c.code, { x: x0 + 94, y: y0 + 52, size: 11, font: fonts.bold, color: INK });
  });
}

/** One PDF: a certificate per item (A4), or badge cards four to a page. */
export async function drawPdf(
  kind: 'certificate' | 'card',
  items: CertificateData[],
  f: Fonts
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const fonts = {
    regular: await doc.embedFont(f.regular, { subset: true }),
    bold: await doc.embedFont(f.bold, { subset: true })
  };
  doc.setTitle(
    kind === 'certificate' ? 'Robots For All certificate' : 'Robots For All badge cards'
  );
  doc.setProducer('Robots For All');
  doc.setCreator('Robots For All');
  const cache = new Map<string, Logo | null>();
  if (kind === 'certificate')
    for (const c of items)
      certificatePage(doc, fonts, c, c.brand ? await embedLogos(doc, c.brand.logos, cache) : []);
  else for (let i = 0; i < items.length; i += 4) cardsPage(doc, fonts, items.slice(i, i + 4));
  return doc.save();
}

/** One badge on the poster: its picture, name and date, in the poster's language. */
export interface PosterBadge {
  svg: string;
  name: string;
  date: string;
}

/** The child's badge wall as an A4 poster (badge wall BW-4, BW-b2). */
export interface PosterData {
  /** The certificate name, or null for a blank line to write on (no name, or no consent b). */
  name: string | null;
  /** "Badges earned by Thandi Mokoena", or "Badges earned by" when there is no name. */
  title: string;
  /** Newest first, at most 20. */
  badges: PosterBadge[];
  /** "and 4 more", when the wall has more than fit. */
  more: string | null;
  /** The school, club or foundation the child learns with, or "Robots For All". */
  label: string;
  footer: string;
}

const POSTER_COLUMNS = 4;

export async function drawPoster(p: PosterData, f: Fonts): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const fonts = {
    regular: await doc.embedFont(f.regular, { subset: true }),
    bold: await doc.embedFont(f.bold, { subset: true })
  };
  doc.setTitle('Robots For All badge wall');
  doc.setProducer('Robots For All');
  doc.setCreator('Robots For All');
  const page = doc.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();
  const cx = width / 2;
  page.drawRectangle({
    x: 24,
    y: 24,
    width: width - 48,
    height: height - 48,
    borderColor: ACCENT,
    borderWidth: 4
  });
  centred(page, 'Robots For All', fonts.bold, 14, cx, height - 70, ACCENT);
  let y = height - 112;
  centred(page, p.title, fonts.bold, fit(p.title, fonts.bold, 26, width - 120, 14), cx, y);
  if (!p.name) {
    y -= 30;
    page.drawLine({
      start: { x: cx - 160, y },
      end: { x: cx + 160, y },
      thickness: 1,
      color: INK
    });
  }
  const cell = (width - 100) / POSTER_COLUMNS;
  const top = y - 40;
  p.badges.forEach((b, i) => {
    const x0 = 50 + (i % POSTER_COLUMNS) * cell;
    const t = top - Math.floor(i / POSTER_COLUMNS) * 120;
    drawBadge(page, b.svg, x0 + (cell - 60) / 2, t, 60);
    let ty = t - 86;
    for (const line of wrap(b.name, fonts.bold, 9, cell - 10).slice(0, 2)) {
      centred(page, line, fonts.bold, 9, x0 + cell / 2, ty, ACCENT);
      ty -= 11;
    }
    centred(page, b.date, fonts.regular, 8, x0 + cell / 2, ty);
  });
  if (p.more) centred(page, p.more, fonts.regular, 11, cx, 70);
  const foot = p.label === 'Robots For All' ? p.footer : `${p.label} · ${p.footer}`;
  centred(page, foot, fonts.regular, fit(foot, fonts.regular, 10, width - 100, 7), cx, 42);
  return doc.save();
}
