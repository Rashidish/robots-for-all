import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkCart, Starter } from './cart';
import { dryRun } from './dryrun';
import { ITEM_ROLES, preview, previewTemplate, samplesFrom } from './preview';
import { SERVICE_ITEMS } from './services';
import { Template } from './template';

const ROOT = join(import.meta.dirname, '../../../content/events');
const templates = readdirSync(ROOT)
  .filter((id) => existsSync(join(ROOT, id, 'template.json')))
  .map((id) => Template.parse(JSON.parse(readFileSync(join(ROOT, id, 'template.json'), 'utf8'))));
const starters = readdirSync(join(ROOT, 'starters')).map((id) =>
  Starter.parse(JSON.parse(readFileSync(join(ROOT, 'starters', id, 'starter.json'), 'utf8')))
);

describe('the preview of event day (EV-56)', () => {
  it('gives every item the roles that use its screens', () => {
    for (const s of SERVICE_ITEMS) expect(ITEM_ROLES[s.id]?.length, s.id).toBeGreaterThan(0);
  });

  it('puts the items in the order of the day', () => {
    const p = preview(['certificates', 'timed_run', 'check_in', 'registration', 'tickets']);
    expect(p.steps.map((s) => s.step)).toEqual(['before', 'day', 'scoring', 'results']);
    expect(p.steps[0]?.items).toEqual(['registration', 'tickets']);
    expect(p.roles.find((r) => r.role === 'judge')?.items).toEqual(['timed_run']);
    expect(p.roles.find((r) => r.role === 'desk')?.items).toEqual(['check_in']);
  });

  it('leaves out steps with nothing in them and unknown items', () => {
    const p = preview(['awards', 'nope']);
    expect(p.steps).toEqual([{ step: 'results', items: ['awards'] }]);
  });

  it('takes published settings first', () => {
    const s = samplesFrom(templates);
    for (const t of templates.filter((x) => x.status === 'published'))
      for (const b of t.blocks) expect(s[b.block]).toBeDefined();
  });

  it('builds no template from services alone', () => {
    expect(previewTemplate(['tickets'], samplesFrom(templates)).template).toBeNull();
  });

  it.each(starters.map((s) => s.id))('plays the %s starter in a dry run, or says why not', (id) => {
    const s = starters.find((x) => x.id === id);
    const cart = checkCart(s?.items ?? []);
    const p = previewTemplate(cart.items, samplesFrom(templates));
    expect(p.missing).toEqual([]);
    if (cart.scoring.length === 0) {
      expect(p.template).toBeNull();
      expect(['no_blocks', 'no_scoring']).toContain(p.none);
    } else expect(dryRun(p.template, { seed: 7, teams: 12 }).problems).toEqual([]);
  });

  it('names blocks with no reviewed settings', () => {
    const p = previewTemplate(['timed_run', 'inspection'], {
      timed_run: { version: 1, settings: {} }
    });
    expect(p.missing).toEqual(['inspection']);
  });
});
