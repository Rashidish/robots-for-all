// Modules MOD-d2: every module in the register has a name and every group a heading in the site's
// words, so the Modules page and class settings never show an id.
import { describe, expect, it } from 'vitest';
import en from '../../../../content/i18n/en.json';
import { MODULES } from '../../../../packages/modules/src/modules';

const words = en as Record<string, string>;

describe('module words', () => {
  it('name every module and group', () => {
    const missing = [
      ...MODULES.map((m) => `module_name_${m.id}`),
      ...MODULES.map((m) => `module_group_${m.group}`)
    ].filter((key) => !words[key]);
    expect(missing).toEqual([]);
  });
});
