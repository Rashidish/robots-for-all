// npm run load-test -- <scenario> [--scale 0.1] [--max-seconds 120] [--json]
// LOAD_TARGET=https://staging.example.org LOAD_CONFIRM=staging.example.org (resilience-security
// RS-1). Refuses the live site. Prints a Markdown summary for docs/test-plan.md.
import { report, run, summarise, targetProblem } from './load/runner.ts';
import { SCENARIO_BY_ID, SCENARIOS, totalSeconds } from './load/scenarios.ts';

const args = process.argv.slice(2);
const id = args.find((a) => !a.startsWith('--')) ?? '';
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const scenario = SCENARIO_BY_ID.get(id);
if (!scenario) {
  console.error(`Choose a scenario:\n${SCENARIOS.map((s) => `  ${s.id}: ${s.about}`).join('\n')}`);
  process.exit(2);
}
const target = process.env['LOAD_TARGET'] ?? '';
const problem = targetProblem(target, process.env['LOAD_CONFIRM']);
if (problem) {
  console.error(problem);
  process.exit(2);
}
const scale = Number(flag('--scale') ?? '1');
const maxSeconds = Number(flag('--max-seconds') ?? 'Infinity');
if (!(scale > 0 && scale <= 5)) {
  console.error('--scale must be above 0 and at most 5.');
  process.exit(2);
}
const seconds = Math.min(totalSeconds(scenario.stages), maxSeconds);
console.error(`Running ${scenario.id} against ${target} for ${seconds} s (rates × ${scale})…`);
const results = await run({ target, scenario, scale, maxSeconds });
const summary = summarise(scenario, target, seconds, results);
console.log(args.includes('--json') ? JSON.stringify(summary, null, 2) : report(summary, scale));
process.exit(summary.passed ? 0 : 1);
