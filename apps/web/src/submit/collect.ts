// Collect mode's Learner IDs (submissions spec §4.2, §9; assessment §4.6): the QR on a learner's
// printed Learner ID carries only the ID. It identifies the learner; it never signs anyone in.
// The QR is read with the phone's own barcode reader (BarcodeDetector, in Chrome on Android);
// where a phone has none, the teacher types the ID instead. No library, nothing sent anywhere.
import { readId } from '../account/ids';

/** A typed or scanned Learner ID, tidied and checked; null if it isn't one. */
export const normaliseLearnerId = (raw: string): string | null => readId(raw.trim(), 'RFA');

interface Detected {
  rawValue: string;
}
interface Detector {
  detect(image: ImageBitmapSource): Promise<Detected[]>;
}
type DetectorClass = new (options: { formats: string[] }) => Detector;

/** True when this phone can read QR codes itself. */
export const canScan = (): boolean =>
  typeof globalThis !== 'undefined' && 'BarcodeDetector' in globalThis;

/** The first Learner ID in a photo of the card; null when none is found. */
export async function readLearnerIdFrom(
  image: Blob,
  Detect: DetectorClass | undefined = (globalThis as { BarcodeDetector?: DetectorClass })
    .BarcodeDetector
): Promise<string | null> {
  if (!Detect) return null;
  const bitmap = await createImageBitmap(image);
  try {
    const found = await new Detect({ formats: ['qr_code'] }).detect(bitmap);
    for (const f of found) {
      const id = normaliseLearnerId(f.rawValue);
      if (id) return id;
    }
    return null;
  } finally {
    bitmap.close();
  }
}
