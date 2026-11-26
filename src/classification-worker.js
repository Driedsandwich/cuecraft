import { env } from '@huggingface/transformers';
import { classifyAudio } from './classifier.js';

// Keep this version in sync with the onnxruntime-web resolved for Transformers.js in package-lock.json.
const ortDist = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0-dev.20250409-89f8206ba4/dist/';
env.backends.onnx.wasm.wasmPaths = {
  mjs: `${ortDist}ort-wasm-simd-threaded.jsep.mjs`,
  wasm: `${ortDist}ort-wasm-simd-threaded.jsep.wasm`,
};

self.onmessage = async ({ data: { audio, candidates, options } }) => {
  const nextReport = new Map();
  const onProgress = ({ status, file, loaded }) => {
    const model = /^onnx\/(audio|text)_model_quantized\.onnx$/.exec(file)?.[1];
    if (status !== 'progress' || !model || !Number.isFinite(loaded) || loaded < (nextReport.get(model) ?? 0)) return;
    nextReport.set(model, loaded + 1024 ** 2);
    self.postMessage({ progress: { model, loaded } });
  };
  try {
    const result = await classifyAudio(audio, candidates, options, {
      onState: (state, reason) => self.postMessage({ model: { state, reason } }),
      onProgress,
    });
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
