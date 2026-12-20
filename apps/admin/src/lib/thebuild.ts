// The Build (docs/specs/the-build.md TB-9): a picture for the learners' edition as a data URL.
// JPEG, PNG or WebP only, told apart by their first bytes (not the file name), under 600 KB.
import { MAX_PICTURE_BYTES } from '../../../../packages/thebuild/src/issue';

const KINDS: { type: string; magic: (b: Uint8Array) => boolean }[] = [
  { type: 'image/jpeg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: 'image/png', magic: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e },
  {
    type: 'image/webp',
    magic: (b) =>
      String.fromCharCode(...b.slice(0, 4)) === 'RIFF' &&
      String.fromCharCode(...b.slice(8, 12)) === 'WEBP'
  }
];

export function pictureDataUrl(bytes: Uint8Array): { url: string } | { problem: string } {
  if (bytes.length === 0) return { problem: 'Choose a picture file.' };
  if (bytes.length > MAX_PICTURE_BYTES)
    return { problem: 'The picture is too big: at most 600 KB. Make it smaller and try again.' };
  const kind = KINDS.find((k) => k.magic(bytes));
  if (!kind) return { problem: 'The picture must be a JPEG, PNG or WebP file.' };
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { url: `data:${kind.type};base64,${btoa(binary)}` };
}
