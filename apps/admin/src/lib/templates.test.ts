import { describe, expect, it } from 'vitest';
import { noticeForm, templateForm } from './templates';

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

describe('templates and notices forms (PE-15, PE-16)', () => {
  it('a template needs a kind, a site language and wording; the WhatsApp name is optional', () => {
    expect(
      templateForm(
        form({
          kind: 'question',
          language: 'en',
          body: 'This week: {question} {link}',
          whatsapp_name: ''
        }),
        ['en', 'zu']
      )
    ).toEqual({
      kind: 'question',
      language: 'en',
      body: 'This week: {question} {link}',
      whatsapp: null
    });
    expect(
      templateForm(form({ kind: 'chat', language: 'fr', body: 'Hi', whatsapp_name: 'Weekly Q' }), [
        'en'
      ])
    ).toEqual({
      problems: [
        'Choose a message kind.',
        'Choose one of the site’s languages.',
        'Wording: 10 to 600 characters.',
        'WhatsApp template name: lower-case letters, digits and _ as in WhatsApp Manager.'
      ]
    });
  });

  it('a notice goes to all parents, a province, or a school that agreed', () => {
    const base = { body: 'Results are out on Saturday.', language: 'en' };
    expect(noticeForm(form({ ...base, audience: 'all' }), ['en'], [])).toEqual({
      ...base,
      audience: 'all',
      province: null,
      org: null
    });
    expect(
      noticeForm(form({ ...base, audience: 'province', province: 'Gauteng' }), ['en'], [])
    ).toMatchObject({ audience: 'province', province: 'Gauteng' });
    expect(
      noticeForm(form({ ...base, audience: 'school', organisation: 'o9' }), ['en'], ['o1'])
    ).toEqual({
      problems: ['Choose a school that has agreed to notices.']
    });
  });
});
