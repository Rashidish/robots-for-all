// Social posts SOC-a (docs/specs/social-posts.md SOC-1, SOC-4 to SOC-8, SOC-14, SOC-15; private
// prompt social-v1): one idea, from one source, cut once per platform as text drafts. The inputs
// come only from the database's allow-list (soc_take: the source, the platforms' formats, the
// voice profile, the approved story and the facts library); this file keeps only those keys and
// strips anything that looks like personal data before the call. A draft that fails its checks
// is revised once with the failed checks named. Nothing is posted from here.

export const SOCIAL_VERSION = 'social-v1';

export const SOCIAL_PROMPT = `You draft social media posts for Robots For All, a free STEM and robotics learning platform in South Africa: learners from Grade R start with cardboard and one motor, then program robots with a micro:bit. Teachers, coaches and parents get ready-made lessons.

You are given ONE source (the only fact the post may be about), the platforms to write for with their formats, our brand voice profile, our story and our facts library for background. Write one post per platform listed, each cut for that platform:
- media "text": the post's words only.
- media "picture": the caption, then a blank line and "Picture: " with a one-line brief of the picture (Mpho the cardboard rhino, Bona the oxpecker, or a screenshot of the platform; never a real child).
- media "document": a LinkedIn document carousel, up to 10 pages as "Page 1: ..." lines, then a blank line and the post's caption.
- media "carousel": up to 7 slides as "Slide 1: ..." lines, then a blank line and the caption.
- media "video_script": a vertical video of 15 to 30 seconds that works without sound: "Scene 1: ...", "Scene 2: ..." lines, each with the words burnt in on screen as "On screen: ...", the last scene ending on robotsforall.org.za; then a blank line and the caption. Never write seconds or timecodes.
Pick one media type from the platform's list. Pictures, carousels and videos end on robotsforall.org.za; so does every post for a platform marked needs_link.

Rules:
- The source is the only fact. Never invent a number, name, partner, sponsor, school, quote, date or result. A number may appear only if it is in the source.
- No prices. Never rank learners (no winners, top learners or places). Never name a child, a learner, a school or a partner.
- Say "brick-system compatible", never the trademark. Write "micro:bit" exactly like that.
- Anything the source or facts call planned or in development is described as planned, never as available.
- For the founder's own LinkedIn: write as the founder, in the first person, about Robots For All only. Never mention his employer, his day job, banking or security work.
- Follow the voice profile: its tone, its rules, and never a word or phrase from its ban list. No emoji walls (at most 3 emoji). At most the platform's hashtags, never more than 3; put them in "hashtags", not in the body.
- Keep each body under the platform's max_chars. Plain South African English.
Reply with JSON only: {"posts": [{"platform": "...", "media": "...", "body": "...", "hashtags": ["..."]}]}

When asked to revise, you are given the posts that failed and the checks they failed: rewrite each one so it passes, keeping to the source, and reply in the same JSON.`;

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const text = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim()
    ? v
        .replace(/[ \t]+/g, ' ')
        .trim()
        .slice(0, max)
    : null;
const list = (v: unknown, max: number, each: number): string[] =>
  (Array.isArray(v) ? v : [])
    .slice(0, max)
    .map((x) => text(x, each))
    .filter((x): x is string => x !== null);

export const MEDIA = ['text', 'picture', 'document', 'carousel', 'video_script'] as const;
export type Media = (typeof MEDIA)[number];

export interface Platform {
  platform: string;
  label: string;
  media: Media[];
  max_chars: number;
  max_hashtags: number;
  needs_link: boolean;
  draft: string | null;
  failed: { check: string; text: string }[];
}

const PLATFORM = /^[a-z_]{1,30}$/;

/** The platforms to write for, as soc_take gives them (known keys only). */
export function platformsOf(inputs: unknown): Platform[] {
  const raw = obj(inputs)['platforms'];
  return (Array.isArray(raw) ? raw : [])
    .slice(0, 10)
    .map((p): Platform | null => {
      const o = obj(p);
      const key =
        typeof o['platform'] === 'string' && PLATFORM.test(o['platform']) ? o['platform'] : null;
      if (!key) return null;
      const failed = (Array.isArray(o['failed']) ? o['failed'] : [])
        .slice(0, 20)
        .map((f) => {
          const x = obj(f);
          const check = text(x['check'], 20);
          const why = text(x['text'], 300);
          return check && why ? { check, text: why } : null;
        })
        .filter((x): x is { check: string; text: string } => x !== null);
      return {
        platform: key,
        label: text(o['label'], 60) ?? key,
        media: list(o['media'], 5, 20).filter((m): m is Media =>
          (MEDIA as readonly string[]).includes(m)
        ),
        max_chars: typeof o['max_chars'] === 'number' ? o['max_chars'] : 1000,
        max_hashtags: typeof o['max_hashtags'] === 'number' ? Math.min(o['max_hashtags'], 3) : 0,
        needs_link: o['needs_link'] === true,
        draft: typeof o['draft'] === 'string' ? o['draft'] : null,
        failed
      };
    })
    .filter((x): x is Platform => x !== null && x.media.length > 0);
}

