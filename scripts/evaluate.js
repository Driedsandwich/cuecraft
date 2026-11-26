import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { availableParallelism, cpus } from 'node:os';
import { performance } from 'node:perf_hooks';
import { SAMPLE_RATE } from '../src/audio.js';
import { classifyAudio, decideClassification, DTYPE, MODEL, REVISION } from '../src/classifier.js';
import { decodeNodeAudio } from '../src/node-audio.js';

const evaluation = new URL('../evaluation/', import.meta.url);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const protocolBytes = await readFile(new URL('protocol.json', evaluation));
const protocolHash = digest(protocolBytes);
const hashFile = await readFile(new URL('protocol.sha256', evaluation), 'utf8');
assert.equal(protocolHash, hashFile.trim().split(/\s+/)[0], 'Frozen protocol digest mismatch');
const protocol = JSON.parse(protocolBytes);
assert.equal(protocol.model, MODEL);
assert.equal(protocol.model_revision, REVISION);
assert.equal(protocol.dtype, DTYPE);

const previousHashes = new Set(protocol.previous_39.map(item => item.sha256));
assert.equal(previousHashes.size, 39);
const classes = new Set(protocol.candidates.map(item => item.category));
const samples = new Map();
const sampleHashes = new Set();
for (const item of protocol.items) {
  assert.ok(classes.has(item.truth), item.truth);
  const bytes = await readFile(new URL(item.path, evaluation));
  const hash = digest(bytes);
  assert.equal(hash, item.sha256, item.path);
  assert.ok(!previousHashes.has(hash), `Prior evaluation overlap: ${item.path}`);
  assert.ok(!sampleHashes.has(hash), `Duplicate audio: ${item.path}`);
  samples.set(item.path, bytes);
  sampleHashes.add(hash);
}

const started = new Date().toISOString();
const loadingAt = performance.now();
const warmup = protocol.items[0];
await classifyAudio(await decodeNodeAudio(samples.get(warmup.path)), protocol.candidates, protocol.baseline);
const loadAndWarmupMs = performance.now() - loadingAt;

const predictions = [];
for (const { path, truth } of protocol.items) {
  const at = performance.now();
  const audio = await decodeNodeAudio(samples.get(path));
  const baseline = await classifyAudio(audio, protocol.candidates, protocol.baseline);
  const experiment = decideClassification(baseline.top3, protocol.metal_click_experiment);
  predictions.push({
    path, truth, duration_seconds: audio.length / SAMPLE_RATE, elapsed_ms: performance.now() - at,
    top3: baseline.top3,
    baseline: { category: baseline.category, reason: baseline.reason },
    metal_click_experiment: { category: experiment.category, reason: experiment.reason },
  });
}

function summarize(rows, mode) {
  const n = rows.length;
  const top1 = rows.filter(row => row.top3[0].category === row.truth).length;
  const top3 = rows.filter(row => row.top3.some(entry => entry.category === row.truth)).length;
  const unknown = rows.filter(row => row[mode].category === 'unknown').length;
  const acceptedCorrect = rows.filter(row => row[mode].category === row.truth).length;
  const metalAsClick = rows.filter(row => row.truth === 'metal_impact' && row[mode].category === 'ui_click').length;
  const clickAsMetal = rows.filter(row => row.truth === 'ui_click' && row[mode].category === 'metal_impact').length;
  return {
    n, top1, top3, unknown, accepted: n - unknown, accepted_correct: acceptedCorrect,
    top1_rate: top1 / n, top3_rate: top3 / n, unknown_rate: unknown / n,
    accepted_top1_rate: n === unknown ? null : acceptedCorrect / (n - unknown),
    accepted_metal_as_ui_click: metalAsClick, accepted_ui_click_as_metal: clickAsMetal,
  };
}

const result = {
  frozen_at: protocol.frozen_at,
  protocol_sha256: protocolHash,
  inference_started_utc: started,
  completed_utc: new Date().toISOString(),
  previous_39_sha256_overlap: 0,
  model: { id: MODEL, revision: REVISION, dtype: DTYPE },
  runtime: {
    node: process.version, platform: process.platform, arch: process.arch,
    cpu: cpus()[0]?.model, logical_parallelism: availableParallelism(),
  },
  load_and_warmup_ms: loadAndWarmupMs,
  mean_decode_and_classify_ms: predictions.reduce((sum, row) => sum + row.elapsed_ms, 0) / predictions.length,
  modes: Object.fromEntries(['baseline', 'metal_click_experiment'].map(mode => [mode, {
    options: protocol[mode],
    overall: summarize(predictions, mode),
    by_class: Object.fromEntries([...classes].filter(category =>
      predictions.some(row => row.truth === category)).map(category =>
      [category, summarize(predictions.filter(row => row.truth === category), mode)])),
  }])),
  predictions,
};

const target = process.argv[2] ?? new URL('results.json', evaluation);
await writeFile(target, JSON.stringify(result, null, 2) + '\n');
for (const [mode, { overall }] of Object.entries(result.modes)) {
  console.log(mode, overall);
}
console.log(`Mean decode + inference: ${result.mean_decode_and_classify_ms.toFixed(1)} ms`);
