import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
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
