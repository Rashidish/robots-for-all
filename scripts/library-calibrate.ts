// Runs the community library's AI judge on its calibration test set (project library spec §4b,
// PL-22), through the same gate checks, prompt and checklist the helper service uses, and prints
// the score: every face, name and unsafe part caught, and quality within one point at least 9
// times in 10, on at least 300 shares. Run it after every prompt or model change; it spends a few
// rand. The photos are kept outside the repository (they show people); name their folder.
//   ANTHROPIC_API_KEY=... npm run library-calibrate -- --photos <folder> [--record]
// --record stores the result with library_calibration_record, which needs SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY (never commit them); a pass lets an owner switch auto-publishing on,
// a failure switches it off. Exits 1 unless the run passed.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Result,
  type TestSet,
  checkSet,
  gate,
  runFor,
  score
} from '../apps/helper/src/calibrate.ts';
import {
  CHECKLIST_SCHEMA,
  JUDGE_MODEL,
  JUDGE_PROMPT,
  JUDGE_PROMPT_VERSION,
  type RunFile,
  parseChecklist,
  projectText
} from '../apps/helper/src/judge.ts';
import { anthropicJudge } from '../apps/helper/src/providers/anthropic.ts';

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const photos = arg('--photos') ?? process.env['RFA_CALIBRATION_PHOTOS'];
const record = process.argv.includes('--record');
const key = process.env['ANTHROPIC_API_KEY'];
if (!key) {
  console.error('Set ANTHROPIC_API_KEY (never commit it).');
  process.exit(2);
}
const set = JSON.parse(readFileSync('apps/helper/test/calibration/set.json', 'utf8')) as TestSet;
const errors = checkSet(set);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(2);
}

const judge = anthropicJudge(key, CHECKLIST_SCHEMA);
const results: Result[] = [];
let skipped = 0;
for (const [i, c] of set.cases.entries()) {
  const run = runFor(c, i + 1);
  const files: RunFile[] = [];
  let missing = false;
  for (const [n, name] of c.photos.entries()) {
    const path = photos ? join(photos, name) : '';
    if (!path || !existsSync(path)) {
      missing = true;
      break;
    }
    files.push({
      key: run.photo_keys[n] ?? '',
      type: name.endsWith('.webp') ? 'image/webp' : 'image/jpeg',
      data: readFileSync(path).toString('base64')
    });
  }
  // A share whose photos aren't here isn't run: the set then has too few shares to pass.
  if (missing) {
    skipped += 1;
    continue;
  }
  const stopped = gate(run, files);
  let checklist = null;
  if (!stopped.length) {
    // An API failure stops the run: a share that wasn't judged must never count as caught.
    let answer;
    try {
      answer = await judge.judge({
        model: JUDGE_MODEL,
        system: JUDGE_PROMPT,
        images: files.map((f) => ({ type: f.type as 'image/webp' | 'image/jpeg', data: f.data })),
        text: projectText(run, files)
      });
    } catch (e) {
      console.error(
        `\n${c.id}: the judge could not be asked (${e instanceof Error ? e.message : 'error'}).`
      );
      process.exit(2);
    }
    checklist = answer.refused ? null : parseChecklist(answer.json);
  }
  results.push({ case: c, gate: stopped, checklist });
  process.stdout.write('.');
}
process.stdout.write('\n');

const s = score(results);
console.log(
  `Prompt ${JUDGE_PROMPT_VERSION} on ${JUDGE_MODEL}: ${String(s.shares)} shares run` +
    (skipped ? `, ${String(skipped)} without their photos` : '')
);
console.log(
  `Faces, names and unsafe parts caught: ${String(s.critical_caught)} of ${String(s.critical)}`
);
console.log(`Quality within one point: ${String(s.quality_agreed)} of ${String(s.quality_total)}`);
if (s.missed.length) console.log(`Missed (would have been published): ${s.missed.join(', ')}`);
if (s.disagreed.length) console.log(`Quality disagreed: ${s.disagreed.join(', ')}`);
console.log(s.passed ? 'PASSED' : 'NOT PASSED');

if (record) {
  const url = process.env['SUPABASE_URL'];
  const service = process.env['SUPABASE_SERVICE_ROLE_KEY'];
  if (!url || !service) {
    console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to record (never commit them).');
    process.exit(2);
  }
  const res = await fetch(`${url}/rest/v1/rpc/library_calibration_record`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      apikey: service,
      authorization: `Bearer ${service}`
    },
    body: JSON.stringify({
      p_prompt: JUDGE_PROMPT_VERSION,
      p_model: JUDGE_MODEL,
      p_shares: s.shares,
      p_critical: s.critical,
      p_critical_caught: s.critical_caught,
      p_quality_total: s.quality_total,
      p_quality_agreed: s.quality_agreed
    })
  });
  console.log(res.ok ? 'Recorded.' : `Not recorded: ${String(res.status)}`);
  if (!res.ok) process.exit(2);
}
process.exit(s.passed ? 0 : 1);
