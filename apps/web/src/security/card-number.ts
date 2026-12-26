// No card numbers in free text (event builder EV-75, EV-PAY-e1): buyers pay only on the
// provider's own page, so card data never belongs in a note, message or answer. The database
// refuses it in every event and payment field (public.has_card_number, migration 0500); pages
// check the same first so a person is told before sending.

/** True when the text holds a run of 13 to 19 digits once spaces, dashes and dots are removed. */
export const hasCardNumber = (text: string | null | undefined): boolean =>
  /[0-9]{13,19}/.test((text ?? '').replace(/[ .-]/g, ''));
