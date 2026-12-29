// Where should I start? on For You (learn your way LW-10): the answers suggest a level and the
// first lesson in For You's list that fits the kit. The level and kit go to this phone (and the
// profile when signed in); the kit also sets For You's *What I have* filter. A suggestion made
// before shows again on the next visit.
import {
  firstLesson,
  loadStart,
  saveStart,
  suggestLevel,
  type AgeBand,
  type Built
} from './start-quiz';
import { loadKit, saveKit, type Kit, type YouFacts } from './you-filters';
import { accountWay, saveAccountStart } from './way-account';
import type { Level } from './levels';
import { phoneStore } from '../parts/have';

const box = document.querySelector<HTMLElement>('[data-start-quiz]');

function lessons() {
  return [...document.querySelectorAll<HTMLElement>('#for-you [data-level] [data-you-lesson]')].map(
    (card) => ({
      id: card.dataset['youLesson'] ?? '',
      level: (card.closest<HTMLElement>('[data-level]')?.dataset['level'] ?? 'explorer') as Level,
      kit: (JSON.parse(card.dataset['youFacts'] ?? '{}') as YouFacts).kit,
      // The whole build ticket is the link; its title is the words (app pages revamp v1.1).
      link: card instanceof HTMLAnchorElement ? card : card.querySelector<HTMLAnchorElement>('a'),
      title: card.querySelector<HTMLElement>('.rfa-ticket__title')?.textContent
    })
  );
}

if (box) {
  const names = JSON.parse(box.dataset['levels'] ?? '{}') as Record<Level, string>;
  const line = box.querySelector<HTMLElement>('[data-start-words]')?.dataset['levelLine'] ?? '';
  const form = box.querySelector<HTMLFormElement>('[data-start-form]');
  const open = box.querySelector<HTMLButtonElement>('[data-start-open]');
  const result = box.querySelector<HTMLElement>('[data-start-result]');

  const show = (level: Level, kit: Kit, young = false) => {
    if (!result) return;
    const levelText = result.querySelector<HTMLElement>('[data-start-level]');
    if (levelText) levelText.textContent = line.replace('{level}', names[level]);
    const first = firstLesson(lessons(), level, kit);
    const firstLine = result.querySelector<HTMLElement>('[data-start-first]');
    const link = result.querySelector<HTMLAnchorElement>('[data-start-lesson]');
    if (firstLine && link) {
      firstLine.hidden = !first?.link;
      if (first?.link) {
        link.href = first.link.href;
        link.textContent = (first.title ?? first.link.textContent)?.trim() ?? '';
      }
    }
    const junior = result.querySelector<HTMLElement>('[data-start-junior]');
    if (junior) junior.hidden = !young;
    result.hidden = false;
  };

  // The kit also sets For You's filter (the same choice, remembered once).
  const setKit = (kit: Kit) => {
    saveKit(phoneStore(), kit);
    const select = document.querySelector<HTMLSelectElement>(
      '[data-you-filters] select[name="kit"]'
    );
    if (select && select.value !== kit) {
      select.value = kit;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };

  box.hidden = false;
  const saved = loadStart(phoneStore());
  if (saved) show(saved, loadKit(phoneStore()) || 'motor');
  else
    void accountWay().then((a) => {
      if (!a?.level || loadStart(phoneStore())) return;
      saveStart(phoneStore(), a.level);
      if (a.kit) setKit(a.kit);
      show(a.level, a.kit ?? 'motor');
    });

  open?.addEventListener('click', () => {
    if (!form) return;
    form.hidden = !form.hidden;
    open.setAttribute('aria-expanded', String(!form.hidden));
  });

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const age = data.get('age') as AgeBand;
    const built = data.get('built') as Built;
    const kit = data.get('kit') as Kit;
    const level = suggestLevel(age, built, kit);
    // Only the level and the kit are kept; the age band and the other answer go nowhere.
    saveStart(phoneStore(), level);
    setKit(kit);
    void saveAccountStart(level, kit);
    form.hidden = true;
    open?.setAttribute('aria-expanded', 'false');
    show(level, kit, age === 'five');
  });
}
