export const MODES = ['sound', 'silent', 'visual'];
export const TRIAL_MS = 15_000;
export const MIN_KNOCK_MS = 1_000;
export const KNOCK_JITTER_MS = 1_500;

export const DOORS = [
  { id: 'left', x: -1 },
  { id: 'center', x: 0 },
  { id: 'right', x: 1 },
];

export function directionFromCoordinates(source, listener) {
  const delta = source.x - listener.x;
  if (delta < 0) return { word: 'left', marker: '←', pan: -0.85 };
  if (delta > 0) return { word: 'right', marker: '→', pan: 0.85 };
  return { word: 'center', marker: '↑', pan: 0 };
}

export function trialResult(trial, selectedDoor, finishedAt) {
  const cued = trial.cuedAt !== null;
  const cleared = cued && selectedDoor === trial.door.id;
  let outcome = 'correct';
  if (selectedDoor === null) outcome = 'timeout';
  else if (!cued) outcome = 'before_cue';
  else if (!cleared) outcome = 'wrong_door';
  return {
    mode: trial.mode,
    event_id: trial.eventId,
    expected_door: trial.door.id,
    selected_door: selectedDoor,
    cleared,
    missed: !cleared,
    outcome,
    elapsed_ms: Math.round(finishedAt - trial.startedAt),
    cue_at_ms: cued ? Math.round(trial.cuedAt - trial.startedAt) : null,
    response_ms: cued && selectedDoor !== null ? Math.round(finishedAt - trial.cuedAt) : null,
  };
}

export function trialLog(trials) {
  const byMode = Object.fromEntries(MODES.map(mode => [mode, {
    trials: 0, cleared: 0, missed: 0, wrong_door: 0, timeout: 0, before_cue: 0,
  }]));
  for (const result of trials) {
    const totals = byMode[result.mode];
    totals.trials++;
    if (result.cleared) totals.cleared++;
    if (result.missed) totals.missed++;
    if (result.outcome !== 'correct') totals[result.outcome]++;
  }
  return { version: 1, by_mode: byMode, trials };
}
