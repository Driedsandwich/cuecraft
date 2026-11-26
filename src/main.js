import catalog from '../data/categories.json' with { type: 'json' };
import roomManifest from '../data/room-manifest.json' with { type: 'json' };
import { MAX_AUDIO_BYTES, MAX_SECONDS, SAMPLE_RATE } from './audio.js';
import { decodeBrowserAudio, monoSamples, OGG_DECODE_ERROR } from './browser-audio.js';
import { downloadJson } from './download.js';
import { makeDrafts, templatesFor } from './drafts.js';
import { exportManifest, validateSoundFile } from './manifest.js';
import { mountRoom } from './room.js';

const element = id => document.getElementById(id);
const effect = element('effect');
const licensedEffect = element('licensed-effect');
const effectPreview = element('effect-preview');
const review = element('review-form');
const workspace = element('main');
const sidebar = workspace.querySelector('.sidebar');
const narrowLayout = window.matchMedia('(max-width: 760px)');
const reviewStatus = element('review-status');
const categorySelect = element('review-category');
const eventIdField = element('event-id');
const confirmedList = element('confirmed-cues');
const exportStatus = element('export-status');
const classificationStatus = element('classification-status');
const modelLoad = element('model-load');
const modelStatus = element('model-status');
const modelProgress = element('model-progress');
const retryModel = element('retry-model');
const requiredEvents = element('required-events');
const confirmedCues = new Map();
const templates = templatesFor(catalog);
const [roomCue] = roomManifest.cues;
const bundledSamples = [roomCue.sound_file, 'audio/rpg-audio/footstep09.mp3'].map(id => ({
  id,
  name: id.split('/').at(-1),
  preview: new URL(id, document.baseURI).href,
}));
const [sample] = bundledSamples;
const sounds = new Map(bundledSamples.map(sound => [sound.id, sound]));
const stateLabels = {
  confirmed: ['✓', 'Confirmed'],
  unconfirmed: ['○', 'Unconfirmed'],
  unknown: ['?', 'Unknown'],
  error: ['!', 'Unreadable'],
  failed: ['!', 'Classification failed'],
  missing: ['–', 'Missing cue'],
  loading: ['…', 'Classifying'],
};
const views = {
  playtest: ['room', 'Door knock playtest', 'Find the knocking door with and without sound.', 'Sound cue details'],
  sounds: ['sounds', 'Sounds', 'Classify game effects and confirm the cues they should trigger.', 'Sound cue details'],
  events: ['events', 'Events', 'Check which game events have a confirmed cue.', 'Cue coverage'],
};
const categoryName = id => id.replaceAll('_', ' ').replace(/^(ui\b|.)/, first => first.toUpperCase());
let currentView = 'playtest';
let selectedSound = sample;
let selectedCueEvent;
let pendingEvent = '';
let worker;
let busy = false;
let retryClassification;

function statusChip(state) {
  const [mark, label] = stateLabels[state];
  const chip = document.createElement('span');
  chip.className = 'status-chip ' + ({ missing: 'unknown', loading: 'unconfirmed', failed: 'error' }[state] ?? state);
  const icon = document.createElement('span');
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = mark;
  chip.append(icon, ' ' + label);
  return chip;
}

function projectEventIds() {
  return requiredEvents.value.split(/\r?\n/).map(id => id.trim()).filter(Boolean);
}

function assignmentsFor(sound) {
  return [...confirmedCues.values()].filter(cue => cue.sound_file === sound.id);
}

function stateOf(sound) {
  if (sound.error) return sound.error;
  if (sound.loading) return 'loading';
  if (sound.result?.category === 'unknown') return 'unknown';
  if (sound === sample || assignmentsFor(sound).length) return 'confirmed';
  return 'unconfirmed';
}

function rankingRows(entries) {
  return entries.map(entry => {
    const row = document.createElement('li');
    const score = document.createElement('span');
    score.textContent = 'similarity ' + entry.cosine_similarity.toFixed(3);
    row.append(categoryName(entry.category), ' ', score);
    return row;
  });
}

