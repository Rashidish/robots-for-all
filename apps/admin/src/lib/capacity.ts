// The capacity view (resilience-security RS-5, RS-22, RS-26; migration 0196): words for the
// platform's figures against their watermarks, and the watermark form's checks. Figures are about
// the platform, never about a person. The database checks everything again.

export type Unit = 'count' | 'bytes' | 'ms' | 'rand' | 'percent';
export type Level = 'none' | 'ok' | 'warning' | 'critical';

export interface Figure {
  metric: string;
  source: string;
  unit: Unit;
  about: string;
  quota: number | null;
  warning_pct: number;
  critical_pct: number;
  security: boolean;
  value: number | null;
  at: string | null;
  level: Level;
  alert_id: number | null;
  alert_severity: 'warning' | 'critical' | null;
  acknowledged: boolean;
}

export const SOURCE_LABELS: Record<string, string> = {
  cloudflare: 'Cloudflare (site and Workers)',
  supabase: 'Supabase (database and sign-in)',
  services: 'Our services',
  security: 'Security signals',
  intake: 'Alert emails'
};

export const LEVEL_WORDS: Record<Level, string> = {
  none: 'No reading yet',
  ok: 'Fine',
  warning: 'Warning',
  critical: 'Critical'
};

const BYTES = ['B', 'KB', 'MB', 'GB', 'TB'];

/** A figure in words, in its unit. */
export function formatValue(unit: Unit, value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  switch (unit) {
    case 'bytes': {
      let v = value;
      let i = 0;
      while (v >= 1024 && i < BYTES.length - 1) {
        v /= 1024;
        i += 1;
      }
      return `${i === 0 ? v : v.toFixed(1)} ${BYTES[i]}`;
    }
    case 'ms':
      return `${value} ms`;
    case 'rand':
      return `R${value.toLocaleString('en-ZA', { maximumFractionDigits: 2 })}`;
    case 'percent':
      return `${value}%`;
    default:
      return value.toLocaleString('en-ZA');
  }
}

/** How much of the quota a value uses, as a whole percentage, or null without a quota. */
export function usedPct(value: number | null, quota: number | null): number | null {
  if (value === null || quota === null || quota <= 0) return null;
  return Math.round((value / quota) * 100);
}

/** The line shown for one figure. */
export function figureWords(f: Figure): string {
  if (f.value === null) return LEVEL_WORDS.none;
  const v = formatValue(f.unit, f.value);
  if (f.security) return `${v} (any value above 0 is critical)`;
  const pct = usedPct(f.value, f.quota);
  return pct === null ? `${v} (no quota set)` : `${v} of ${formatValue(f.unit, f.quota)} (${pct}%)`;
}

export interface WatermarkForm {
  quota: number | null;
  warning: number;
  critical: number;
  reason: string;
}

/** Reads the watermark form; a problem in words, or the values. Rand quotas are typed in rand. */
export function parseWatermark(
  form: { quota: string; warning: string; critical: string; reason: string },
  unit: Unit
): { value: WatermarkForm } | { problem: string } {
  const q = form.quota.trim().replace(/\s/g, '').replace(',', '.');
  let quota: number | null = null;
  if (q !== '') {
    const n = Number(q);
    if (!Number.isFinite(n) || n <= 0) return { problem: 'The quota must be a number above 0.' };
    if (unit === 'count' && !Number.isInteger(n))
      return { problem: 'The quota must be a whole number.' };
    quota = n;
  }
  const warning = Number(form.warning.trim() || '80');
  const critical = Number(form.critical.trim() || '100');
  if (!Number.isFinite(warning) || warning <= 0 || warning > 100)
    return { problem: 'The warning must be between 1 and 100%.' };
  if (!Number.isFinite(critical) || critical < warning || critical > 1000)
    return { problem: 'The critical mark must be at least the warning and at most 1000%.' };
  const reason = form.reason.trim();
  if (reason.length < 10 || reason.length > 300)
    return { problem: 'Give a reason (10 to 300 characters).' };
  return { value: { quota, warning, critical, reason } };
}
