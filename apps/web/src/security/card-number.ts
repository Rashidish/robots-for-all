// No card numbers in free text (event builder EV-75, EV-PAY-e1). The same rule as
// public.has_card_number in packages/db/migrations/0501_card_numbers_in_free_text.sql, so a page
// can say so before it sends; the database refuses it anyway.
//
// True when the text holds 13 to 19 digits that start with 2 to 6 and pass the Luhn check: one
// group, or whole groups of 3 digits or more next to each other with a single space or dash
// between them (4111 1111 1111 1111). A group longer than 19 digits is checked from its start.

export function luhnOk(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let x = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      x *= 2;
      if (x > 9) x -= 9;
    }
    sum += x;
  }
  return sum % 10 === 0;
}

const startsLikeACard = (d: string): boolean => d[0] !== undefined && d[0] >= '2' && d[0] <= '6';

export function hasCardNumber(text: string | null | undefined): boolean {
  if (!text) return false;
  for (const run of text.match(/[0-9]{3,}(?:[ -][0-9]{3,})*/g) ?? []) {
    const groups = run.split(/[ -]/);
    for (let a = 0; a < groups.length; a++) {
      let d = '';
      for (let b = a; b < groups.length; b++) {
        d += groups[b];
        if (d.length > 19) {
          if (b === a && startsLikeACard(d)) {
            for (let n = 13; n <= 19; n++) if (luhnOk(d.slice(0, n))) return true;
          }
          break;
        }
        if (d.length >= 13 && startsLikeACard(d) && luhnOk(d)) return true;
      }
    }
  }
  return false;
}
