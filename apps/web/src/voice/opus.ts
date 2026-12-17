// Voice VO-7: can this phone play Opus? Old phones get the MP3 beside a recording when there is one.
export function canPlayOpus(): boolean {
  try {
    return document.createElement('audio').canPlayType('audio/ogg; codecs=opus') !== '';
  } catch {
    return false;
  }
}
