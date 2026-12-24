// Event builder EV-89 (EV-SF-c1; migration 0418): the document checklist on the exhibition.
// Everyone who may see the event sees what each project brings; the organiser picks the
// documents; the organiser and judges tick each at project approval. The database checks every
// change (packages/db event-document-checklist tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '77777777-7777-4777-8777-777777777778';

function mock(
  page: Page,
  over: { can_edit?: boolean; can_judge?: boolean; documents?: unknown[] }
) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    const staff = !!(over.can_edit || over.can_judge);
    const reply =
      fn === 'exhibition'
        ? {
            id: ID,
            name: 'School Science Fair',
            on: true,
            can_edit: false,
            can_judge: false,
            voting_open: false,
            published: false,
            bands_on: false,
            bands: [],
            bands_only: false,
            rubric_on: false,
            criteria: [],
            docs_on: true,
            documents: [
              { id: 'd1', kind: 'journal', name: null, where_needed: false },
              { id: 'd2', kind: 'ethics', name: null, where_needed: true }
            ],
            ...over,
            stands: [
              {
                id: 's1',
                name: 'Solar oven',
                place: null,
                about: null,
                team_id: null,
                team: null,
                mark: null,
                judges: null,
                votes: null,
                band: null,
                my_scores: null,
                docs: staff ? { d1: 'present' } : null
              }
            ],
            teams: []
          }
        : null;
    await route.fulfill({ json: reply });
  });
  return calls;
}

const signIn = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });

const check = async (page: Page) => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};

test('everyone sees the documents to bring, but not the ticks', async ({ page }) => {
  mock(page, {});
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  const list = page.getByTestId('doc-list');
  await expect(list).toContainText('Project journal');
  await expect(list).toContainText('Ethics clearance (where needed)');
  await expect(page.getByTestId('doc-ticks')).toHaveCount(0);
  await check(page);
});

test('a judge ticks a document at project approval', async ({ page }) => {
  await signIn(page);
  const calls = mock(page, { can_judge: true });
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  const ticks = page.getByTestId('doc-ticks');
  await expect(ticks.getByLabel('Project journal')).toHaveValue('present');
  await ticks.getByLabel('Ethics clearance').selectOption('not_needed');
  await expect(page.getByText('Document ticked.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'tick_stand_document')?.body).toEqual({
    p_stand: 's1',
    p_document: 'd2',
    p_state: 'not_needed'
  });
  await check(page);
});

test('the organiser picks the documents, with their own', async ({ page }) => {
  await signIn(page);
  const calls = mock(page, { can_edit: true, documents: [] });
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  const form = page.getByTestId('doc-form');
  await form.getByRole('checkbox', { name: 'Plagiarism declaration' }).uncheck();
  await form.getByLabel('Your own document').fill('Logbook photos');
  await form.getByRole('button', { name: 'Add' }).click();
  await form.getByRole('button', { name: 'Save the checklist' }).click();
  await expect(page.getByText('Checklist saved.')).toBeVisible();
  const sent = calls.find((c) => c.fn === 'save_document_checklist')?.body;
  expect(sent?.['p_items']).toEqual([
    { kind: 'journal', where_needed: false },
    { kind: 'research_plan', where_needed: false },
    { kind: 'report', where_needed: false },
    { kind: 'abstract', where_needed: false },
    { kind: 'permission', where_needed: true },
    { kind: 'ethics', where_needed: true },
    { name: 'Logbook photos', where_needed: false }
  ]);
  await check(page);
});
