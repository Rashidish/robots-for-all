// Resilience and security RS-30 (RS-h1): reads the ZAP baseline scan's JSON report and the accepted
// findings in .zap/rules.tsv, writes a summary (markdown) and fails on a new high-risk finding.
// Medium and low findings are reported, never fatal.
// Usage: node scripts/zap-check.mjs <report.json> [.zap/rules.tsv] >> "$GITHUB_STEP_SUMMARY"
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const RISK = { 3: 'High', 2: 'Medium', 1: 'Low', 0: 'Informational' };

/** Accepted rule ids from rules.tsv, each with its reason (comments and blank lines skipped). */
export const parseRules = (text) => {
  const rules = new Map();
  for (const line of text.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const [id, action, ...rest] = line.split('\t');
    if (!/^\d+$/.test(id ?? '') || !['IGNORE', 'WARN', 'FAIL'].includes(action ?? ''))
      throw new Error(`rules.tsv: bad line "${line}"`);
    const reason = rest.join(' ').trim();
    if (action !== 'FAIL' && !/\(\d{4}-\d{2}-\d{2}/.test(reason))
      throw new Error(`rules.tsv: rule ${id} needs a reason with a date`);
    rules.set(id, { action, reason });
  }
  return rules;
};

/** Every alert in the report as { id, name, risk, count }. */
export const alertsOf = (report) =>
  (report.site ?? []).flatMap((site) =>
    (site.alerts ?? []).map((a) => ({
      id: String(a.pluginid),
      name: String(a.alert ?? a.name ?? ''),
      risk: Number(a.riskcode),
      count: Number(a.count ?? a.instances?.length ?? 1)
    }))
  );

/** The verdict: new high-risk findings (not accepted) fail; everything is listed. */
export const judge = (report, rules) => {
  const alerts = alertsOf(report);
  const accepted = (a) => rules.has(a.id) && rules.get(a.id).action !== 'FAIL';
  const failing = alerts.filter((a) => a.risk >= 3 && !accepted(a));
  return { alerts, failing, accepted };
};

export const summary = (report, rules) => {
  const { alerts, failing, accepted } = judge(report, rules);
  const lines = ['## ZAP baseline scan (passive)', ''];
  if (!alerts.length) lines.push('No findings.');
  else {
    lines.push('| Risk | Rule | Finding | Count | Accepted |', '|---|---|---|---|---|');
    for (const a of [...alerts].sort((x, y) => y.risk - x.risk))
      lines.push(
        `| ${RISK[a.risk] ?? a.risk} | ${a.id} | ${a.name.replace(/\|/g, '/')} | ${a.count} | ${accepted(a) ? rules.get(a.id).reason.replace(/\|/g, '/') : ''} |`
      );
  }
  lines.push(
    '',
    failing.length
      ? `**${failing.length} new high-risk finding(s): fix them, or accept each in .zap/rules.tsv with a reason and a date.**`
      : 'No new high-risk findings.'
  );
  return { text: lines.join('\n'), failed: failing.length > 0 };
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [reportPath, rulesPath = '.zap/rules.tsv'] = process.argv.slice(2);
  if (!reportPath || !existsSync(reportPath)) {
    console.error('zap-check: no report (did the scan run?)');
    process.exit(2);
  }
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  const rules = parseRules(existsSync(rulesPath) ? readFileSync(rulesPath, 'utf8') : '');
  const { text, failed } = summary(report, rules);
  console.log(text);
  process.exit(failed ? 1 : 0);
}