function renderDetails() {
  const sound = selectedSound;
  const entries = sound.result?.top3 ?? [];
  const cue = confirmedCues.get(selectedCueEvent) ?? assignmentsFor(sound)[0]
    ?? (sound === sample ? roomCue : undefined);
  const draft = review.hidden ? undefined : sound.drafts?.find(({ category }) => category === categorySelect.value);
  const display = draft ?? cue ?? sound.drafts?.[0];
  const name = element('selected-sound');
  name.textContent = sound.name;
  if (effectPreview.getAttribute('src') !== (sound.preview ?? null)) {
    if (sound.preview) effectPreview.src = sound.preview;
    else effectPreview.removeAttribute('src');
    effectPreview.load();
  }
  effectPreview.hidden = !sound.preview;
  element('ranking').replaceChildren(...rankingRows(entries));
  element('ranking-empty').textContent = sound.loading ? 'Running CLAP in your browser…'
    : sound.error ? 'No candidates available.' : 'Classify this sound to see its three candidates.';
  element('ranking-empty').hidden = entries.length > 0;
  element('selected-cue').textContent = display?.caption_short ?? '—';
  element('selected-icon').textContent = display?.icon ?? '—';
  element('selected-duration').textContent = display ? `${display.duration_ms / 1000} s` : '—';
  element('selected-state').replaceChildren(statusChip(draft ? 'unconfirmed' : stateOf(sound)));
  const sampleButton = element('classify-sample');
  sampleButton.hidden = !bundledSamples.includes(sound) || entries.length > 0;
  sampleButton.disabled = busy;
  element('review-again').hidden = !sound.drafts?.length || !review.hidden;
  element('review-again').disabled = busy;
  if (sample.result) {
    const result = document.createElement('ol');
    result.className = 'ranking';
    result.append(...rankingRows(sample.result.top3));
    const scoreLabel = document.createElement('p');
    scoreLabel.className = 'field-help';
    scoreLabel.textContent = 'CLAP cosine similarity';
    const note = document.createElement('p');
    note.className = 'confirm-note';
    note.textContent = 'AI suggests. You confirm.';
    element('room-candidates').replaceChildren(scoreLabel, result, note);
  }
}

function renderSoundList() {
  const rows = [...sounds.values()].map(sound => {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sound-entry';
    button.setAttribute('aria-pressed', String(sound === selectedSound));
    const name = document.createElement('span');
    name.className = 'sound-name mono';
    name.textContent = sound.name;
    if (sound === sample) {
      const source = document.createElement('small');
      source.textContent = 'Bundled playtest sample';
      name.append(source);
    }
    button.append(name, statusChip(stateOf(sound)));
    button.addEventListener('click', () => {
      if (selectedSound === sound) return;
      selectSound(sound);
      element('sound-list').querySelector('[aria-pressed="true"]')?.focus();
    });
    row.append(button);
    return row;
  });
  element('sound-list').replaceChildren(...rows);
}

