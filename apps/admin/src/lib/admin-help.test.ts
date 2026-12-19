import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { controlPages, readAdminGuides, routeOf } from '../../guides-plugin';
import { helpGuides } from './admin-help';

const root = join(import.meta.dirname, '../../../..');

describe('back-office How do I…? (GD-d4c)', () => {
  it('turns a page file into its route', () => {
    expect(routeOf('site.astro')).toEqual({ route: '/site/', exact: true });
    expect(routeOf('lessons/index.astro')).toEqual({ route: '/lessons/', exact: true });
    expect(routeOf('lessons/[id].astro')).toEqual({ route: '/lessons/', exact: false });
    expect(routeOf('videos/[id]/[lang].astro')).toEqual({ route: '/videos/', exact: false });
  });

  it('finds which page has each control', () => {
    expect(controlPages({ 'people.astro': '<h2 data-guide="admin-people-grant">' })).toEqual({
      'admin-people-grant': { route: '/people/', exact: true }
    });
  });

  it('builds the guides with only their own words, every control on a page', () => {
    const data = readAdminGuides(root);
    expect(data.guides.length).toBeGreaterThanOrEqual(4);
    for (const g of data.guides)
      for (const s of g.steps) {
        expect(data.controls[s.control], `${g.id}: ${s.control}`).toBeDefined();
        expect(data.words[s.say], s.say).not.toBe(s.say);
      }
    expect(Object.keys(data.words).every((k) => k.startsWith('guide_admin_'))).toBe(true);
  });

  it('links to the control, or to the list when it is on one item’s page', () => {
    const steps = helpGuides(readAdminGuides(root)).flatMap((g) => g.steps);
    expect(steps.some((s) => s.href === '/site/#admin-site-parts' && !s.openOne)).toBe(true);
    expect(steps.some((s) => s.href === '/lessons/' && s.openOne)).toBe(true);
  });

  it('leaves out drafts and withdrawn guides and marks those in review', () => {
    const data = {
      guides: [
        {
          id: 'admin-a',
          kind: 'task' as const,
          title: 't',
          steps: [],
          status: 'draft' as const,
          reviewed_by: null
        },
        {
          id: 'admin-b',
          kind: 'task' as const,
          title: 't',
          steps: [],
          status: 'in_review' as const,
          reviewed_by: null
        },
        {
          id: 'admin-c',
          kind: 'task' as const,
          title: 't',
          steps: [],
          status: 'published' as const,
          reviewed_by: 'R'
        }
      ],
      words: { t: 'Title' },
      controls: {},
      withdrawn: []
    };
    const out = helpGuides(data, (id) => id === 'admin-c');
    expect(out.map((g) => [g.id, g.inReview, g.title])).toEqual([['admin-b', true, 'Title']]);
  });
});
