import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import categories from '../data/categories.json' with { type: 'json' };
import { classifyAudio } from '../src/classifier.js';
import { decodeNodeAudio } from '../src/node-audio.js';

test('Node classifies a real Kenney effect and stops at a high threshold', { timeout: 180_000 }, async t => {
  const bytes = await readFile(new URL('../evaluation/audio/rpg-audio/footstep04.ogg', import.meta.url));
  const samples = await decodeNodeAudio(bytes);
  const candidates = categories.filter(({ category }) => category !== 'door_knock');
  const result = await classifyAudio(samples, candidates);
  assert.equal(result.top3.length, 3);
  assert.ok(result.top3.some(entry => entry.category === 'footsteps'));
  assert.ok(result.top3.every(entry => Number.isFinite(entry.confidence)));
  assert.ok(result.top3.every((entry, i) => !i || entry.cosine_similarity <= result.top3[i - 1].cosine_similarity));
  const stopped = await classifyAudio(samples, candidates, { minConfidence: 1 });
  assert.equal(stopped.category, 'unknown');
  assert.equal(stopped.reason, 'below_min_confidence');
  t.diagnostic(JSON.stringify(result));
});
