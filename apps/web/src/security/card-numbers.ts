// No card numbers in free text (event builder EV-75, EV-PAY-e1): card details are only ever typed
// on the payment provider's own page, so forms with free text say so before sending. The same
// rule as the database's has_card_number (migration 0508), which refuses the row in any case:
// groups of digits joined by single spaces or dashes whose first groups make 13 to 19 digits
// passing the Luhn check (and not one digit repeated).

/** True when a string of digits passes the Luhn check (and is not one digit repeated). */
export function luhnOk(digits: string): boolean {
  if (!/^[0-9]+$/.test(digits) || /^(.)\1*$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/** True when the text holds something that looks like a payment card number. */
export function hasCardNumber(text: string | null | undefined): boolean {
  if (!text || !/[0-9]{4}/.test(text)) return false;
  for (const run of text.match(/[0-9](?:[ -]?[0-9]){12,}/g) ?? []) {
    const groups = run.split(/[ -]/);
    for (let i = 0; i < groups.length; i++) {
      let digits = '';
      for (let j = i; j < groups.length; j++) {
        digits += groups[j];
        if (digits.length > 19) break;
        if (digits.length >= 13 && luhnOk(digits)) return true;
      }
    }
  }
  return false;
}
