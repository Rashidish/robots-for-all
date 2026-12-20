import { describe, expect, it } from 'vitest';
import { sharedTemplateCall } from './shared-templates';

const ID = '11111111-2222-4333-8444-555555555555';
const form = (v: Record<string, string>) => {
  const f = new FormData();
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  return f;
};

describe('shared template review forms', () => {
  it('lists without a note', () => {
    expect(sharedTemplateCall(form({ id: ID, action: 'list' }))).toEqual({
      fn: 'review_shared_template',
      args: { p_id: ID, p_list: true, p_note: null }
    });
  });

  it('declines and takes down only with a reason', () => {
    expect(sharedTemplateCall(form({ id: ID, action: 'decline', note: 'short' }))).toHaveProperty(
      'problems'
    );
    expect(
      sharedTemplateCall(form({ id: ID, action: 'decline', note: 'Add the awards block first.' }))
    ).toEqual({
      fn: 'review_shared_template',
      args: { p_id: ID, p_list: false, p_note: 'Add the awards block first.' }
    });
    expect(
      sharedTemplateCall(
        form({ id: ID, action: 'take_down', note: 'A block it uses was retired.' })
      )
    ).toEqual({
      fn: 'take_down_shared_template',
      args: { p_id: ID, p_reason: 'A block it uses was retired.' }
    });
  });

  it('refuses a bad id or action', () => {
    expect(sharedTemplateCall(form({ id: 'x', action: 'list' }))).toHaveProperty('problems');
    expect(sharedTemplateCall(form({ id: ID, action: 'delete' }))).toHaveProperty('problems');
  });
});
