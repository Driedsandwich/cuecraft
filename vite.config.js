import { defaultClientConditions, defineConfig } from 'vite';
import { thirdPartyNotices } from './scripts/third-party-notices.js';

export default defineConfig(() => {
  const notices = thirdPartyNotices();
  return {
    base: './',
    plugins: [notices.build],
    // Use ONNX Runtime's entry point for externally hosted Wasm and its loader.
    resolve: { conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions] },
    // The dependency is only discovered after the worker starts without this.
    optimizeDeps: { include: ['@huggingface/transformers'] },
    worker: { format: 'es', plugins: () => [notices.worker()] },
  };
});
