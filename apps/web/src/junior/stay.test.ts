import { describe, expect, it } from 'vitest';
import { mayStay, stayAction } from './stay';

const page = (path: string, junior = false, bare = false) => ({ path, junior, bare });

describe('the child stays in Junior (junior-tab JT-15)', () => {
  it('remembers Junior on a Junior screen', () => {
    expect(stayAction(false, page('/junior/', true))).toBe('remember');
    expect(stayAction(true, page('/lessons/j-shapes-01/', true))).toBe('remember');
  });

  it('sends a phone in Junior back from any other page', () => {
    expect(stayAction(true, page('/'))).toBe('back');
    expect(stayAction(true, page('/lessons/'))).toBe('back');
    expect(stayAction(true, page('/lessons/p1-crank-01/'))).toBe('back');
    expect(stayAction(true, page('/zu/code/'))).toBe('back');
    expect(stayAction(true, page('/nuggets/'))).toBe('back');
  });

  it('leaves a phone that never opened Junior alone', () => {
    expect(stayAction(false, page('/'))).toBe('none');
    expect(stayAction(false, page('/lessons/'))).toBe('none');
  });

  it("keeps Junior's own pages, its lessons and the sign-in pages open", () => {
    expect(mayStay(page('/junior/teacher/'))).toBe(true);
    expect(mayStay(page('/zu/junior/code/sheet/m1/'))).toBe(true);
    expect(mayStay(page('/lessons/j-shapes-01/hand-in/'))).toBe(true);
    expect(mayStay(page('/account/'))).toBe(true);
    expect(mayStay(page('/class/'))).toBe(true);
    expect(mayStay(page('/me/'))).toBe(true);
    expect(mayStay(page('/editor/', false, true))).toBe(true);
    expect(mayStay(page('/juniors/'))).toBe(false);
    expect(mayStay(page('/me/badges/'))).toBe(false);
  });
});