function renderProject() {
  const required = [...new Set(projectEventIds())];
  const missing = required.filter(id => !confirmedCues.has(id)).length;
  const unknown = [...sounds.values()].filter(sound => sound !== sample && stateOf(sound) === 'unknown').length;
  const confirmed = confirmedCues.size;
  const gaps = `${missing} unassigned ${missing === 1 ? 'event' : 'events'}`;
  element('project-summary').textContent = `${confirmed} confirmed · ${missing} unassigned · ${unknown} unknown (your project)`;
  element('room-event-gaps').textContent = gaps;
  element('missing-count').textContent = gaps;
  element('events-coverage').textContent = `${required.length - missing} of ${required.length} required events covered`;
  element('event-options').replaceChildren(...required.map(id => new Option(id, id)));

  const ids = [...new Set([...required, ...confirmedCues.keys()])];
  element('events-empty').hidden = ids.length !== 0;
  element('event-rows').replaceChildren(...ids.map(id => {
    const cue = confirmedCues.get(id);
    const row = document.createElement('tr');
    const [idCell, cueCell, statusCell, actionCell] = Array.from({ length: 4 }, () => row.insertCell());
    const code = document.createElement('code');
    code.textContent = id;
    idCell.append(code);
    cueCell.textContent = cue?.caption_short ?? '—';
    if (cue) {
      const file = document.createElement('small');
      file.textContent = cue.sound_file;
      cueCell.append(file);
    }
    statusCell.append(statusChip(cue ? 'confirmed' : 'missing'));
    if (cue && !required.includes(id)) {
      const info = document.createElement('small');
      info.textContent = 'Outside required list';
      statusCell.append(info);
    }
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'button secondary';
    action.textContent = cue ? 'View' : 'Assign';
    action.setAttribute('aria-label', cue ? `View cue for ${id}` : `Assign cue for ${id}`);
    action.addEventListener('click', () => {
      if (cue) {
        selectSound(sounds.get(cue.sound_file), id);
      } else {
        pendingEvent = id;
        if (!review.hidden) {
          eventIdField.value = id;
          pendingEvent = '';
        } else if (selectedSound.drafts?.length) {
          openReview();
        }
      }
      const target = cue ? 'sounds' : review.hidden ? 'add-sound' : 'sounds';
      location.hash = target;
      if (!cue && !review.hidden) requestAnimationFrame(() => eventIdField.focus());
    });
    actionCell.append(action);
    return row;
  }));

  element('confirmed-panel').hidden = confirmed === 0;
  confirmedList.replaceChildren(...[...confirmedCues].map(([id, cue]) => {
    const row = document.createElement('li');
    const text = document.createElement('span');
    text.textContent = `${id} · ${cue.caption_short} · ${cue.sound_file}`;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'button secondary';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Remove cue for ${id}`);
    remove.addEventListener('click', () => {
      confirmedCues.delete(id);
      reviewStatus.textContent = `Removed cue for ${id}.`;
      exportStatus.textContent = '';
      renderProject();
      renderSoundList();
      renderDetails();
    });
    row.append(text, remove);
    return row;
  }));
}

function placeSidebar() {
  if (currentView === 'sounds' && narrowLayout.matches) {
    if (sidebar.nextElementSibling !== review) review.before(sidebar);
  } else if (sidebar.parentElement !== workspace) {
    workspace.append(sidebar);
  }
}

function showView() {
  const hash = location.hash.slice(1);
  if (hash === 'main') return;
  const view = hash === 'add-sound' || hash === 'authoring' ? 'sounds'
    : Object.hasOwn(views, hash) ? hash : 'playtest';
  const [section, title, description, detailsTitle] = views[view];
  for (const name of Object.keys(views)) {
    element(views[name][0]).hidden = name !== view;
    element(name + '-details').hidden = name !== view;
  }
  for (const link of document.querySelectorAll('[data-view]')) {
    if (link.dataset.view === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  element('view-title').textContent = title;
  element('view-description').textContent = description;
  element('detail-title').textContent = detailsTitle;
  if (view !== currentView) {
    exportStatus.textContent = '';
    window.scrollTo(0, 0);
  }
  currentView = view;
  placeSidebar();
  if (hash === 'add-sound') effect.focus({ preventScroll: true });
}

function showModelState(state, reason) {
  modelLoad.hidden = false;
  modelStatus.dataset.state = state;
  modelProgress.replaceChildren();
  modelProgress.hidden = true;
  retryModel.hidden = state !== 'error';
  modelStatus.textContent = {
    loading: 'Loading ONNX Runtime (~22 MB) from jsDelivr and model weights (~161 MB) from Hugging Face.',
    ready: 'Model ready.',
    error: `Model load failed. ${reason || 'Check your connection and retry.'}`,
  }[state];
}

function showModelProgress({ model, loaded }) {
  if (modelStatus.dataset.state !== 'loading') return;
  let row = modelProgress.querySelector(`[data-model="${model}"]`);
  if (!row) {
    row = document.createElement('li');
    row.dataset.model = model;
    modelProgress.append(row);
  }
  row.textContent = `${model === 'audio' ? 'Audio' : 'Text'} weights · ${loaded.toLocaleString('en-US')} bytes read`;
  modelProgress.hidden = false;
}

function classifyInWorker(audio) {
  return new Promise((resolve, reject) => {
    const resetWorker = () => {
      worker?.terminate();
      worker = undefined;
    };
    const startupFailed = message => {
      resetWorker();
      showModelState('error', message);
      reject(new Error(message));
    };
    try {
      worker ??= new Worker(new URL('./classification-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data: { result, error, model, progress } }) => {
        if (model) showModelState(model.state, model.reason);
        else if (progress) showModelProgress(progress);
        else if (error) {
          // ONNX Runtime can retain a failed initialization until the worker is restarted.
          if (modelStatus.dataset.state === 'error') resetWorker();
          reject(new Error(error));
        } else resolve(result);
      };
      worker.onerror = ({ message }) => startupFailed(message || 'The browser classifier worker could not start.');
      worker.postMessage({ audio, candidates: catalog }, [audio.buffer]);
    } catch (error) {
      startupFailed(error.message);
    }
  });
}

function fillDraft() {
  const draft = selectedSound.drafts.find(({ category }) => category === categorySelect.value);
  element('caption-short').value = draft.caption_short;
  element('caption-long').value = draft.caption_long;
  element('icon').value = draft.icon;
  element('duration').value = draft.duration_ms / 1000;
  element('direction-source').value = draft.direction_source;
  renderDetails();
}

function openReview() {
  const drafts = selectedSound.drafts;
  if (!drafts?.length) return;
  categorySelect.replaceChildren(...drafts.map(({ category }) => new Option(categoryName(category), category)));
  eventIdField.value = pendingEvent;
  pendingEvent = '';
  review.hidden = false;
  reviewStatus.textContent = '';
  fillDraft();
}

function selectSound(sound, eventId) {
  selectedSound = sound;
  selectedCueEvent = eventId;
  review.hidden = true;
  reviewStatus.textContent = '';
  if (!assignmentsFor(sound).length) openReview();
  renderSoundList();
  renderDetails();
}

async function classify(sound, readAudio) {
  if (busy) return;
  busy = true;
  sound.loading = true;
  delete sound.error;
  delete sound.result;
  delete sound.drafts;
  selectSound(sound);
  const controls = [effect, licensedEffect, element('classify'), element('classify-sample'), retryModel];
  for (const control of controls) control.disabled = true;
  classificationStatus.removeAttribute('data-state');
  classificationStatus.textContent = 'Preparing audio and running CLAP. The first run downloads the AI model and runtime.';
  let reading = true;
  try {
    const decoded = await decodeBrowserAudio(await readAudio(), SAMPLE_RATE);
    if (decoded.length > SAMPLE_RATE * MAX_SECONDS) throw new Error('Use a single effect up to 10 seconds long.');
    if (sound.file && !sound.preview) sound.preview = URL.createObjectURL(sound.file);
    reading = false;
    retryClassification = () => classify(sound, readAudio);
    sound.result = await classifyInWorker(monoSamples(decoded));
    ({ drafts: sound.drafts } = makeDrafts(sound.id, sound.result, templates));
    if (sound.result.category === 'unknown') {
      const { cosine_similarity: score } = sound.result.top3[0];
      classificationStatus.textContent = `Unknown · top similarity ${score.toFixed(3)} is below the threshold.`;
    } else {
      classificationStatus.textContent = `Top candidate: ${categoryName(sound.result.category)} · similarity ${sound.result.top3[0].cosine_similarity.toFixed(3)}.`;
      if (selectedSound === sound) openReview();
    }
  } catch (error) {
    sound.error = reading ? 'error' : 'failed';
    classificationStatus.dataset.state = 'error';
    const prefix = reading ? 'Classification failed. Could not read the audio.' : 'Classification failed.';
    classificationStatus.textContent = error.message === OGG_DECODE_ERROR
      ? OGG_DECODE_ERROR : `${prefix} ${error.message}`;
  } finally {
    sound.loading = false;
    busy = false;
    for (const control of controls) control.disabled = false;
    renderProject();
    renderSoundList();
    renderDetails();
  }
}

retryModel.addEventListener('click', () => retryClassification?.());

effect.addEventListener('change', () => {
  licensedEffect.checked = false;
  classificationStatus.textContent = '';
});
element('effect-form').addEventListener('submit', event => {
  event.preventDefault();
  const file = effect.files[0];
  if (!file || !licensedEffect.checked || busy) return;
  const previous = sounds.get(file.name);
  if (previous && assignmentsFor(previous).length) {
    classificationStatus.dataset.state = 'error';
    classificationStatus.textContent = 'This filename already has a confirmed cue. Use a distinct asset name or remove its assignments first.';
    return;
  }
  if (previous?.preview) URL.revokeObjectURL(previous.preview);
  const sound = { id: file.name, name: file.name, file };
  sounds.set(sound.id, sound);
  classify(sound, () => {
    validateSoundFile(file.name);
    if (file.size > MAX_AUDIO_BYTES) throw new Error('Use an audio file of up to 5 MiB.');
    return file.arrayBuffer();
  });
});

element('classify-sample').addEventListener('click', () => {
  const sound = selectedSound;
  classify(sound, async () => {
    const response = await fetch(sound.preview);
    if (!response.ok) throw new Error('The bundled sound could not be loaded.');
    return response.arrayBuffer();
  });
});
element('review-again').addEventListener('click', () => {
  openReview();
  categorySelect.focus();
});
categorySelect.addEventListener('change', fillDraft);
review.addEventListener('submit', event => {
  event.preventDefault();
  const draft = selectedSound.drafts?.find(({ category }) => category === categorySelect.value);
  if (!draft) return;
  const eventId = eventIdField.value.trim();
  if (confirmedCues.has(eventId)) {
    reviewStatus.textContent = `Remove the confirmed cue for ${eventId} before assigning another.`;
    return;
  }
  const cue = {
    ...draft,
    event_id: eventId,
    caption_short: element('caption-short').value.trim(),
    caption_long: element('caption-long').value.trim(),
    icon: element('icon').value.trim(),
    duration_ms: Math.round(Number(element('duration').value) * 1000),
    direction_source: element('direction-source').value,
    confirmed_by_author: true,
  };
  const check = exportManifest([cue], [eventId]);
  if (!check.valid) {
    reviewStatus.textContent = check.issues.map(({ message }) => message).join(' ');
    return;
  }

  confirmedCues.set(eventId, cue);
  selectedCueEvent = eventId;
  reviewStatus.textContent = `Confirmed cue for ${eventId}.`;
  exportStatus.textContent = '';
  review.hidden = true;
  renderProject();
  renderSoundList();
  renderDetails();
});

requiredEvents.addEventListener('input', () => {
  exportStatus.textContent = '';
  renderProject();
});
element('export-manifest').addEventListener('click', () => {
  const result = exportManifest([...confirmedCues.values()], projectEventIds());
  if (!result.valid) {
    exportStatus.dataset.state = 'error';
    exportStatus.textContent = result.issues.map(({ message }) => message).join(' ');
    return;
  }
  exportStatus.removeAttribute('data-state');
  downloadJson('cue-manifest.json', result.manifest);
  exportStatus.textContent = `Exported ${result.manifest.cues.length} confirmed cues.`;
});

for (const part of sample.name.split(/(?<=[_-])/)) {
  element('room-filename').append(part, document.createElement('wbr'));
}
element('room-sound-link').addEventListener('click', () => selectSound(sample));
narrowLayout.addEventListener('change', placeSidebar);
element('room-event').textContent = roomCue.event_id;
element('room-caption').textContent = roomCue.caption_long.replace('the {direction}', 'a');
element('room-icon').textContent = roomCue.icon;
element('room-duration').textContent = `${roomCue.duration_ms / 1000} s`;
window.addEventListener('hashchange', showView);
renderProject();
renderSoundList();
renderDetails();
showView();
mountRoom();
