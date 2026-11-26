import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import lockfile from '../package-lock.json' with { type: 'json' };
import { validateManifest } from '../src/manifest.js';
import { downloadedJson, openBrowser } from './browser-helpers.js';

const fixtureRoot = new URL('./fixtures/room-load/', import.meta.url);
const { _about, ...expectations } = JSON.parse(await readFile(new URL('EXPECTED.json', fixtureRoot), 'utf8'));
const bundledBytes = await readFile(new URL('../data/room-manifest.json', import.meta.url));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const clip = fileURLToPath(new URL('../evaluation/audio/rpg-audio/footstep04.ogg', import.meta.url));
const ortVersion = lockfile.packages['node_modules/onnxruntime-web'].version;
const ortLoader = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ortVersion}/dist/ort-wasm-simd-threaded.jsep.mjs`;
const logsDir = fileURLToPath(new URL('../logs/', import.meta.url));
const knockClip = fileURLToPath(new URL('../public/audio/impactWood_medium_001.mp3', import.meta.url));

async function classifyAndReview(page, { sound, category, eventId, fields = {} }, browserLabel) {
  try {
    if (sound === 'footstep09.mp3') {
      await page.getByRole('button', { name: /^footstep09\.mp3/ }).click();
      await page.getByRole('button', { name: 'Classify sample', exact: true }).click();
    } else {
      await page.locator('#effect').setInputFiles(sound);
      await page.locator('#licensed-effect').check();
      await page.getByRole('button', { name: 'Classify in browser', exact: true }).click();
    }
    await page.waitForFunction(() => /^(Top candidate:|Unknown|Classification failed)/
      .test(document.querySelector('#classification-status').textContent), null, { timeout: 180_000 });
  } catch (error) {
    const currentStatus = await page.locator('#classification-status').textContent().catch(() => '(status unavailable)');
    const rawTop3 = await page.locator('#ranking li').allTextContents().catch(() => []);
    return { failed: `${error.message}\nCurrent classification status: ${currentStatus}`, ranking: rawTop3 };
  }
  const status = await page.locator('#classification-status').textContent();
  const ranking = await page.locator('#ranking li').allTextContents();
  if (status.startsWith('Classification failed.')) {
    await writeFile(join(logsDir, `room-load-${browserLabel}-rankings.json`), JSON.stringify({
      browser: browserLabel, specimen: sound.split('/').at(-1), status, raw_top3: ranking,
    }, null, 2) + '\n');
    return { failed: status, ranking };
  }
  assert.equal(ranking.length, 3, `${sound} should show all three model candidates: ${ranking.join(' | ')}`);
  const categories = ranking.map(row => {
    const match = row.match(/^(.*?) similarity ([0-9.]+)$/);
    assert.ok(match, `Unexpected candidate row: ${row}`);
    return { category: match[1].toLowerCase().replaceAll(' ', '_'), score: Number(match[2]), row };
  });
  const evidencePath = join(logsDir, `room-load-${browserLabel}-rankings.json`);
  let evidence = { browser: browserLabel, specimens: {} };
  try { evidence = JSON.parse(await readFile(evidencePath, 'utf8')); } catch {}
  evidence.specimens[sound.split('/').at(-1)] = { status, top3: categories };
  await writeFile(evidencePath, JSON.stringify(evidence, null, 2) + '\n');
  const wanted = category === 'door_knock' ? 'door_knock' : 'footsteps';
  assert.ok(categories.some(candidate => candidate.category === wanted),
    `${sound} top 3 do not include ${wanted}: ${JSON.stringify(categories)}`);
  await page.locator('#review-form').waitFor();
  await page.locator('#review-category').selectOption(category);
  if (category === 'footsteps') assert.equal(await page.locator('#direction-source').inputValue(), 'none');
  await page.locator('#event-id').fill(eventId);
  for (const [key, value] of Object.entries(fields)) {
    if (key === '#direction-source') await page.locator(key).selectOption(value);
    else await page.locator(key).fill(value);
  }
  await page.getByRole('button', { name: 'Confirm and assign cue', exact: true }).click();
  await page.getByText(`Confirmed cue for ${eventId}.`, { exact: true }).waitFor();
  return { status, categories };
}

async function authorTwoCueManifest(page, origin, browserLabel) {
  const rankings = {};
  await page.goto(`${origin}/#events`);
  await page.locator('#required-events').fill('door.knock\nplayer.footsteps');
  await page.getByText('0 of 2 required events covered', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Sounds', exact: true }).click();
  const foot = await classifyAndReview(page, {
    sound: 'footstep09.mp3', category: 'footsteps', eventId: 'player.footsteps',
    fields: { '#icon': 'footsteps' },
  }, browserLabel);
  if (foot.failed) return { failed: foot.failed, rankings };
  rankings['footstep09.mp3'] = foot.categories;
  const knock = await classifyAndReview(page, {
    sound: knockClip, category: 'door_knock', eventId: 'door.knock',
    fields: {
      '#caption-short': 'Knocking',
      '#caption-long': 'Someone knocks at the {direction} door.',
      '#icon': 'knock',
      '#duration': '3',
      '#direction-source': 'game_coordinates',
    },
  }, browserLabel);
  if (knock.failed) return { failed: knock.failed, rankings };
  rankings['impactWood_medium_001.mp3'] = knock.categories;
  return { rankings, page };
}

