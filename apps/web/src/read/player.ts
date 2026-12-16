// Read to me on the page (cyber spec CY-6 to CY-9): a page's reviewed recording plays when there is
// one (CY-7, CY-b2), else the device's voice reads the text already on the page; either way each
// word lights up as it is read. A recording is fetched the first time its page plays and kept on
// the phone by the service worker; the device voice needs nothing, so both work offline. A page
// whose words no longer match its recording (the text changed) is read by the device voice.
import type { PlayerNarration } from './narration';
import {
  deviceVoiceAllowed,
  pickVoice,
  pieces,
  RATES,
  turn,
  wordAtChar,
  wordAtTime,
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

/** Can this phone play Opus? Old phones get a page's MP3 when there is one (voice VO-7). */
export function canPlayOpus(): boolean {
  try {
    return document.createElement('audio').canPlayType('audio/ogg; codecs=opus') !== '';
  } catch {
    return false;
  }
}

/** The file a page's recording plays from on this phone. */
export const audioOf = (rec: { audio: string; mp3?: string }, opus: boolean): string =>
  opus || !rec.mp3 ? rec.audio : rec.mp3;

export interface Hooks {
  /** A page starts reading for the first time since the page loaded (voice VO-12 counts). */
  onPageStart?: (voice: 'recording' | 'phone') => void;
}

export function startReader(
  root: HTMLElement,
  body: HTMLElement,
  words: Words,
  narration: PlayerNarration | null = null,
  hooks: Hooks = {}
): void {
  const lang = body.lang || document.documentElement.lang || 'en';
  const synth =
    'speechSynthesis' in window &&
    window.speechSynthesis &&
    typeof SpeechSynthesisUtterance !== 'undefined'
      ? window.speechSynthesis
      : null;
  const device = synth !== null && deviceVoiceAllowed(lang);
  const note = root.querySelector<HTMLElement>('.ra-note-voice');
  const noteLang = root.querySelector<HTMLElement>('.ra-note-lang');
  const controls = root.querySelector<HTMLElement>('.ra-controls');
  if (!device && !narration) {
    const show = deviceVoiceAllowed(lang) ? note : noteLang;
    if (show) show.hidden = false;
    return;
  }
  const pages = findPages(body);
  if (pages.length === 0 || !controls) return;
  controls.hidden = false;

  const button = (name: string) => root.querySelector<HTMLButtonElement>(`[data-ra="${name}"]`);
  const play = button('play');
  const pageLabel = root.querySelector<HTMLElement>('.ra-page');
  const slower = button('slower');
  const faster = button('faster');
  const opusOk = canPlayOpus();
  const started = new Set<number>(); // pages counted once each while the page is open
  const big = button('big');

  let page = 0;
  let block = 0;
  let piece = 0;
  let playing = false;
  let rate: number = RATES.normal;
  let run = 0; // bumped on every stop, so a cancelled utterance's or download's events are ignored
  let lit: HTMLElement | null = null;
  let litBlock: HTMLElement | null = null;
  let audio: HTMLAudioElement | null = null;
  let audioPage = -1;
  let frame = 0;
  const failed = new Set<number>(); // pages whose recording could not be fetched
  const cache = new Map<HTMLElement, Block>();
  const blockOf = (el: HTMLElement) => {
    let b = cache.get(el);
    if (!b) {
      b = wrapWords(el);
      cache.set(el, b);
    }
    return b;
  };
  const wordsOf = (p: number) => (pages[p]?.blocks ?? []).flatMap((el) => blockOf(el).spans);
  /** The page's recording, when there is one and its words still match the page. */
  const recordingFor = (p: number) => {
    const rec = narration?.pages[p];
    if (!rec || failed.has(p)) return null;
    return wordsOf(p).length === rec.starts.length ? rec : null;
  };

  const light = (span: HTMLElement | null) => {
    lit?.classList.remove('ra-now');
    lit = span;
    lit?.classList.add('ra-now');
  };
  const lightBlock = (el: HTMLElement | null) => {
    if (el === litBlock) return;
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
    showSource();
  };
  const showPlaying = () => {
    play?.setAttribute('aria-pressed', String(playing));
    root.dataset['playing'] = String(playing);
  };

  const stopAll = () => {
    run++;
    synth?.cancel();
    audio?.pause();
    cancelAnimationFrame(frame);
  };
  const dropAudio = () => {
    if (audio) {
      audio.pause();
      URL.revokeObjectURL(audio.src);
    }
    audio = null;
    audioPage = -1;
  };

  const finish = () => {
    playing = false;
    dropAudio();
    page = 0;
    block = 0;
    piece = 0;
    light(null);
    lightBlock(null);
    showPage();
    showPlaying();
  };
  const nextPage = () => {
    if (page >= pages.length - 1) {
      finish();
      return;
    }
    page++;
    block = 0;
    piece = 0;
    dropAudio();
    showPage();
    readPage();
  };
  /** Which voice reads the page: its recording or the phone's own (voice VO-8, VO-9 labels). */
  const showSource = () => {
    root.dataset['source'] = recordingFor(page) ? 'recording' : 'phone';
  };
  /** Reads the current page from where it stopped: its recording, else the device's voice. */
  const readPage = () => {
    showSource();
    const rec = recordingFor(page);
    if (!started.has(page)) {
      started.add(page);
      if (rec || device) hooks.onPageStart?.(rec ? 'recording' : 'phone');
    }
    if (rec) playRecording(audioOf(rec, opusOk), rec.starts);
    else if (device) speakNext();
    else nextPage();
  };

  // The recording follows the clock: each frame lights the word it has reached.
  const follow = (starts: number[], spans: HTMLElement[]) => {
    const step = () => {
      if (!audio || !playing) return;
      const span = spans[wordAtTime(starts, audio.currentTime)] ?? null;
      if (span !== lit) {
        light(span);
        if (span) lightBlock(pages[page]?.blocks.find((b) => b.contains(span)) ?? null);
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
  const playRecording = (url: string, starts: number[]) => {
    const mine = ++run;
    const spans = wordsOf(page);
    const go = (el: HTMLAudioElement) => {
      el.playbackRate = rate;
      el.onended = () => {
        if (mine === run && playing) nextPage();
      };
      void el.play().catch(() => undefined);
      follow(starts, spans);
    };
    if (audio && audioPage === page) {
      go(audio);
      return;
    }
    // The whole file, not a range, so the service worker can keep it for offline.
    fetch(url)
      .then((r) => {
        const type = r.headers.get('content-type') ?? '';
        if (!r.ok || type.startsWith('text/')) throw new Error('no recording');
        return r.blob();
      })
      .then((blob) => {
        if (mine !== run || !playing) return;
        dropAudio();
        audio = new Audio(URL.createObjectURL(blob));
        audioPage = page;
        go(audio);
      })
      .catch(() => {
        if (mine !== run || !playing) return;
        failed.add(page);
        readPage();
      });
  };

  const speakNext = () => {
    if (!synth) return;
    const blocks = pages[page]?.blocks ?? [];
    const el = blocks[block];
    if (!el) {
      nextPage();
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
    stopAll();
    playing = true;
    showPlaying();
    readPage();
  };
  const pause = () => {
    playing = false;
    stopAll();
    showPlaying();
  };
  const goTo = (to: number) => {
    page = to;
    block = 0;
    piece = 0;
    dropAudio();
    showPage();
    light(null);
    lightBlock(null);
    if (playing) start();
  };

  play?.addEventListener('click', () => (playing ? pause() : start()));
  button('replay')?.addEventListener('click', () => {
    block = 0;
    piece = 0;
    if (audio) audio.currentTime = 0;
    start();
  });
  button('prev')?.addEventListener('click', () => goTo(turn(page, -1, pages.length)));
  button('next')?.addEventListener('click', () => goTo(turn(page, 1, pages.length)));
  /** Slower and Faster (0.75 and 1.25 times) are pressed one at a time; again goes back to 1. */
  const setRate = (to: number) => {
    rate = rate === to ? RATES.normal : to;
    slower?.setAttribute('aria-pressed', String(rate === RATES.slower));
    faster?.setAttribute('aria-pressed', String(rate === RATES.faster));
    if (audio) audio.playbackRate = rate;
    // The device's voice starts its piece again at the new speed.
    else if (playing) start();
  };
  slower?.addEventListener('click', () => setRate(RATES.slower));
  faster?.addEventListener('click', () => setRate(RATES.faster));
  // Back 5 seconds (VO-8): the recording goes back 5 seconds; the phone's voice, which has no
  // clock, starts the paragraph it is reading again.
  button('back5')?.addEventListener('click', () => {
    if (audio && audioPage === page) {
      audio.currentTime = Math.max(0, audio.currentTime - 5);
      return;
    }
    piece = 0;
    if (playing) start();
  });
  big?.addEventListener('click', () => {
    const on = !document.body.classList.contains('ra-big');
    document.body.classList.toggle('ra-big', on);
    big.setAttribute('aria-pressed', String(on));
  });
  window.addEventListener('pagehide', () => {
    playing = false;
    stopAll();
  });
  showPage();
  showPlaying();
}
