// Go-live check (caps-reference spec §2): fails while any CAPS phase is still built from a draft,
// or the reference files are broken. Run before the site goes live: npm run go-live-check
import { readFileSync } from 'node:fs';
import {
  capsReferenceProblems,
  goLiveProblem,
  type CapsPhase
} from '../packages/settings/src/caps.ts';

const files: Record<string, unknown> = {};
for (const name of ['foundation', 'intermediate', 'senior'])
  files[name] = JSON.parse(readFileSync(`content/caps/${name}.json`, 'utf8')) as unknown;

const problems = capsReferenceProblems(files);
const draft = problems.length ? null : goLiveProblem(Object.values(files) as CapsPhase[]);
if (draft) problems.push(draft);
if (problems.length) {
  console.error(`Not ready to go live:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('Go-live check passed: every CAPS phase is gazetted.');
