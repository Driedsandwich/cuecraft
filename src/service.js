import { MAX_AUDIO_BYTES } from './audio.js';
import { classificationOptions, classifyAudio, validateCandidates } from './classifier.js';
import { makeDrafts, templatesFor } from './drafts.js';
import { validateManifest, validateSoundFile } from './manifest.js';
import { decodeNodeAudio } from './node-audio.js';

export class InputError extends Error {}

function audioBytes(base64) {
  if (typeof base64 !== 'string' || base64.length === 0
      || base64.length > Math.ceil(MAX_AUDIO_BYTES / 3) * 4
      || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new TypeError('Provide audio_base64 as standard padded base64 for a file up to 5 MiB.');
  }
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length > MAX_AUDIO_BYTES || bytes.toString('base64') !== base64) {
    throw new TypeError('The audio payload is invalid or exceeds 5 MiB.');
  }
  return bytes;
}

export async function cueDrafts(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new InputError('Provide a JSON object.');
  }
  const {
    audio_base64, sound_file, candidates, license_confirmed,
    min_confidence, metal_click_margin,
  } = input;

  let audio;
  let templates;
  let options;
  try {
    if (license_confirmed !== true) {
      throw new TypeError('Confirm that the clip is a permitted game effect with no voice or everyday recording.');
    }
    validateSoundFile(sound_file);
    validateCandidates(candidates);
    templates = templatesFor(candidates);
    options = classificationOptions({ minConfidence: min_confidence, metalClickMargin: metal_click_margin });
    const bytes = audioBytes(audio_base64);
    try {
      audio = await decodeNodeAudio(bytes);
    } catch (error) {
      throw new TypeError(error instanceof TypeError ? error.message : 'The audio file could not be decoded.');
    }
    if (!audio.every(sample => Number.isFinite(sample))) throw new TypeError('The audio contains invalid samples.');
    if (audio.every(sample => sample === 0)) throw new TypeError('The audio is silent.');
  } catch (error) {
    throw new InputError(error.message);
  }

  const result = await classifyAudio(audio, candidates, options);
  return makeDrafts(sound_file, result, templates);
}

export function checkCueManifest(input) {
  return validateManifest(input?.manifest, input?.required_event_ids);
}
