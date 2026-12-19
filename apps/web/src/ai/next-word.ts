// Guess the next word (docs/specs/ai-lab.md AI-20): a tiny next-word model built from sentences
// the class types, to show how chatbots predict words. It counts which word came after which
// (a bigram model): to guess, it looks at the last word and offers the words that followed it most
// often, with how often. Writing on picks one of them and repeats. Sentences stay on the device.
import { mulberry32 } from '../../../../packages/sim/src/util';

/** The most sentences and characters a class can teach it. */
export const MAX_SENTENCES = 200;
export const MAX_SENTENCE = 280;
/** Where a sentence starts and ends, as if they were words. */
export const START = '^';
export const END = '$';

/** Lower-case words, letters and digits only (apostrophes kept inside words: don't). */
export function tokens(sentence: string): string[] {
  return (
    sentence
      .toLowerCase()
      .slice(0, MAX_SENTENCE)
      .match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) ?? []
  ).map((w) => w.replace('’', "'"));
}

export interface Guess {
  word: string;
  count: number;
  /** Share of all the words that followed, 0–1. */
  share: number;
}

export class NextWord {
  private readonly follows = new Map<string, Map<string, number>>();
  sentences = 0;
  words = 0;

  constructor(sentences: readonly string[] = []) {
    for (const s of sentences.slice(0, MAX_SENTENCES)) this.learn(s);
  }

  learn(sentence: string): void {
    const ws = tokens(sentence);
    if (!ws.length) return;
    this.sentences += 1;
    this.words += ws.length;
    const seq = [START, ...ws, END];
    for (let i = 1; i < seq.length; i++) {
      const from = seq[i - 1] ?? START;
      const to = seq[i] ?? END;
      const row = this.follows.get(from) ?? new Map<string, number>();
      row.set(to, (row.get(to) ?? 0) + 1);
      this.follows.set(from, row);
    }
  }

  /** How many different words it knows. */
  get vocabulary(): number {
    return [...this.follows.keys()].filter((w) => w !== START).length;
  }

  /** The words that followed `word` (START for a first word), most often first, ties by a–z. */
  guesses(word: string, top = 3): Guess[] {
    const row = this.follows.get(word);
    if (!row) return [];
    const total = [...row.values()].reduce((a, b) => a + b, 0);
    return [...row.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, top)
      .map(([w, count]) => ({ word: w, count, share: count / total }));
  }

  /** The next word after the last word of `text` (or a first word); null when it has no idea. */
  guessAfter(text: string, top = 3): Guess[] {
    const last = tokens(text).at(-1);
    return this.guesses(last ?? START, top);
  }

  /**
   * Writes on from `text`, one word at a time, until a sentence end or `max` words. With a seed it
   * picks by chance in proportion to the counts (like a chatbot's "temperature"); without, always
   * the most common word.
   */
  writeOn(text: string, max = 12, seed?: number): string[] {
    const rand = seed === undefined ? null : mulberry32(seed);
    const out: string[] = [];
    let last = tokens(text).at(-1) ?? START;
    while (out.length < max) {
      const row = this.guesses(last, Infinity);
      if (!row.length) break;
      let pick = row[0]?.word ?? END;
      if (rand) {
        let r = rand();
        for (const g of row) {
          r -= g.share;
          if (r <= 0) {
            pick = g.word;
            break;
          }
        }
      }
      if (pick === END) break;
      out.push(pick);
      last = pick;
    }
    return out;
  }
}
