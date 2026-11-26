import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { downloadedJson, openBrowser } from './browser-helpers.js';

test('Chromium app classifies a real effect in its worker and exports only the reviewed cue',
  { timeout: 200_000 }, async t => {
    const { browser, context, page, origin } = await openBrowser(t);
    await context.route('**/cue-drafts', route => route.abort());
    const requestErrors = [];
    const workers = [];
    page.on('worker', worker => workers.push(worker.url()));
    page.on('pageerror', error => requestErrors.push(error.message));
    context.on('requestfailed', request => requestErrors.push(`${request.url()} ${request.failure()?.errorText}`));
    await page.goto(origin);

    await page.locator('#export-manifest').click();
    assert.match(await page.locator('#export-status').textContent(), /No cue is assigned to door.knock/);
    await page.getByRole('link', { name: 'Sounds', exact: true }).click();
    await page.locator('#effect').setInputFiles(fileURLToPath(
      new URL('../evaluation/audio/rpg-audio/footstep04.ogg', import.meta.url)));
    await page.locator('#licensed-effect').check();
    const started = performance.now();
    await page.locator('#classify').click();
    try {
      await page.waitForFunction(() =>
        /^(Top candidate:|Unknown|Classification failed)/.test(document.querySelector('#classification-status').textContent),
      null, { timeout: 150_000 });
    } catch (error) {
      throw new Error(`Browser classifier timed out. ${requestErrors.join(' | ')}`, { cause: error });
    }
    const status = await page.locator('#classification-status').textContent();
    const firstRunMs = Math.round(performance.now() - started);
    assert.match(status, /^Top candidate: Footsteps/, requestErrors.join(' | '));
    assert.equal(await page.locator('#ranking li').count(), 3);
    const audioDuration = await page.locator('#effect-preview').evaluate(audio => new Promise((resolve, reject) => {
      audio.addEventListener('loadedmetadata', () => resolve(audio.duration), { once: true });
      audio.addEventListener('error', () => reject(new Error('Could not preview the effect.')), { once: true });
      audio.load();
    }));
    assert.ok(audioDuration > 0 && audioDuration < 10);
    assert.ok(workers.some(url => url.includes('classification-worker')));
    assert.equal(await page.locator('#confirmed-cues li').count(), 0);
    await page.locator('#event-id').fill('actor.step');
    await page.locator('#caption-short').fill('Footstep');
    await page.locator('#review-form button').click();
    await page.getByRole('link', { name: 'Events', exact: true }).click();
    await page.locator('#required-events').fill('actor.step');
    const { name, value } = await downloadedJson(page, '#export-manifest');
    assert.equal(name, 'cue-manifest.json');
    assert.equal(value.cues.length, 1);
    assert.equal(value.cues[0].category, 'footsteps');
    assert.equal(value.cues[0].event_id, 'actor.step');
    assert.equal(value.cues[0].caption_short, 'Footstep');
    assert.equal(value.cues[0].confirmed_by_author, true);
    const evidence = {
      tested_at_utc: new Date().toISOString(),
      browser: `Chromium ${browser.version()}`,
      application: process.env.CUECRAFT_TEST_DEV === '1' ? 'vite_dev' : 'production_build',
      inference: 'CLAP in a browser worker via WASM, without an inference server',
      audio: 'evaluation/audio/rpg-audio/footstep04.ogg',
      first_run_ms: firstRunMs,
      ranking: await page.locator('#ranking li').allTextContents(),
      requests_failed: requestErrors,
      downloaded_manifest: value,
    };
    if (process.env.CUECRAFT_BROWSER_EVIDENCE) {
      await writeFile(process.env.CUECRAFT_BROWSER_EVIDENCE, JSON.stringify(evidence, null, 2) + '\n');
    }
    t.diagnostic(JSON.stringify(evidence));
  });

