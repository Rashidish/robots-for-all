// Forms generated from a block's settings schema (event builder spec EV-3): the template builder
// shows one field per setting, reads the posted form back into settings, and checks them with the
// same schema. Only the shapes the block library uses are supported; a new shape fails loudly here
// (and in the tests) rather than showing a wrong form.
import type { z } from 'astro/zod';
import type { Block } from './blocks';

export type Field =
  | { key: string; kind: 'number'; min: number | null; max: number | null }
  | { key: string; kind: 'boolean' }
  | { key: string; kind: 'choice'; options: string[] }
  /** Several of a list, in the order given (tie-breakers are ordered; brackets are a set). */
  | { key: string; kind: 'multi'; options: string[] }
  /** A fixed value the form shows but never changes. */
  | { key: string; kind: 'fixed'; value: string | number | boolean }
  /** A list of objects edited as JSON (a mission sheet, field pieces); the schema checks it. */
  | { key: string; kind: 'json'; example: unknown }
  /** Rows chosen from a list, each with its own numbers (a rubric's criteria and their maximums). */
  | {
      key: string;
      kind: 'rows';
      options: string[];
      columns: { key: string; min: number | null; max: number | null }[];
    };

// Zod 4 keeps a schema's kind in def.type; numbers expose minValue/maxValue, enums options,
// arrays element, objects shape.
interface Introspect {
  def: { type: string; values?: unknown[] };
  minValue?: number | null;
  maxValue?: number | null;
  options?: string[];
  element?: Introspect;
  shape?: Record<string, Introspect>;
}

const numberBounds = (s: Introspect) => ({
  min: Number.isFinite(s.minValue) ? (s.minValue as number) : null,
  max: Number.isFinite(s.maxValue) ? (s.maxValue as number) : null
});

function fieldOf(key: string, s: Introspect, examples: Record<string, unknown>): Field {
  switch (s.def.type) {
    case 'number':
      return { key, kind: 'number', ...numberBounds(s) };
    case 'boolean':
      return { key, kind: 'boolean' };
    case 'enum':
      return { key, kind: 'choice', options: [...(s.options ?? [])] };
    case 'literal': {
      const v = s.def.values?.[0];
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
        return { key, kind: 'fixed', value: v };
      break;
    }
    case 'array': {
      const el = s.element;
      if (el?.def.type === 'enum') return { key, kind: 'multi', options: [...(el.options ?? [])] };
      const id = el?.shape?.['id'];
      if (el?.def.type === 'object' && id?.def.type === 'enum') {
        const columns = Object.entries(el.shape ?? {})
          .filter(([k]) => k !== 'id')
          .map(([k, c]) => {
            if (c.def.type !== 'number') throw new Error(`${key}.${k}: only numbers in rows`);
            return { key: k, ...numberBounds(c) };
          });
        return { key, kind: 'rows', options: [...(id.options ?? [])], columns };
      }
      // Lists of objects or words with an example (a mission sheet's items, award names): JSON.
      if ((el?.def.type === 'object' || el?.def.type === 'string') && key in examples)
        return { key, kind: 'json', example: examples[key] };
      break;
    }
  }
  throw new Error(`${key}: the builder has no form for a ${s.def.type} setting`);
}

/** The form fields for a block's settings, in the schema's order. */
export function fieldsOf(block: Block): Field[] {
  // A refined object (zod 4 keeps refinements on the same schema) still has its shape.
  const s = block.settings as unknown as Introspect;
  if (s.def.type !== 'object' || !s.shape)
    throw new Error(`${block.id}: settings must be an object`);
  return Object.entries(s.shape).map(([k, v]) => fieldOf(k, v, block.examples ?? {}));
}

/**
 * Reads a block's settings back from a posted form. Field names are `<prefix>.<key>`; a multi
 * field posts one value per chosen option (in order), a rows field `<prefix>.<key>.<option>` (on)
 * and `<prefix>.<key>.<option>.<column>`, a json field its text (kept as text when it isn't JSON,
 * so the schema reports it). The result still has to pass the block's schema.
 */
export function readFields(
  block: Block,
  prefix: string,
  get: (name: string) => string | null,
  getAll: (name: string) => string[]
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const num = (v: string | null) => (v === null || v.trim() === '' ? Number.NaN : Number(v));
  for (const f of fieldsOf(block)) {
    const name = `${prefix}.${f.key}`;
    switch (f.kind) {
      case 'number':
        out[f.key] = num(get(name));
        break;
      case 'boolean':
        out[f.key] = get(name) === 'on';
        break;
      case 'choice':
        out[f.key] = get(name) ?? '';
        break;
      case 'multi':
        out[f.key] = getAll(name).filter((v) => f.options.includes(v));
        break;
      case 'fixed':
        out[f.key] = f.value;
        break;
      case 'json': {
        const text = get(name) ?? '';
        try {
          out[f.key] = JSON.parse(text) as unknown;
        } catch {
          out[f.key] = text;
        }
        break;
      }
      case 'rows':
        out[f.key] = f.options
          .filter((o) => get(`${name}.${o}`) === 'on')
          .map((o) => ({
            id: o,
            ...Object.fromEntries(f.columns.map((c) => [c.key, num(get(`${name}.${o}.${c.key}`))]))
          }));
        break;
    }
  }
  return out;
}

/** The checked settings, or the problems in plain words. */
export function parseSettings(
  block: Block,
  settings: unknown
): { ok: true; settings: Record<string, unknown> } | { ok: false; problems: string[] } {
  const r = (block.settings as z.ZodTypeAny).safeParse(settings);
  return r.success
    ? { ok: true, settings: r.data as Record<string, unknown> }
    : {
        ok: false,
        problems: r.error.issues.map((i) => `${[block.id, ...i.path].join('.')}: ${i.message}`)
      };
}
