import {
  AutoProcessor,
  AutoTokenizer,
  ClapAudioModelWithProjection,
  ClapTextModelWithProjection,
  env,
} from '@huggingface/transformers';
import { MAX_SECONDS, SAMPLE_RATE } from './audio.js';

export const MODEL = 'Xenova/clap-htsat-unfused';
export const REVISION = 'c28f2883575e590e04d3146ff0713c2448d691ba';
export const DTYPE = 'q8';
export const DEFAULT_MIN_CONFIDENCE = 0.20;
export const MAX_CANDIDATES = 32;

const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
if (isNode) {
  env.allowLocalModels = Boolean(process.env.CUECRAFT_MODEL_DIR);
  if (env.allowLocalModels) {
    env.localModelPath = process.env.CUECRAFT_MODEL_DIR;
    env.allowRemoteModels = false;
  }
  if (process.env.CUECRAFT_CACHE_DIR) env.cacheDir = process.env.CUECRAFT_CACHE_DIR;
} else {
  env.allowLocalModels = false;
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;
}

let modelPromise;
function loadModels(onState, onProgress) {
  if (modelPromise) return modelPromise;
  onState?.('loading');
  const options = { revision: REVISION, progress_callback: onProgress };
  modelPromise = Promise.all([
    AutoProcessor.from_pretrained(MODEL, options),
    AutoTokenizer.from_pretrained(MODEL, options),
    ClapAudioModelWithProjection.from_pretrained(MODEL, { ...options, dtype: DTYPE }),
    ClapTextModelWithProjection.from_pretrained(MODEL, { ...options, dtype: DTYPE }),
  ]).then(models => {
    onState?.('ready');
    return models;
  }).catch(error => {
    modelPromise = undefined;
    if (isNode) throw error;
    const message = 'AI model files could not be loaded. Check your connection and try again.';
    onState?.('error', error.message);
    console.error(message, error);
    throw new Error(message, { cause: error });
  });
  return modelPromise;
}

export function validateCandidates(candidates) {
  if (!Array.isArray(candidates) || candidates.length < 3 || candidates.length > MAX_CANDIDATES) {
    throw new TypeError(`Provide 3–${MAX_CANDIDATES} candidate categories.`);
  }

  const categories = new Set();
  for (const candidate of candidates) {
    const { category, prompts } = candidate ?? {};
    if (typeof category !== 'string' || !/^[a-z][a-z0-9_]{0,63}$/.test(category)
        || category === 'unknown' || categories.has(category)) {
      throw new TypeError('Candidate categories must have unique lowercase IDs. The ID unknown is reserved.');
    }
    if (!Array.isArray(prompts) || prompts.length !== 3
        || ![...prompts].every(prompt => typeof prompt === 'string'
          && prompt.trim().length > 0 && prompt.length <= 300)
        || new Set(prompts.map(prompt => prompt.trim().toLowerCase())).size !== 3) {
      throw new TypeError(`Give ${category} three distinct prompts of up to 300 characters.`);
    }
    categories.add(category);
  }
}

function unit(vector) {
  const norm = Math.sqrt(dot(vector, vector));
  if (!Number.isFinite(norm) || norm === 0) throw new Error('CLAP returned an invalid embedding.');
  return vector.map(value => value / norm);
}

function dot(first, second) {
  let sum = 0;
  for (let i = 0; i < first.length; i++) sum += first[i] * second[i];
  return sum;
}

async function embedCandidates(tokenizer, textModel, candidates) {
  const text = candidates.flatMap(({ prompts }) => prompts);
  const { text_embeds: tensor } = await textModel(tokenizer(text, {
    padding: true, truncation: true, max_length: 77,
  }));
  try {
    const [, width] = tensor.dims;
    return candidates.map((_, index) => {
      const mean = new Float32Array(width);
      for (let prompt = 0; prompt < 3; prompt++) {
        const offset = (index * 3 + prompt) * width;
        const row = unit(tensor.data.subarray(offset, offset + width));
        for (let i = 0; i < width; i++) mean[i] += row[i] / 3;
      }
      return unit(mean);
    });
  } finally {
    tensor.dispose();
  }
}

// Only retain embeddings for the most recently used candidate set.
let candidateCache;
function candidateVectors(tokenizer, textModel, candidates) {
  const key = JSON.stringify(candidates.map(({ category, prompts }) => [category, prompts]));
  if (candidateCache?.key === key) return candidateCache.vectors;
  const vectors = embedCandidates(tokenizer, textModel, candidates).catch(error => {
    if (candidateCache?.vectors === vectors) candidateCache = undefined;
    throw error;
  });
  candidateCache = { key, vectors };
  return vectors;
}

export function classificationOptions({
  minConfidence = DEFAULT_MIN_CONFIDENCE,
  metalClickMargin = 0,
} = {}) {
  if (![minConfidence, metalClickMargin].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) {
    throw new TypeError('Thresholds must be numbers between 0 and 1.');
  }
  return { minConfidence, metalClickMargin };
}

/**
 * Stops a classification at the absolute confidence threshold. The optional
 * UI click / metal impact rule is the experiment used by the evaluator.
 */
export function decideClassification(top3, options) {
  const { minConfidence, metalClickMargin } = classificationOptions(options);
  const [first, second] = top3;
  let reason = null;
  if (first.confidence < minConfidence) {
    reason = 'below_min_confidence';
  } else if (metalClickMargin > 0
      && [first.category, second.category].includes('metal_impact')
      && [first.category, second.category].includes('ui_click')
      && first.cosine_similarity - second.cosine_similarity < metalClickMargin) {
    reason = 'ambiguous_metal_click';
  }
  return {
    category: reason ? 'unknown' : first.category,
    confidence: first.confidence,
    reason,
    top3,
  };
}

/**
 * Classify a short 48 kHz mono effect. Node and the browser call this same
 * function. Each candidate supplies a category ID and exactly three prompts.
 */
export async function classifyAudio(audio, candidates, options = {}, { onState, onProgress } = {}) {
  validateCandidates(candidates);
  const thresholds = classificationOptions(options);
  if (!(audio instanceof Float32Array) || audio.length === 0
      || audio.length > SAMPLE_RATE * MAX_SECONDS
      || !audio.every(sample => Number.isFinite(sample) && Math.abs(sample) <= 1)) {
    throw new TypeError(`Provide up to ${MAX_SECONDS} seconds of normalized 48 kHz mono Float32 audio.`);
  }
  if (audio.every(sample => sample === 0)) throw new TypeError('The audio is silent.');

  const [processor, tokenizer, audioModel, textModel] = await loadModels(onState, onProgress);
  const vectors = await candidateVectors(tokenizer, textModel, candidates);
  const inputs = await processor(audio);
  let audioVector;
  try {
    const { audio_embeds: tensor } = await audioModel(inputs);
    try {
      audioVector = unit(tensor.data);
    } finally {
      tensor.dispose();
    }
  } finally {
    for (const value of Object.values(inputs)) value.dispose?.();
  }

  const top3 = candidates.map(({ category }, index) => {
    const similarity = Math.max(-1, Math.min(1, dot(audioVector, vectors[index])));
    return { category, cosine_similarity: similarity, confidence: Math.max(0, similarity) };
  }).sort((a, b) => b.cosine_similarity - a.cosine_similarity).slice(0, 3);

  return decideClassification(top3, thresholds);
}
