// Read to me on the page (cyber spec CY-6, CY-8, CY-9): the device's voice reads the text that is
// already on the page, lighting up each word as it is read. Nothing is fetched and nothing leaves
// the phone, so it works offline once the page is cached. Recorded narration (CY-7) comes with
// CY-b2 and uses the same pages and words.
import {
  deviceVoiceAllowed,
  pickVoice,
  pieces,
  RATES,
  turn,
  wordAtChar,
  type Range
} from './readalong';

interface Block {
  el: HTMLElement;
  text: string;
  spans: HTMLElement[];
  starts: number[];
}

interface Page {
  blocks: HTMLElement[];
}

const BLOCKS = 'h2, h3, h4, p, li';

/** One page per `##` section; anything before the first heading is a page of its own. */
export function findPages(body: HTMLElement): Page[] {
  const pages: Page[] = [];
  let current: Page | null = null;
  for (const child of Array.from(body.children) as HTMLElement[]) {
    if (child.tagName === 'H2' || !current) {
      current = { blocks: [] };
      pages.push(current);
    }
    const inner = child.matches(BLOCKS)
      ? [child]
      : (Array.from(child.querySelectorAll<HTMLElement>(BLOCKS)) as HTMLElement[]);
    for (const el of inner) {
      // A list item holding paragraphs is read through its paragraphs.
      if (el.tagName === 'LI' && el.querySelector('p, li')) continue;
      if ((el.textContent ?? '').trim()) current.blocks.push(el);
    }
  }
  return pages.filter((p) => p.blocks.length > 0);
}

/** Wraps each word of a block in a span (once), keeping the block's text and word starts. */
export function wrapWords(el: HTMLElement): Block {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  let text = '';
  const spans: HTMLElement[] = [];
  const starts: number[] = [];
  const already = el.dataset['raWrapped'] === '1';
  for (const node of nodes) {
    const data = node.data;
    if (already) {
      const span = node.parentElement;
      if (span?.classList.contains('ra-w')) {
        spans.push(span);
        starts.push(text.length);
      }
      text += data;
      continue;
    }
    const fragment = document.createDocumentFragment();
    let at = 0;
    for (const match of data.matchAll(/\S+/g)) {
      if (match.index > at) fragment.append(data.slice(at, match.index));
      const span = document.createElement('span');
      span.className = 'ra-w';
      span.textContent = match[0];
      fragment.append(span);
      spans.push(span);
      starts.push(text.length + match.index);
      at = match.index + match[0].length;
    }
    if (at < data.length) fragment.append(data.slice(at));
    text += data;
    node.replaceWith(fragment);
  }
  el.dataset['raWrapped'] = '1';
  return { el, text, spans, starts };
}

export interface Words {
  page: string;
}