async function loadManifest(page, file) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Load cue manifest', exact: true }).click();
  await (await chooser).setFiles(file);
}

async function selectVisualMode(page) {
  await page.locator('input[name="mode"][value="visual"] + span').click();
}

async function startVisualCue(page) {
  await page.getByRole('button', { name: 'Play with cues', exact: true }).click();
  await page.clock.runFor(2200); // Math.random() is 0.8, so the right-hand cue starts at 2200 ms.
  return page.locator('#room-cue');
}

test('Sounds to Events to Playtest uses the edited caption, icon and authored manifest bytes',
  { timeout: 200_000 }, async t => {
    const { page, origin } = await openBrowser(t);
    await page.addInitScript(() => {
      Math.random = () => 0.8;
      // Preserve provenance on HTTP hosts where SubtleCrypto is unavailable.
      Object.defineProperty(crypto, 'subtle', { value: undefined });
    });
    await page.goto(`${origin}/#sounds`);
    await page.getByRole('button', { name: /^footstep09\.mp3/ }).click();
    await page.getByRole('button', { name: 'Classify sample' }).click();
    await page.locator('#review-form').waitFor({ timeout: 150_000 });

    const short = 'Footfall warning';
    const long = 'A footfall comes from the {direction} door.';
    await page.locator('#event-id').fill('door.knock');
    await page.getByLabel('Short caption').fill(short);
    await page.getByLabel('Long caption').fill(long);
    await page.getByLabel('Icon name').fill('footsteps');
    await page.getByLabel('Display seconds').fill('2.7');
    await page.locator('#direction-source').selectOption('game_coordinates');
    await page.getByRole('button', { name: 'Confirm and assign cue' }).click();
    await page.getByText('Confirmed cue for door.knock.', { exact: true }).waitFor();
    await page.getByRole('link', { name: 'Events', exact: true }).click();
    const pendingDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export cue manifest' }).click();
    const exported = await pendingDownload;
    const buffer = await readFile(await exported.path());
    assert.equal(JSON.parse(buffer).cues[0].caption_long, long);

    await page.getByRole('link', { name: 'Playtest', exact: true }).click();
    await loadManifest(page, { name: exported.suggestedFilename(), mimeType: 'application/json', buffer });
    await page.getByText('Loaded cue-manifest.json · 0 unused cues', { exact: true }).waitFor();
    await page.clock.install();
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await selectVisualMode(page);
    const marker = await startVisualCue(page);
    assert.equal(await marker.locator('.room-cue-short').textContent(), short);
    assert.match(await marker.textContent(), /A footfall comes from the right door\./);
    assert.equal(await marker.locator('.room-cue-icon').textContent(), 'footsteps');
    assert.equal(await page.locator('[data-door="right"]').getAttribute('data-cued'), 'footsteps');

    // A manifest change takes effect on the next run, even if the current cue expires first.
    await page.getByRole('button', { name: 'Use bundled cues' }).click();
    assert.match(await page.locator('#manifest-source').textContent(), /^Loaded cue-manifest\.json/);
    await page.clock.runFor(2699);
    assert.ok(await marker.textContent());
    await page.clock.runFor(1);
    assert.equal(await marker.textContent(), '');
    await page.getByRole('button', { name: 'Door C, right' }).click();

    await page.getByText('Bundled cues', { exact: true }).waitFor();
    await startVisualCue(page);
    assert.equal(await marker.textContent(), '→ Three knocks at door C.');
    await page.getByRole('button', { name: 'Door C, right' }).click();
    const { value } = await downloadedJson(page, '#export-trials');
    assert.deepEqual(value.trials.map(({ manifest }) => manifest), [
      { source: 'loaded', sha256: sha256(buffer) },
      { source: 'bundled', sha256: sha256(bundledBytes) },
    ]);
    assert.equal(value.by_mode.visual.cleared, 2);
  });

