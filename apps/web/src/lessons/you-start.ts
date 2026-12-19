// For You's filters on the Lessons page (learn your way LW-12): each card carries its facts; the
// chosen filters hide what doesn't fit, and a level with nothing left hides too. The kit choice
// stays on this phone.
import { loadKit, saveKit, youMatches, type YouFacts, type YouFilters } from './you-filters';
import { phoneStore } from '../parts/have';

const form = document.querySelector<HTMLFormElement>('[data-you-filters]');
const none = document.querySelector<HTMLElement>('[data-you-none]');
const cards = [...document.querySelectorAll<HTMLElement>('[data-you-facts]')];

function read(f: HTMLFormElement): YouFilters {
  const v = (name: string) => (f.elements.namedItem(name) as HTMLSelectElement | null)?.value ?? '';
  return {
    interest: v('interest'),
    time: v('time'),
    kit: v('kit'),
    cost: v('cost')
  } as YouFilters;
}

function apply(f: HTMLFormElement) {
  const filters = read(f);
  for (const card of cards) {
    const facts = JSON.parse(card.dataset['youFacts'] ?? '{}') as YouFacts;
    card.hidden = !youMatches(facts, filters);
  }
  let shown = 0;
  for (const level of document.querySelectorAll<HTMLElement>('#for-you [data-level]')) {
    const any = [...level.querySelectorAll<HTMLElement>('[data-you-facts]')].some((c) => !c.hidden);
    level.hidden = !any;
    if (any) shown++;
  }
  if (none) none.hidden = shown > 0;
}

if (form) {
  form.hidden = false;
  const kit = form.elements.namedItem('kit') as HTMLSelectElement | null;
  if (kit) kit.value = loadKit(phoneStore());
  form.addEventListener('change', (e) => {
    if ((e.target as HTMLSelectElement | null)?.name === 'kit')
      saveKit(phoneStore(), read(form).kit);
    apply(form);
  });
  apply(form);
}
