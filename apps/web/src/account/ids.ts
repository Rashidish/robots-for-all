// Learner IDs and Staff IDs (assessment spec §4.6, FR-L3): "RFA-7K3M-9Q2X-H" or "RFS-…", 8
// Crockford Base32 characters and a Luhn mod 32 check character. The same check runs in the
// database (migration 0074). IDs are made only on the server; this file checks typed ones.

export const ID_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** The check character for 8 Crockford characters. */
export function checkChar(body: string): string {
  let factor = 2;
  let sum = 0;
  for (let i = body.length - 1; i >= 0; i--) {
    const add = factor * ID_ALPHABET.indexOf(body.charAt(i));
    factor = factor === 2 ? 1 : 2;
    sum += Math.floor(add / 32) + (add % 32);
  }
  return ID_ALPHABET.charAt((32 - (sum % 32)) % 32);
}

/**
 * A typed ID tidied and checked: spaces and dashes are ignored, lower case is fine, and the
 * letters people confuse are read as Crockford says (I and L as 1, O as 0). Null when it isn't
 * a well-formed ID with that prefix and the right check character.
 */
export function readId(typed: string, prefix: 'RFA' | 'RFS'): string | null {
  const raw = typed.toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  if (!raw.startsWith(prefix)) return null;
  const rest = raw.slice(3);
  if (rest.length !== 9 || [...rest].some((c) => !ID_ALPHABET.includes(c))) return null;
  const body = rest.slice(0, 8);
  if (checkChar(body) !== rest.charAt(8)) return null;
  return `${prefix}-${body.slice(0, 4)}-${body.slice(4)}-${rest.charAt(8)}`;
}