test('Playtest obeys all eight fixed room-load expectations', { timeout: 60_000 }, async t => {
  assert.ok(_about.includes('validateManifest'));
  assert.equal(Object.keys(expectations).length, 8);
  assert.equal(Object.values(expectations).filter(expected => expected.accept).length, 3);
  const { page, origin } = await openBrowser(t);
  await page.addInitScript(() => { Math.random = () => 0.8; });
  const initial = new Date();
  await page.clock.install({ time: initial });
  await page.goto(origin);
  await page.clock.pauseAt(new Date(initial.getTime() + 60_000));
  await selectVisualMode(page);
  const source = page.locator('#manifest-source');
  const feedback = page.locator('#manifest-feedback');
  let previous;

  for (const [filename, expected] of Object.entries(expectations)) {
    await t.test(filename, async () => {
      const url = new URL(filename, fixtureRoot);
      const bytes = await readFile(url);
      await loadManifest(page, fileURLToPath(url));
      if (expected.accept) {
        const cue = JSON.parse(bytes).cues.find(({ event_id }) => event_id === 'door.knock');
        const unused = expected.unused_cues ?? 0;
        const label = `Loaded ${filename} · ${unused} unused ${unused === 1 ? 'cue' : 'cues'}`;
        await page.getByText(label, { exact: true }).waitFor();
        assert.equal(await feedback.textContent(), '');
        const visible = await startVisualCue(page);
        const short = expected.visual_caption_short ?? cue.caption_short;
        assert.equal(await visible.locator('.room-cue-short').textContent(), short);
        const text = await visible.textContent();
        assert.ok(text.includes(cue.caption_long.replaceAll('{direction}', 'right')));
        if (expected.visual_caption_long_contains) assert.ok(text.includes(expected.visual_caption_long_contains));
        if (expected.direction_placeholder_replaced) {
          assert.ok(text.includes('right'));
          assert.ok(!text.includes('{direction}'));
        }
        if (expected.rendered_as_text) assert.ok(text.includes(short));
        for (const tag of expected.no_injected_elements ?? []) assert.equal(await visible.locator(tag).count(), 0);
        assert.ok(await page.locator('[data-door="right"][data-cued] .knock-icon').isVisible());
        if (expected.duration_ms) {
          await page.clock.runFor(expected.duration_ms - 1);
          assert.equal(await visible.textContent(), text);
          await page.clock.runFor(1);
          assert.equal(await visible.textContent(), '');
        }
        await page.getByRole('button', { name: 'Door C, right' }).click();
        previous = { label, text, sha256: sha256(bytes) };
      } else {
        for (const code of expected.expected_issue_codes_include) {
          await feedback.locator('code').filter({ hasText: code }).waitFor();
        }
        const errorText = await feedback.textContent();
        assert.match(errorText, /^Could not load cue manifest\./);
        if (expected.issue_mentions) assert.ok(errorText.includes(expected.issue_mentions));
        if (expected.expected_issue_codes_include.includes('parse')) {
          assert.match(errorText, /parse · \S/);
        } else {
          for (const { code, message } of validateManifest(JSON.parse(bytes), ['door.knock']).issues) {
            if (code !== 'unexpected_event_id') assert.ok(errorText.includes(`${code} · ${message}`));
          }
        }
        if (expected.room_keeps_previous_manifest) {
          assert.equal(await source.textContent(), previous.label);
          const visible = await startVisualCue(page);
          assert.equal(await visible.textContent(), previous.text);
          await page.getByRole('button', { name: 'Door C, right' }).click();
        }
      }
      const { value } = await downloadedJson(page, '#export-trials');
      assert.deepEqual(value.trials.at(-1).manifest, { source: 'loaded', sha256: previous.sha256 });
    });
  }
});

