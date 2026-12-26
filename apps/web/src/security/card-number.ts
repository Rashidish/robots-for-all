// No card numbers in free text (event builder EV-75, EV-PAY-e1). The same rule as the database's
// has_card_number (migration 0504), which refuses them whatever the page does: a run of 13 to 19
// digits, with single spaces or dashes between them, that passes the Luhn check.

const RUN = /[0-9](?:[ -]?[0-9])*/g;

/** The Luhn check on a string of digits. */
function luhn(digits: string): boolean {
  let sum = 0;
  for (let j = 0; j < digits.length; j++) {
    let d = Number(digits[digits.length - 1 - j]);
    if (j % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/** True when the text holds something that looks like a card number. */
export function hasCardNumber(text: string | null | undefined): boolean {
  if (!text) return false;
  for (const run of text.match(RUN) ?? []) {
    const digits = run.replace(/[^0-9]/g, '');
    if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) return true;
  }
  return false;
}