export function startReader(root: HTMLElement, body: HTMLElement, words: Words): void {
  const lang = body.lang || document.documentElement.lang || 'en';
  const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
  const note = root.querySelector<HTMLElement>('.ra-note-voice');
  const noteLang = root.querySelector<HTMLElement>('.ra-note-lang');
  const controls = root.querySelector<HTMLElement>('.ra-controls');
  if (!deviceVoiceAllowed(lang)) {
    if (noteLang) noteLang.hidden = false;
    return;
  }
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
    if (note) note.hidden = false;
    return;
  }
  const pages = findPages(body);
  if (pages.length === 0 || !controls) return;
  controls.hidden = false;

  const button = (name: string) => root.querySelector<HTMLButtonElement>(`[data-ra="${name}"]`);
  const play = button('play');
  const pageLabel = root.querySelector<HTMLElement>('.ra-page');
  const slower = button('slower');
  const big = button('big');

  let page = 0;
  let block = 0;
  let piece = 0;
  let playing = false;
  let rate: number = RATES.normal;
  let run = 0; // bumped on every stop, so a cancelled utterance's events are ignored
  let lit: HTMLElement | null = null;
  let litBlock: HTMLElement | null = null;
  const cache = new Map<HTMLElement, Block>();
  const blockOf = (el: HTMLElement) => {
    let b = cache.get(el);
    if (!b) {
      b = wrapWords(el);
      cache.set(el, b);
    }
    return b;
  };

  const light = (span: HTMLElement | null) => {
    lit?.classList.remove('ra-now');
    lit = span;
    lit?.classList.add('ra-now');
  };
  const lightBlock = (el: HTMLElement | null) => {
    litBlock?.classList.remove('ra-reading');
    litBlock = el;
    if (el) {
      el.classList.add('ra-reading');
      el.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    }
  };
  const showPage = () => {
    if (pageLabel) {
      pageLabel.textContent = words.page
        .replace('{n}', String(page + 1))
        .replace('{total}', String(pages.length));
    }
    root.dataset['page'] = String(page);
  };
  const showPlaying = () => {
    play?.setAttribute('aria-pressed', String(playing));
    root.dataset['playing'] = String(playing);
  };

  const stopSpeech = () => {
    run++;
    synth.cancel();
  };

  const speakNext = () => {
    const blocks = pages[page]?.blocks ?? [];
    const el = blocks[block];
    if (!el) {
      // The end of the page: on to the next one, or stop at the end.
      if (page < pages.length - 1) {
        page++;
        block = 0;
        piece = 0;
        showPage();
        speakNext();
      } else {
        playing = false;
        page = 0;
        block = 0;
        piece = 0;
        light(null);
        lightBlock(null);
        showPage();
        showPlaying();
      }
      return;
    }
    const b = blockOf(el);
    const parts: Range[] = pieces(b.text);
    const part = parts[piece];
    if (!part) {
      block++;
      piece = 0;
      speakNext();
      return;
    }
    if (piece === 0) lightBlock(el);
    const say = b.text.slice(part.start, part.end);
    if (!say.trim()) {
      piece++;
      speakNext();
      return;
    }
    const mine = ++run;
    const u = new SpeechSynthesisUtterance(say);
    u.lang = lang;
    u.rate = rate;
    const voice = pickVoice(synth.getVoices(), lang);
    if (voice) u.voice = voice;
    u.onboundary = (e) => {
      if (mine !== run) return;
      const i = wordAtChar(b.starts, part.start + e.charIndex);
      light(b.spans[i] ?? null);
    };
    u.onend = () => {
      if (mine !== run || !playing) return;
      piece++;
      speakNext();
    };
    u.onerror = u.onend;
    // Light the piece's first word at once, for voices that send no word boundaries.
    light(
      b.spans[wordAtChar(b.starts, part.start + (say.length - say.trimStart().length))] ?? null
    );
    synth.speak(u);
  };

  const start = () => {
    stopSpeech();
    playing = true;
    showPlaying();
    speakNext();
  };
  const pause = () => {
    playing = false;
    stopSpeech();
    showPlaying();
  };
  const goTo = (to: number) => {
    page = to;
    block = 0;
    piece = 0;
    showPage();
    light(null);
    lightBlock(null);
    if (playing) start();
  };

  play?.addEventListener('click', () => (playing ? pause() : start()));
  button('replay')?.addEventListener('click', () => {
    block = 0;
    piece = 0;
    start();
  });
  button('prev')?.addEventListener('click', () => goTo(turn(page, -1, pages.length)));
  button('next')?.addEventListener('click', () => goTo(turn(page, 1, pages.length)));
  slower?.addEventListener('click', () => {
    rate = rate === RATES.normal ? RATES.slower : RATES.normal;
    slower.setAttribute('aria-pressed', String(rate !== RATES.normal));
    if (playing) start(); // the piece starts again at the new speed
  });
  big?.addEventListener('click', () => {
    const on = !document.body.classList.contains('ra-big');
    document.body.classList.toggle('ra-big', on);
    big.setAttribute('aria-pressed', String(on));
  });
  window.addEventListener('pagehide', () => {
    playing = false;
    stopSpeech();
  });
  showPage();
  showPlaying();
}