test('a blocked runtime shows model loading and failure, then Retry loads and classifies',
  { timeout: 200_000 }, async t => {
    const { context, page, origin } = await openBrowser(t);
    const reachedCDN = Promise.withResolvers();
    const releaseCDN = Promise.withResolvers();
    const workerStarts = [];
    page.on('worker', worker => workerStarts.push(worker.url()));
    await page.route(ortLoader, async route => {
      reachedCDN.resolve();
      await releaseCDN.promise;
      await route.abort();
    });
    await page.goto(`${origin}/#sounds`);
    await page.locator('#effect').setInputFiles(clip);
    await page.locator('#licensed-effect').check();
    await page.getByRole('button', { name: 'Classify in browser' }).click();
    const model = page.locator('#model-status');
    const ranking = page.locator('#ranking li');
    const classification = page.locator('#classification-status');
    try {
      await page.locator('#model-status[data-state="loading"]').waitFor();
      assert.match(await model.textContent(), /ONNX Runtime \(~22 MB\) from jsDelivr.*~161 MB.*Hugging Face/);
      await reachedCDN.promise;
      const progress = await page.locator('#model-progress li').allTextContents();
      assert.ok(progress.length > 0);
      for (const text of progress) assert.match(text, /^(Audio|Text) weights · [\d,]+ bytes read$/);
      assert.equal(await ranking.count(), 0);
      assert.ok(await page.locator('#review-form').isHidden());
      assert.doesNotMatch(await classification.textContent(), /^(Top candidate:|Unknown)/);
    } finally {
      releaseCDN.resolve();
    }
    await page.locator('#model-status[data-state="error"]').waitFor();
    assert.match(await model.textContent(), /^Model load failed\. .+/);
    assert.match(await model.textContent(), /backend|dynamically imported module|fetch/i);
    assert.equal(await ranking.count(), 0);

    await page.unroute(ortLoader);
    const response = context.waitForEvent('response', { predicate: response => response.url() === ortLoader });
    const retry = page.getByRole('button', { name: 'Retry', exact: true });
    await retry.click();
    await page.locator('#model-status[data-state="loading"]').waitFor();
    assert.equal(await ranking.count(), 0);
    assert.equal((await response).status(), 200);
    await page.locator('#model-status[data-state="ready"]').waitFor();
    assert.equal(await model.textContent(), 'Model ready.');
    await page.getByText(/^Top candidate: Footsteps/).waitFor();
    assert.equal(await ranking.count(), 3);
    assert.equal(workerStarts.length, 2);
    assert.ok(await retry.isHidden());
  });

