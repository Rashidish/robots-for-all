// Automated WCAG 2.2 AA checks with axe-core. Catches about a third of issues; manual
// TalkBack testing (M1 spec §9) covers the rest.
import AxeBuilder from '@axe-core/playwright';
import { expect, LESSON, SLIDES, TEMPLATE, test } from './fixtures';

const pages = [
  '/',
  '/lessons/',
  LESSON,
  SLIDES,
  TEMPLATE,
  '/about/',
  '/privacy/',
  '/school-statement/',
  '/plan/',
  '/report/',
  '/district/',
  '/moderate/',
  '/impact/',
  '/status/',
  '/security/',
  '/ai/',
  '/ai/draw/',
  '/ai/move/',
  '/ai/words/',
  '/ai/predict/',
  '/ai/robots/',
  '/ai/line/',
  '/ai/next/',
  '/ai/topics/',
  '/ai/topics/what-ai-is/',
  '/ai/sensors/',
  '/foundation/',
  '/for-foundations/',
  '/pilot/',
  '/what-we-offer/',
  '/courses/',
  '/competitions/',
  '/store/',
  '/store/checkout/',
  '/store/order/',
  '/sponsor/kits/',
  '/newsletter/',
  '/newsletter-issue/',
  '/competitions/pack/',
  '/competitions/sheet/mission-day/',
  '/competitions/judge/',
  '/competitions/event/',
  '/competitions/screen/',
  '/competitions/passes/',
  '/competitions/tickets/',
  '/competitions/ticket/',
  '/competitions/door/',
  '/events/register/',
  '/courses/crr-foundation/',
  '/courses/crr-foundation/ct-unplugged/',
  '/courses/ai-robotics/ai-teachers-helper/',
  '/account/',
  '/enrol/',
  '/enrol/confirm/',
  '/class/',
  // Collect mode (submissions SUB-2b).
  '/collect/',
  '/me/',
  '/badges/',
  '/verify/',
  '/choose/',
  '/badge/',
  '/offline/',
  '/no-such-page/',
  // A translated lesson, and one shown in English on an isiZulu page (more content spec §2.7)
  '/zu/lessons/p1-crank-01/',
  '/zu/lessons/p1-cam-01/',
  '/home/p1-crank-01/',
  '/help-at-home/',
  '/zu/home/p1-crank-01/',
  '/junior/code/',
  '/junior/',
  '/junior/build/',
  '/junior/parts/',
  '/junior/code/cards/',
  '/junior/stories/',
  '/zu/junior/stories/',
  '/junior/teacher/',
  '/junior/teacher/checklist/',
  '/junior/teacher/rubrics/',
  '/junior/code/sheet/rhino-to-water/',
  '/guides/lab/print/',
  '/lessons/j-robot-01/',
  '/lessons/j-robot-01/slides/',
  '/machines/',
  '/machines/gear-train/',
  '/electronics/',
  '/electronics/microcontroller/',
  '/electronics/battery-pack/',
  '/recipes/two-wheel-car/'
];

for (const path of pages) {
  test(`no WCAG A/AA violations on ${path}`, async ({ page }) => {
    await page.goto(path);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const summary = results.violations.map(
      (v) => `${v.id} (${v.impact}): ${v.help}, ${v.nodes.length} element(s)`
    );
    expect(summary).toEqual([]);
  });
}

test('dark mode also passes', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(LESSON);
  const results = await new AxeBuilder({ page }).withTags(['wcag2aa']).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});