const STORY: Record<string, string> = {
  problem: 'The problem',
  who_we_serve: 'Who we serve',
  how_we_do_it: 'How we do it',
  proof: 'Proof',
  the_ask: 'The ask'
};

/**
 * The database's inputs as the model's context: only the allow-listed keys, each value stripped
 * of anything that looks like an email, phone, ID number, link or a name after "my name is".
 */
export function socialContext(inputs: unknown, strip: (s: string) => string): string {
  const i = obj(inputs);
  const out: string[] = [];
  const account = i['account'] === 'founder' ? 'founder' : 'company';
  out.push(
    `Account: ${account === 'founder' ? "the founder's own LinkedIn" : 'the Robots For All accounts'}`
  );
  const src = obj(i['source']);
  out.push(
    `The source (the only fact the posts may be about):\n${strip(text(src['title'], 200) ?? '')}\n${strip(
      typeof src['text'] === 'string' ? src['text'].slice(0, 6000) : ''
    )}`
  );
  const platforms = platformsOf(i).map(
    (p) =>
      `- ${p.platform} (${p.label}): media ${p.media.join(' or ')}; max_chars ${p.max_chars}; hashtags at most ${p.max_hashtags}${p.needs_link ? '; needs_link' : ''}`
  );
  out.push(`Platforms:\n${platforms.join('\n')}`);
  const v = obj(i['voice']);
  const ban = list(v['ban'], 200, 80);
  const rules = list(v['rules'], 60, 300);
  const examples = list(v['examples'], 12, 1500);
  out.push(
    [
      `Voice profile (version ${typeof v['version'] === 'number' ? v['version'] : 1}):`,
      `Tone: ${strip(text(v['tone'], 2000) ?? 'Warm, plain, confident, never hype.')}`,
      rules.length ? `Rules:\n${rules.map((r) => `- ${strip(r)}`).join('\n')}` : '',
      ban.length ? `Ban list: ${ban.join('; ')}` : '',
      examples.length ? `Example posts:\n${examples.map((e) => `---\n${strip(e)}`).join('\n')}` : ''
    ]
      .filter(Boolean)
      .join('\n')
  );
  const story = obj(i['story']);
  const storyLines = Object.entries(STORY)
    .map(([k, label]) => {
      const s = text(story[k], 2000);
      return s ? `- ${label}: ${strip(s)}` : null;
    })
    .filter((x): x is string => x !== null);
  if (storyLines.length) out.push(`Our story (background):\n${storyLines.join('\n')}`);
  const facts = Object.entries(obj(i['facts']))
    .slice(0, 40)
    .map(([label, value]) => {
      const l = text(label, 80);
      const s = text(value, 2000);
      return l && s ? `- ${strip(l)}: ${strip(s)}` : null;
    })
    .filter((x): x is string => x !== null);
  if (facts.length) out.push(`Facts library (background):\n${facts.join('\n')}`);
  return out.join('\n\n');
}

/** The ask for a revision: each failed post with the checks it failed. */
export function reviseAsk(
  failed: { platform: string; media: string; body: string; checks: { text: string }[] }[]
): string {
  return [
    'Revise these posts so they pass their checks.',
    ...failed.map(
      (f) =>
        `Platform ${f.platform} (media ${f.media}):\n${f.body}\nFailed checks:\n${f.checks.map((c) => `- ${c.text}`).join('\n')}`
    )
  ].join('\n\n');
}

export interface Post {
  platform: string;
  media: Media;
  body: string;
  hashtags: string[];
}

/** The model's posts, one per platform asked for (others dropped); [] when not the shape. */
export function parsePosts(reply: string, platforms: readonly Platform[]): Post[] {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start < 0 || end <= start) return [];
  let raw: Record<string, unknown>;
  try {
    raw = obj(JSON.parse(reply.slice(start, end + 1)));
  } catch {
    return [];
  }
  const seen = new Set<string>();
  const out: Post[] = [];
  for (const p of Array.isArray(raw['posts']) ? raw['posts'] : []) {
    const o = obj(p);
    const want = platforms.find((x) => x.platform === o['platform']);
    if (!want || seen.has(want.platform)) continue;
    const media = want.media.find((m) => m === o['media']) ?? want.media[0];
    const body = typeof o['body'] === 'string' ? o['body'].trim().slice(0, 12000) : '';
    if (!media || !body) continue;
    seen.add(want.platform);
    out.push({
      platform: want.platform,
      media,
      body,
      hashtags: list(o['hashtags'], 10, 40).slice(0, want.max_hashtags)
    });
  }
  return out;
}

const OTHER_LINK =
  /\[([^\]]+)\]\((?:[^)]+)\)|\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:co\.za|org\.za|gov\.za|com|org|net|io|ly)\b(?:\/\S*)?/gi;

/**
 * A post's body with every link taken out except our own address (SOC-8: posts end on
 * robotsforall.org.za); line breaks kept, since scenes and slides are one a line.
 */
export const cleanPost = (body: string): string =>
  body
    .replace(OTHER_LINK, (m: string, label: string | undefined) =>
      /^(https?:\/\/)?(www\.)?robotsforall\.org\.za(\/\S*)?$/i.test(m) ? m : (label ?? '')
    )
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
