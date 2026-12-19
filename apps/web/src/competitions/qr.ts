// QR codes on event day (EV-33, EV-34): drawn with qrcode-generator (loaded when needed) and read
// with the phone's own BarcodeDetector, so no scanning library is downloaded.

/** A QR code as an image address (a data: URL, allowed by the site's CSP for images). */
export async function qrImage(text: string, cell = 6): Promise<string> {
  const { default: qrcode } = await import('qrcode-generator');
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  return code.createDataURL(cell, cell * 2);
}

interface Detector {
  detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
}

export const canScan = (): boolean =>
  typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices;

/**
 * Reads QR codes from the back camera into `video` until stopped. `found` is called with each
 * code read; while it returns a promise, reading waits. Returns a function that stops the camera.
 */
export async function startScanning(
  video: HTMLVideoElement,
  found: (text: string) => unknown
): Promise<() => void> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'environment' }
  });
  video.srcObject = stream;
  await video.play();
  const Ctor = (
    window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => Detector }
  ).BarcodeDetector;
  const detector = new Ctor({ formats: ['qr_code'] });
  let on = true;
  let last = '';
  const loop = async () => {
    while (on) {
      try {
        const [code] = await detector.detect(video);
        if (code && code.rawValue !== last) {
          last = code.rawValue;
          await found(code.rawValue);
        }
      } catch {
        // A frame that can't be read: try the next one.
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  };
  void loop();
  return () => {
    on = false;
    stream.getTracks().forEach((x) => x.stop());
    video.srcObject = null;
  };
}
