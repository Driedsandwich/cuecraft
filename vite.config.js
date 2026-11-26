import { defaultClientConditions, defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // Use ONNX Runtime's entry point for externally hosted Wasm and its loader.
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions] },
  // The dependency is only discovered after the worker starts without this.
  optimizeDeps: { include: ['@huggingface/transformers'] },
  worker: { format: 'es' },
});
