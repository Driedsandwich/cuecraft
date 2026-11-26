import { audioFormat } from './audio.js';

export const OGG_DECODE_ERROR = 'This browser cannot decode Ogg. Try WAV, MP3 or M4A.';

export async function decodeBrowserAudio(buffer, sampleRate) {
  const format = audioFormat(new Uint8Array(buffer), { browserFormats: true });
  const context = new OfflineAudioContext(1, 1, sampleRate);
  try {
    return await context.decodeAudioData(buffer);
  } catch (error) {
    if (format === 'ogg') throw new Error(OGG_DECODE_ERROR, { cause: error });
    throw error;
  }
}

export function monoSamples(decoded) {
  const mono = new Float32Array(decoded.length);
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    const samples = decoded.getChannelData(channel);
    for (let i = 0; i < mono.length; i++) mono[i] += samples[i] / decoded.numberOfChannels;
  }
  return mono.map(sample => Math.max(-1, Math.min(1, sample)));
}
