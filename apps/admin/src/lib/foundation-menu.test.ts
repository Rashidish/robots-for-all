import { describe, expect, it } from 'vitest';
import { menuFromForm } from './foundation-menu';

describe('the foundation event menu form', () => {
  it('keeps included and per-event items and leaves the rest out', () => {
    const f = new FormData();
    f.set('item_timed_run', 'included');
    f.set('item_registration', 'per_event');
    f.set('item_big_screen', '');
    f.set('item_tickets', 'sometimes');
    f.set('item_unknown', 'included');
    expect(menuFromForm(f, ['timed_run', 'registration', 'big_screen', 'tickets'])).toEqual({
      timed_run: 'included',
      registration: 'per_event'
    });
  });
});
