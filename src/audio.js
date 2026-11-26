export const SAMPLE_RATE = 48_000;
export const MAX_SECONDS = 10;
export const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

export function audioFormat(bytes, { browserFormats = false } = {}) {
  if (bytes.length === 0 || bytes.length > MAX_AUDIO_BYTES) {
    throw new TypeError('Provide an audio file of up to 5 MiB.');
  }
  const signature = String.fromCharCode(...bytes.subarray(0, 4));
  if (signature === 'OggS') {
    const offset = 27 + bytes[26];
    if (bytes[offset] === 1 && String.fromCharCode(...bytes.subarray(offset + 1, offset + 7)) === 'vorbis') {
      return 'ogg';
    }
    throw new TypeError('Use an Ogg Vorbis effect.');
  }
  if (signature === 'RIFF' && String.fromCharCode(...bytes.subarray(8, 12)) === 'WAVE') return 'wav';
  if (browserFormats) {
    const mpegLayer3 = bytes[0] === 0xff && (bytes[1] & 0xe6) === 0xe2 && (bytes[1] & 0x18) !== 0x08;
    if (signature.startsWith('ID3') || mpegLayer3) return 'mp3';
    if (String.fromCharCode(...bytes.subarray(4, 8)) === 'ftyp') return 'm4a';
    throw new TypeError('Use a WAV, Ogg Vorbis, MP3 or M4A (AAC) file.');
  }
  throw new TypeError('Use a WAV or Ogg Vorbis file.');
}
