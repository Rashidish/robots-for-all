import { describe, expect, it } from 'vitest';
import { cleanPost, parsePosts, platformsOf, reviseAsk, socialContext } from './social.ts';

const INPUTS = {
  account: 'founder',
  source: { kind: 'fact', title: 'Facts library: Clubs', text: 'Clubs built a rhino.' },
  platforms: [
    {
      platform: 'linkedin_founder',
      label: 'LinkedIn (founder)',
      media: ['text', 'picture', 'hologram'],
      max_chars: 3000,
      max_hashtags: 5,
      needs_link: false
    },
    { platform: 'Bad Key!', media: ['text'] }
  ],
  voice: { version: 2, tone: 'Warm.', ban: ['delve'], rules: ['No prices.'], examples: [] },
  story: { proof: 'Clubs run in a term.', secret: 'never' },
  facts: { Mission: 'Robotics for all.' },
  founder_block_topics: ['banking']
};

describe('social-v1 inputs and replies', () => {
  it('keeps known platforms, media and at most 3 hashtags', () => {
    const p = platformsOf(INPUTS);
    expect(p.map((x) => x.platform)).toEqual(['linkedin_founder']);
    expect(p[0]?.media).toEqual(['text', 'picture']);
    expect(p[0]?.max_hashtags).toBe(3);
  });

  it('gives the model only the allow-listed inputs', () => {
    const c = socialContext(INPUTS, (s) => s);
    expect(c).toContain("the founder's own LinkedIn");
    expect(c).toContain('Clubs built a rhino.');
    expect(c).toContain('Ban list: delve');
    expect(c).toContain('Proof: Clubs run in a term.');
    expect(c).not.toMatch(/never|banking/);
  });

  it('reads one post per platform asked for, in its media', () => {
    const p = platformsOf(INPUTS);
    const posts = parsePosts(
      `Here: ${JSON.stringify({
        posts: [
          {
            platform: 'linkedin_founder',
            media: 'video_script',
            body: ' Hi ',
            hashtags: ['a', 'b', 'c', 'd']
          },
          { platform: 'linkedin_founder', media: 'text', body: 'Again' },
          { platform: 'tiktok', media: 'text', body: 'Not asked' }
        ]
      })}`,
      p
    );
    expect(posts).toEqual([
      { platform: 'linkedin_founder', media: 'text', body: 'Hi', hashtags: ['a', 'b', 'c'] }
    ]);
    expect(parsePosts('no json', p)).toEqual([]);
  });

  it('keeps only our own link, and names failed checks for the revision', () => {
    expect(
      cleanPost('See https://x.example.com and [here](https://y.io)\nrobotsforall.org.za/lessons/')
    ).toBe('See and here\nrobotsforall.org.za/lessons/');
    expect(
      reviseAsk([
        { platform: 'tiktok', media: 'video_script', body: 'R5', checks: [{ text: 'A price' }] }
      ])
    ).toContain('- A price');
  });
});