test('CueCraft authors two cues in Sounds, exports them, and loads the authored manifest in Playtest',
  { timeout: 900_000 }, async t => {
    await mkdir(logsDir, { recursive: true });
    const requestedEngine = process.env.CUECRAFT_TEST_WEBKIT === '1' ? 'webkit' : 'chromium';
    const { browser, page, origin } = await openBrowser(t);
    page.setDefaultTimeout(60_000);
    page.setDefaultNavigationTimeout(30_000);
    const browserErrors = [];
    page.on('pageerror', error => browserErrors.push(`pageerror: ${error.message}`));
    page.on('console', message => {
      if (message.type() === 'error') browserErrors.push(`console: ${message.text()}`);
    });
    page.on('requestfailed', request => browserErrors.push(
      `requestfailed: ${request.url()} ${request.failure()?.errorText ?? ''}`));
    await page.addInitScript(() => { Math.random = () => 0.8; });

    let authorPage = page;
    let authorOrigin = origin;
    let authorBrowser = requestedEngine;
    let authored = await authorTwoCueManifest(page, origin, requestedEngine);
    let webkitClassificationFallback = null;

    if (requestedEngine === 'webkit' && authored.failed) {
      webkitClassificationFallback = {
        browser: `WebKit ${browser.version()}`,
        raw_classification_output: authored.failed,
        raw_top3: authored.rankings,
        browser_errors: browserErrors,
      };
      await writeFile(join(logsDir, 'room-load-webkit-classification-failure.json'),
        JSON.stringify(webkitClassificationFallback, null, 2) + '\n');

      const chromiumRun = await openBrowser(t, { engine: 'chromium' });
      authorPage = chromiumRun.page;
      authorOrigin = chromiumRun.origin;
      authorBrowser = 'chromium';
      await authorPage.addInitScript(() => { Math.random = () => 0.8; });
      authored = await authorTwoCueManifest(authorPage, authorOrigin, 'chromium');
      assert.equal(authored.failed, undefined,
        `Chromium authoring failed after WebKit classification failure: ${authored.failed}`);
    } else {
      assert.equal(authored.failed, undefined,
        `${requestedEngine} classification failed: ${authored.failed}`);
    }

    const rankingEvidence = JSON.parse(await readFile(
      join(logsDir, `room-load-${authorBrowser}-rankings.json`), 'utf8'));
    await authorPage.getByRole('link', { name: 'Events', exact: true }).click();
    await authorPage.getByText('2 of 2 required events covered', { exact: true }).waitFor();
    const pendingDownload = authorPage.waitForEvent('download');
    await authorPage.getByRole('button', { name: 'Export cue manifest', exact: true }).click();
    const download = await pendingDownload;
    await authorPage.getByText('Exported 2 confirmed cues.', { exact: true }).waitFor();
    assert.equal(download.suggestedFilename(), 'cue-manifest.json');
    const manifestBytes = await readFile(await download.path());
    const manifest = JSON.parse(manifestBytes);
    assert.equal(manifest.cues.length, 2);
    const knockCue = manifest.cues.find(({ event_id }) => event_id === 'door.knock');
    const footstepCue = manifest.cues.find(({ event_id }) => event_id === 'player.footsteps');
    assert.ok(knockCue);
    assert.ok(footstepCue);
    assert.equal(knockCue.caption_short, 'Knocking');
    assert.equal(knockCue.caption_long, 'Someone knocks at the {direction} door.');
    assert.equal(knockCue.icon, 'knock');
    assert.equal(knockCue.duration_ms, 3000);
    assert.equal(knockCue.direction_source, 'game_coordinates');
    assert.equal(footstepCue.category, 'footsteps');
    assert.equal(footstepCue.icon, 'footsteps');
    assert.equal(footstepCue.direction_source, 'none');
    await writeFile(join(logsDir, `room-load-${authorBrowser}-exported-manifest.json`),
      JSON.stringify(manifest, null, 2) + '\n');

    // When WebKit cannot initialize browser inference, Chromium authors the bytes and WebKit still
    // exercises manifest import, visual cue rendering, door choice, and SHA-256 provenance.
    const playPage = requestedEngine === 'webkit' ? page : authorPage;
    const playOrigin = requestedEngine === 'webkit' ? origin : authorOrigin;
    await playPage.goto(`${playOrigin}/#room`);
    const chooser = playPage.waitForEvent('filechooser');
    await playPage.getByRole('button', { name: 'Load cue manifest', exact: true }).click();
    await (await chooser).setFiles({ name: 'cue-manifest.json', mimeType: 'application/json', buffer: manifestBytes });
    await playPage.getByText('Loaded cue-manifest.json · 1 unused cue', { exact: true }).waitFor();
    await playPage.clock.install();
    await playPage.clock.pauseAt(await playPage.evaluate(() => Date.now() + 1000));
    await selectVisualMode(playPage);
    await playPage.getByRole('button', { name: 'Play with cues', exact: true }).click();
    await playPage.clock.runFor(2200);
    const cue = playPage.locator('#room-cue');
    await playPage.locator('.room-cue-short').waitFor();
    assert.equal(await cue.locator('.room-cue-short').textContent(), 'Knocking');
    assert.match(await cue.textContent(), /→ Someone knocks at the right door\./);
    assert.doesNotMatch(await cue.textContent(), /\{direction\}/);
    assert.equal(await cue.locator('.room-cue-icon').count(), 0);
    assert.equal(await playPage.locator('[data-door="right"]').getAttribute('data-cued'), '');
    await playPage.getByRole('button', { name: 'Door C, right', exact: true }).click();
    await playPage.getByText('Correct door.', { exact: true }).waitFor();
    const { value: trialLogValue } = await downloadedJson(playPage, '#export-trials');
    assert.equal(trialLogValue.trials.length, 1);
    assert.deepEqual(trialLogValue.trials[0].manifest, {
      source: 'loaded', sha256: sha256(manifestBytes),
    });
    await writeFile(join(logsDir, `room-load-${requestedEngine}-roundtrip.json`), JSON.stringify({
      browser: `${requestedEngine === 'webkit' ? 'WebKit' : 'Chromium'} ${browser.version()}`,
      classification_browser: authorBrowser,
      webkit_classification_fallback: webkitClassificationFallback,
      top3: rankingEvidence.specimens,
      exported_manifest: manifest,
      exported_manifest_sha256: sha256(manifestBytes),
      trial_log: trialLogValue,
      browser_errors: browserErrors,
    }, null, 2) + '\n');
    t.diagnostic(`classification=${authorBrowser}; playtest=${requestedEngine}; top3 logged; SHA-256 ${sha256(manifestBytes)}`);
  });
