import roomManifest from '../data/room-manifest.json' with { type: 'json' };
import { downloadJson } from './download.js';
import { validateManifest } from './manifest.js';
import { directionFromCoordinates, DOORS, KNOCK_JITTER_MS, MIN_KNOCK_MS, TRIAL_MS, trialLog, trialResult } from './room-logic.js';

const EVENT_ID = 'door.knock';
const PLAY_LABELS = { sound: 'Play with sound', silent: 'Play muted', visual: 'Play with cues' };
const LETTERS = { left: 'A', center: 'B', right: 'C' };

export function mountRoom() {
  const room = document.querySelector('#room');
  const modes = room.querySelector('#mode-controls');
  const start = room.querySelector('#start-trial');
  const startLabel = room.querySelector('#start-label');
  const restart = room.querySelector('#restart-trial');
  const doors = new Map([...room.querySelectorAll('[data-door]')].map(button => [button.dataset.door, button]));
  const cueOutput = room.querySelector('#room-cue');
  const status = room.querySelector('#room-status');
  const timeLeft = room.querySelector('#time-left');
  const summary = room.querySelector('#trial-summary');
  const resultRows = [...room.querySelectorAll('[data-result]')];
  const exportTrials = room.querySelector('#export-trials');

  const validated = validateManifest(roomManifest, [EVENT_ID]);
  if (!validated.valid) {
    start.disabled = true;
    modes.disabled = true;
    status.textContent = validated.issues.map(({ message }) => message).join(' ');
    return;
  }

  const [cue] = roomManifest.cues;
  const trials = [];
  const listener = { x: 0 };
  let active;
  let context;
  let knockBuffer;

  async function prepareSound() {
    context ??= new AudioContext();
    await context.resume();
    if (!knockBuffer) {
      const asset = cue.sound_file.split('/').map(encodeURIComponent).join('/');
      const response = await fetch(new URL(asset, document.baseURI));
      if (!response.ok) throw new Error('Could not load the knock effect.');
      knockBuffer = await context.decodeAudioData(await response.arrayBuffer());
    }
  }

  function playKnocks(pan) {
    const location = context.createStereoPanner();
    location.pan.value = pan;
    location.connect(context.destination);
    const firstAt = context.currentTime;
    for (let i = 0; i < 3; i++) {
      const source = context.createBufferSource();
      source.buffer = knockBuffer;
      source.connect(location);
      source.start(firstAt + i * 0.22);
      if (i === 2) source.onended = () => location.disconnect();
    }
    return location;
  }

  function clearCue() {
    cueOutput.textContent = '';
    for (const button of doors.values()) delete button.dataset.cued;
  }

  function showCue(trial) {
    const now = performance.now();
    if (active !== trial || now - trial.startedAt >= TRIAL_MS) return;
    trial.cuedAt = now;
    const direction = directionFromCoordinates(trial.door, listener);
    if (trial.mode === 'sound') trial.panner = playKnocks(direction.pan);
    if (trial.mode === 'visual') {
      const directional = cue.direction_source === 'game_coordinates';
      const display = cue.caption_long.replaceAll('{direction}', directional ? direction.word : '');
      const caption = directional ? display.replace(`the ${direction.word} door`, `door ${LETTERS[trial.door.id]}`) : display;
      if (directional) doors.get(trial.door.id).dataset.cued = '';
      cueOutput.textContent = directional ? `${direction.marker} ${caption}` : caption;
      trial.hideCue = setTimeout(clearCue, cue.duration_ms);
    }
  }

  function stopTrial() {
    const trial = active;
    active = undefined;
    if (trial) {
      clearTimeout(trial.timeout);
      clearTimeout(trial.cueTimer);
      trial.panner?.disconnect();
      clearTimeout(trial.hideCue);
      clearInterval(trial.clock);
    }
    clearCue();
    for (const button of doors.values()) button.disabled = true;
    return trial;
  }

  function renderResults() {
    const { by_mode: byMode } = trialLog(trials);
    summary.textContent = `${trials.length} completed playtest ${trials.length === 1 ? 'run' : 'runs'}`;
    summary.toggleAttribute('data-completed', trials.length > 0);
    for (const row of resultRows) {
      const { trials: total, cleared, missed } = byMode[row.dataset.result];
      if (!total) {
        if (!row.querySelector('p')) {
          const empty = document.createElement('p');
          empty.dataset.outcome = 'unrun';
          empty.textContent = 'No runs yet';
          row.append(empty);
        }
        continue;
      }
      const counts = [['Found', cleared], ['Missed', missed]].map(([verb, count]) => {
        const line = document.createElement('p');
        line.dataset.outcome = verb.toLowerCase();
        const ratio = document.createElement('strong');
        ratio.textContent = `${count} of ${total}`;
        line.append(`${verb} the door in `, ratio, ` ${total === 1 ? 'run' : 'runs'}`);
        return line;
      });
      row.replaceChildren(row.querySelector('h3'), ...counts);
    }
  }

  function finish(selectedDoor, now) {
    const trial = stopTrial();
    const result = trialResult(trial, selectedDoor, now);
    trials.push(result);
    if (selectedDoor) doors.get(selectedDoor).dataset.picked = result.cleared ? 'correct' : 'wrong';
    status.textContent = {
      correct: 'Correct door.',
      timeout: 'Time ran out.',
      wrong_door: 'Wrong door.',
      before_cue: 'Door selected before the knock.',
    }[result.outcome];
    timeLeft.textContent = `${Math.max(0, Math.ceil((TRIAL_MS - result.elapsed_ms) / 1000))} s`;
    renderResults();
    modes.disabled = false;
    start.disabled = false;
    exportTrials.disabled = false;
  }

  function selectedMode() {
    return modes.querySelector(':checked').value;
  }

  async function startTrial() {
    // Restart discards an unfinished attempt. Only a choice or timeout counts.
    stopTrial();
    for (const button of doors.values()) delete button.dataset.picked;
    start.disabled = true;
    restart.disabled = true;
    modes.disabled = true;
    const mode = selectedMode();
    try {
      if (mode === 'sound') {
        status.textContent = 'Loading knock effect.';
        await prepareSound();
      }
    } catch (error) {
      status.textContent = error.message;
      start.disabled = false;
      restart.disabled = false;
      modes.disabled = false;
      return;
    }

    const trial = {
      mode,
      door: DOORS[Math.floor(Math.random() * DOORS.length)],
      eventId: cue.event_id,
      startedAt: performance.now(),
      cuedAt: null,
    };
    active = trial;
    for (const button of doors.values()) button.disabled = false;
    restart.disabled = false;
    status.textContent = mode === 'silent' ? 'Wait a few seconds, then choose a door.'
      : mode === 'visual' ? 'Watch for the cue, then choose a door.' : 'Listen for the knock, then choose a door.';
    timeLeft.textContent = '15 s';
    const cueDelay = MIN_KNOCK_MS + Math.floor(Math.random() * KNOCK_JITTER_MS);
    trial.cueTimer = setTimeout(() => showCue(trial), cueDelay);
    trial.clock = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((TRIAL_MS - (performance.now() - trial.startedAt)) / 1000));
      timeLeft.textContent = `${seconds} s`;
    }, 200);
    trial.timeout = setTimeout(() => finish(null, performance.now()), TRIAL_MS);
  }

  modes.addEventListener('change', () => {
    const label = PLAY_LABELS[selectedMode()];
    startLabel.textContent = label;
    status.textContent = `Start: press ${label}`;
    timeLeft.textContent = '15 s';
    for (const button of doors.values()) delete button.dataset.picked;
  });
  start.addEventListener('click', startTrial);
  restart.addEventListener('click', startTrial);
  for (const [door, button] of doors) {
    button.addEventListener('click', () => {
      if (!active) return;
      const now = performance.now();
      const beforeDeadline = now - active.startedAt < TRIAL_MS;
      finish(beforeDeadline ? door : null, now);
    });
  }

  exportTrials.addEventListener('click', () => downloadJson('cuecraft-trials.json', trialLog(trials)));
}
