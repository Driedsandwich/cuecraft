import assert from 'node:assert/strict';
import test from 'node:test';
import roomManifest from '../data/room-manifest.json' with { type: 'json' };
import { decideClassification, validateCandidates } from '../src/classifier.js';
import { makeDrafts, templatesFor } from '../src/drafts.js';
import { exportManifest, validateManifest, validateSoundFile } from '../src/manifest.js';
import { decodeNodeAudio } from '../src/node-audio.js';
import { directionFromCoordinates, trialLog, trialResult } from '../src/room-logic.js';

const cue = roomManifest.cues[0];
const top3 = [
  { category: 'ui_click', cosine_similarity: 0.32, confidence: 0.32 },
  { category: 'metal_impact', cosine_similarity: 0.29, confidence: 0.29 },
  { category: 'door_movement', cosine_similarity: -0.3, confidence: 0 },
];

test('manifest validates the bundled cue and reports missing, unassigned, unconfirmed, unknown and duplicate cues', () => {
  assert.deepEqual(validateManifest(roomManifest, ['door.knock']), { valid: true, issues: [] });
  const result = exportManifest([
    { ...cue, event_id: '', category: 'unknown', confirmed_by_author: false },
    cue,
    cue,
  ], ['door.knock', 'door.close']);
  assert.equal(result.valid, false);
  assert.equal(result.manifest, null);
  for (const code of ['missing_event_assignment', 'unassigned_event', 'unconfirmed',
    'unknown_sound', 'duplicate_event_id']) {
    assert.ok(result.issues.some(issue => issue.code === code), code);
  }
  assert.ok(validateManifest(roomManifest, []).issues.some(issue => issue.code === 'unexpected_event_id'));
  assert.ok(validateManifest(roomManifest).issues.some(issue => issue.code === 'required_event_ids'));
  for (const invalid of ['../one.ogg', '/one.ogg', 'a//b', 'a/..', 'https://example.test/a.ogg', ' ', 'a/']) {
    assert.throws(() => validateSoundFile(invalid), TypeError);
  }
  assert.doesNotThrow(() => validateSoundFile('assets/ドア音 01.ogg'));
});

test('thresholds preserve the candidates but prevent drafts for unknown sounds', () => {
  assert.equal(decideClassification(top3).category, 'ui_click');
  assert.equal(decideClassification(top3, { minConfidence: 0.4 }).reason, 'below_min_confidence');
  const ambiguous = decideClassification(top3, { metalClickMargin: 0.05 });
  assert.equal(ambiguous.reason, 'ambiguous_metal_click');
  assert.equal(ambiguous.category, 'unknown');

  const candidates = top3.map(({ category }) => ({
    category, prompts: ['First description.', 'Another description.', 'A third description.'],
  }));
  validateCandidates(candidates);
  assert.throws(() => validateCandidates([{ ...candidates[0], prompts: ['x', ' X ', 'y'] }, ...candidates.slice(1)]));
  assert.throws(() => templatesFor([{ category: 'some_custom_effect' }]), /Invalid display template/);

  const templates = templatesFor(candidates);
  assert.equal(makeDrafts('effect.ogg', ambiguous, templates).drafts.length, 0);
  const known = makeDrafts('effect.ogg', decideClassification(top3), templates);
  assert.equal(known.drafts.length, 3);
  assert.equal(known.drafts[0].confirmed_by_author, false);
  assert.equal(known.drafts[0].event_id, null);
  assert.equal(known.drafts[0].duration_ms, 1000);
});

test('room derives direction from coordinates and records cleared and missed trials', () => {
  assert.deepEqual(directionFromCoordinates({ x: 4 }, { x: 3 }),
    { word: 'right', marker: '→', pan: 0.85 });
  assert.equal(directionFromCoordinates({ x: 4 }, { x: 4 }).word, 'center');
  assert.equal(directionFromCoordinates({ x: 4 }, { x: 5 }).word, 'left');

  const trial = { mode: 'visual', door: { id: 'right' }, eventId: 'door.knock', startedAt: 250, cuedAt: 1300 };
  const hit = trialResult(trial, 'right', 1450);
  assert.equal(hit.response_ms, 150);
  assert.equal(hit.elapsed_ms, 1200);
  assert.equal(hit.cleared, true);
  const wrong = trialResult({ ...trial, mode: 'sound' }, 'left', 1500);
  const timeout = trialResult({ ...trial, mode: 'silent' }, null, 15250);
  const early = trialResult({ ...trial, mode: 'silent', cuedAt: null }, 'right', 300);
  assert.equal(timeout.response_ms, null);
  assert.equal(early.cue_at_ms, null);
  assert.equal(early.cleared, false);
  const { by_mode } = trialLog([hit, wrong, timeout, early]);
  assert.equal(by_mode.visual.cleared, 1);
  assert.equal(by_mode.sound.wrong_door, 1);
  assert.equal(by_mode.silent.missed, 2);
  assert.equal(by_mode.silent.timeout, 1);
  assert.equal(by_mode.silent.before_cue, 1);
});

test('Node decodes PCM WAV, downmixes and resamples 24 kHz stereo', async () => {
  const wav = Buffer.alloc(52);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(44, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(24000, 24);
  wav.writeUInt32LE(96000, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(8, 40);
  wav.writeInt16LE(16384, 44);
  wav.writeInt16LE(16384, 46);
  wav.writeInt16LE(-16384, 48);
  wav.writeInt16LE(-16384, 50);
  assert.deepEqual([...await decodeNodeAudio(wav)], [0.5, 0, -0.5, -0.5]);
  await assert.rejects(() => decodeNodeAudio(wav.subarray(0, -1)), /truncated/);
});
