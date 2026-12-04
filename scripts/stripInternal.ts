import type { Plugin } from 'vite';

/** Fields that stay in the design files but must never reach the website. */
export const INTERNAL_FIELDS = ['inspirationInternal'];

export function stripInternalFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripInternalFields);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([k]) => !INTERNAL_FIELDS.includes(k)).map(([k, v]) => [k, stripInternalFields(v)]));
  }
  return value;
}

/** Removes internal fields from catalog JSON before it is bundled (dev, tests and the built site). */
export function stripInternalPlugin(): Plugin {
  return {
    name: 'pokermans-strip-internal',
    enforce: 'pre',
    transform(code, id) {
      if (!/src\/content\/catalog\/.*\.json$/.test(id.split('?')[0])) return null;
      return { code: JSON.stringify(stripInternalFields(JSON.parse(code))), map: null };
    },
  };
}
