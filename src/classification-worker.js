import { env } from '@huggingface/transformers';
import { classifyAudio } from './classifier.js';

// Keep this version in sync with the onnxruntime-web resolved for Transformers.js in package-lock.json.
const ortDist = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0-dev.20250409-89f8206ba4/dist/';
env.backends.onnx.wasm.wasmPaths = {
  mjs: `${ortDist}ort-wasm-simd-threaded.jsep.mjs`,
  wasm: `${ortDist}ort-wasm-simd-threaded.jsep.wasm`,
};

self.onmessage = async ({ data: { audio, candidates, options } }) => {
  try {
    self.postMessage({ result: await classifyAudio(audio, candidates, options) });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
