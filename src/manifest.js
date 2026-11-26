import Ajv from 'ajv';
import schema from '../schema/cue-manifest.schema.json' with { type: 'json' };

const ajv = new Ajv({ allErrors: true, allowUnionTypes: true });
const schemaCheck = ajv.compile(schema);
const { event_id, sound_file } = schema.definitions.cue.properties;
const eventIdCheck = ajv.compile(event_id);
const soundFileCheck = ajv.compile(sound_file);

export function validateSoundFile(soundFile) {
  if (!soundFileCheck(soundFile)) {
    throw new TypeError('sound_file must be a relative asset path of up to 240 characters.');
  }
}

export function validateManifest(manifest, requiredEventIds) {
  const issues = [];
  const issue = (code, path, message) => issues.push({ code, path, message });

  if (!schemaCheck(manifest)) {
    for (const error of schemaCheck.errors) {
      // Return the more actionable issue below for unknown and unconfirmed cues.
      if (error.keyword === 'not' && error.instancePath.endsWith('/category')) continue;
      if (error.keyword === 'const' && error.instancePath.endsWith('/confirmed_by_author')) continue;
      issue('schema', error.instancePath || '/', (error.message ?? 'Invalid value'));
    }
  }

  const expected = new Set();
  if (!Array.isArray(requiredEventIds)) {
    issue('required_event_ids', '/required_event_ids', 'Provide the game’s event ID list.');
  } else {
    for (const [index, id] of requiredEventIds.entries()) {
      if (!eventIdCheck(id)) {
        issue('invalid_event_id', `/required_event_ids/${index}`, 'Invalid game event ID.');
      } else if (expected.has(id)) {
        issue('duplicate_required_event_id', `/required_event_ids/${index}`, `Repeated game event ID: ${id}.`);
      } else {
        expected.add(id);
      }
    }
  }

  const seen = new Set();
  const cues = Array.isArray(manifest?.cues) ? manifest.cues : [];
  for (const [index, cue] of cues.entries()) {
    if (!cue || typeof cue !== 'object' || Array.isArray(cue)) continue;
    const path = `/cues/${index}`;
    if (cue.confirmed_by_author !== true) {
      issue('unconfirmed', path + '/confirmed_by_author', 'The author must confirm this cue.');
    }
    if (cue.category === 'unknown') {
      issue('unknown_sound', path + '/category', 'An unknown sound cannot be exported.');
    }
    const id = cue.event_id;
    if (!eventIdCheck(id)) {
      issue('unassigned_event', path + '/event_id', 'Assign this cue to a game event.');
      continue;
    }
    if (seen.has(id)) issue('duplicate_event_id', path + '/event_id', `Multiple cues use ${id}.`);
    seen.add(id);
    if (Array.isArray(requiredEventIds) && !expected.has(id)) {
      issue('unexpected_event_id', path + '/event_id', `${id} is absent from the game's event list.`);
    }
  }
  for (const id of expected) {
    if (!seen.has(id)) issue('missing_event_assignment', '/cues', `No cue is assigned to ${id}.`);
  }

  return { valid: issues.length === 0, issues };
}

export function exportManifest(cues, requiredEventIds) {
  const manifest = { version: 1, cues };
  const result = validateManifest(manifest, requiredEventIds);
  return { ...result, manifest: result.valid ? manifest : null };
}
