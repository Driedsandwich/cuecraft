import { OggVorbisDecoder } from '@wasm-audio-decoders/ogg-vorbis';
import { audioFormat, MAX_SECONDS, SAMPLE_RATE } from './audio.js';

function decodeWav(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let format;
  let audio;
  for (let offset = 12; offset + 8 <= view.byteLength;) {
    const id = String.fromCharCode(...bytes.subarray(offset, offset + 4));
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + size > view.byteLength) throw new TypeError('The WAV file is truncated.');
    if (id === 'fmt ' && size >= 16) {
      const tag = view.getUint16(start, true);
      format = {
        type: tag === 0xfffe && size >= 40 ? view.getUint16(start + 24, true) : tag,
        channels: view.getUint16(start + 2, true),
        sampleRate: view.getUint32(start + 4, true),
        stride: view.getUint16(start + 12, true),
        bits: view.getUint16(start + 14, true),
      };
    }
    if (id === 'data') audio = { start, size };
    offset = start + size + (size % 2);
  }
  if (!format || !audio) throw new TypeError('The WAV file is missing format or sample data.');

  const { type, channels, sampleRate, stride, bits } = format;
  const sampleBytes = bits / 8;
  if (channels < 1 || channels > 8 || sampleRate < 8000 || sampleRate > 192000
      || stride !== sampleBytes * channels || audio.size % stride !== 0) {
    throw new TypeError('The WAV file has an unsupported channel count, rate or frame size.');
  }

  const frames = audio.size / stride;
  checkLength(frames, sampleRate);
  let sampleAt;
  if (type === 3 && bits === 32) sampleAt = offset => view.getFloat32(offset, true);
  if (type === 1 && bits === 8) sampleAt = offset => (view.getUint8(offset) - 128) / 128;
  if (type === 1 && bits === 16) sampleAt = offset => view.getInt16(offset, true) / 32768;
  if (type === 1 && bits === 24) {
    sampleAt = offset => ((view.getUint16(offset, true) | (view.getInt8(offset + 2) << 16)) / 8388608);
  }
  if (type === 1 && bits === 32) sampleAt = offset => view.getInt32(offset, true) / 2147483648;
  if (!sampleAt) throw new TypeError('Use integer PCM or 32-bit float WAV audio.');

  const mono = new Float32Array(frames);
  for (let frame = 0; frame < frames; frame++) {
    const start = audio.start + frame * stride;
    let sample = 0;
    for (let channel = 0; channel < channels; channel++) {
      sample += sampleAt(start + channel * sampleBytes) / channels;
    }
    if (!Number.isFinite(sample)) throw new TypeError('The WAV file contains invalid samples.');
    mono[frame] = Math.max(-1, Math.min(1, sample));
  }
  return { mono, sampleRate };
}

function checkLength(frames, sampleRate) {
  if (!Number.isInteger(frames) || !Number.isFinite(sampleRate)
      || sampleRate < 8000 || sampleRate > 192000 || frames < 1 || frames > sampleRate * MAX_SECONDS) {
    throw new TypeError(`Use a single audio effect up to ${MAX_SECONDS} seconds long.`);
  }
}

async function decodeOgg(bytes) {
  const decoder = new OggVorbisDecoder();
  await decoder.ready;
  try {
    const { channelData, samplesDecoded, sampleRate, errors } = await decoder.decodeFile(bytes);
    if (errors.length || channelData.length === 0 || channelData.length > 8) {
      throw new TypeError('The Ogg Vorbis file could not be decoded.');
    }
    checkLength(samplesDecoded, sampleRate);
    const mono = new Float32Array(samplesDecoded);
    for (const channel of channelData) {
      for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / channelData.length;
    }
    return { mono: mono.map(sample => Math.max(-1, Math.min(1, sample))), sampleRate };
  } finally {
    decoder.free();
  }
}

// Linear interpolation for rates below 48 kHz. For higher rates, average the
// source interval first so that downsampling suppresses high frequencies.
function resample(mono, sourceRate) {
  if (sourceRate === SAMPLE_RATE) return mono;
  const ratio = sourceRate / SAMPLE_RATE;
  const result = new Float32Array(Math.max(1, Math.round(mono.length / ratio)));
  for (let i = 0; i < result.length; i++) {
    const start = i * ratio;
    const left = Math.floor(start);
    if (ratio < 1) {
      const fraction = start - left;
      result[i] = mono[left] * (1 - fraction) + mono[Math.min(left + 1, mono.length - 1)] * fraction;
      continue;
    }
    const end = Math.min(mono.length, start + ratio);
    let sum = 0;
    for (let index = left; index < end; index++) {
      const coverage = Math.min(end, index + 1) - Math.max(start, index);
      sum += mono[index] * coverage;
    }
    result[i] = sum / (end - start);
  }
  return result;
}

export async function decodeNodeAudio(bytes) {
  const { mono, sampleRate } = audioFormat(bytes) === 'wav'
    ? decodeWav(bytes)
    : await decodeOgg(bytes);
  return resample(mono, sampleRate);
}