test('Chromium runs the same room in all modes and downloads a trial log', { timeout: 45_000 }, async t => {
  const { page, origin } = await openBrowser(t);
  await page.addInitScript(() => {
    // Reproduce a right-hand knock and a predictable onset across the modes.
    Math.random = () => 0.9;
    window.knockStarts = [];
    window.panners = [];
    const originalStart = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, ...args) {
      window.knockStarts.push({ when, duration: this.buffer?.duration });
      return originalStart.call(this, when, ...args);
    };
    const createStereoPanner = AudioContext.prototype.createStereoPanner;
    AudioContext.prototype.createStereoPanner = function (...args) {
      const node = createStereoPanner.call(this, ...args);
      window.panners.push(node);
      return node;
    };
  });

  await page.goto(origin + '/#room');
  const choose = door => page.locator(`[data-door="${door}"]`).click();
  const start = mode => page.locator(`input[name="mode"][value="${mode}"] + span`).click()
    .then(() => page.locator('#start-trial').click());
  const roomStatus = page.locator('#room-status');
  const shownCue = page.locator('#room-cue');

  await start('sound');
  await page.waitForFunction(() => window.knockStarts.length === 3);
  const audio = await page.evaluate(() => ({
    starts: window.knockStarts,
    pan: window.panners[0].pan.value,
  }));
  assert.ok(audio.starts.every(({ duration }) => duration > 0));
  assert.ok(Math.abs(audio.starts[2].when - audio.starts[0].when - 0.44) < 0.001);
  assert.ok(Math.abs(audio.pan - 0.85) < 0.001);
  assert.equal(await shownCue.textContent(), '');
  await page.waitForTimeout(500);
  await choose('right');
  assert.equal(await roomStatus.textContent(), 'Correct door.');

  await start('silent');
  await page.waitForTimeout(2700);
  assert.equal(await roomStatus.textContent(), 'Wait a few seconds, then choose a door.');
  assert.equal(await shownCue.textContent(), '');
  await choose('left');
  assert.equal(await roomStatus.textContent(), 'Wrong door.');

  await start('visual');
  await page.waitForFunction(() => document.querySelector('#room-cue').textContent.startsWith('→'));
  assert.equal(await shownCue.textContent(), '→ Three knocks at door C.');
  assert.equal(await page.locator('[data-door="right"]').getAttribute('data-cued'), '');
  await page.waitForFunction(() => document.querySelector('#room-cue').textContent === '');
  await choose('right');
  assert.equal(await roomStatus.textContent(), 'Correct door.');

  await start('silent');
  await page.waitForFunction(() => document.querySelector('#room-status').textContent === 'Time ran out.');
  assert.equal(await page.evaluate(() => window.knockStarts.length), 3);
  const { name, value } = await downloadedJson(page, '#export-trials');
  assert.equal(name, 'cuecraft-trials.json');
  assert.deepEqual(value.trials.map(trial => [trial.mode, trial.outcome]), [
    ['sound', 'correct'], ['silent', 'wrong_door'], ['visual', 'correct'], ['silent', 'timeout'],
  ]);
  assert.ok(value.trials.every(trial => trial.cue_at_ms >= 2000 && trial.cue_at_ms < 3500));
  assert.ok(value.trials[0].response_ms >= 400);
  assert.ok(value.trials[2].response_ms >= 2800);
  assert.equal(value.trials[3].response_ms, null);
  assert.ok(value.trials[3].elapsed_ms >= 14_990);
  assert.equal(value.by_mode.silent.missed, 2);
  assert.equal(value.by_mode.visual.cleared, 1);
  if (process.env.CUECRAFT_TRIAL_EVIDENCE) {
    await writeFile(process.env.CUECRAFT_TRIAL_EVIDENCE, JSON.stringify(value, null, 2) + '\n');
  }
  t.diagnostic(`Played three Web Audio knocks with pan ${audio.pan.toFixed(2)}. ${JSON.stringify(value.by_mode)}`);
});
