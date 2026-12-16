// Voice VO-d1 (docs/specs/voice.md §4.2): what a lesson's Read to me reads, in order: its safety
// notes first (one page), then the body, one page per `##` step. A lesson's recording
// (`content/lessons/<id>/narration/<lang>.json`) is tied to the hash of this text (VO-5), so
// editing a safety note or a step sends the recording back to review and the phone's voice reads.

/** The words a lesson's recording reads: the safety notes, then the body's Markdown. */
export const lessonVoiceText = (safetyNotes: readonly string[], body: string): string =>
  [...safetyNotes, body].join('\n\n');
