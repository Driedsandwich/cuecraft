import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { downloadedJson, openBrowser } from './browser-helpers.js';

const sample = fileURLToPath(new URL('../evaluation/audio/rpg-audio/footstep04.ogg', import.meta.url));
const widths = [1440, 900, 390];

async function checkLayout(page) {
  const bounds = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
    title: document.querySelector('h1').getBoundingClientRect().toJSON(),
    sidebar: document.querySelector('.sidebar').getBoundingClientRect().toJSON(),
  }));
  assert.equal(bounds.content, bounds.viewport, 'The page fits the viewport without horizontal scrolling.');
  if (bounds.viewport >= 900) assert.ok(bounds.sidebar.left > bounds.title.right);
  else assert.ok(bounds.sidebar.top > bounds.title.bottom);
}

async function checkGrayscaleContrast(page) {
  const pairs = await page.evaluate(() => {
    const palette = getComputedStyle(document.documentElement);
    const luminance = name => {
      const hex = palette.getPropertyValue('--' + name).trim();
      if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error('Expected a six-digit palette value for ' + name);
      const channels = hex.slice(1).match(/../g);
      if (!channels.every(channel => channel === channels[0])) throw new Error('Expected a gray palette value for ' + name);
      const gray = Number.parseInt(channels[0], 16) / 255;
      return gray <= 0.04045 ? gray / 12.92 : ((gray + 0.055) / 1.055) ** 2.4;
    };
    return [
      ['text', 'background'], ['text-muted', 'background'], ['text', 'surface'], ['text-muted', 'surface'],
      ['text', 'surface-strong'], ['text-muted', 'surface-strong'], ['warning', 'surface-strong'],
      ['danger', 'surface-strong'], ['danger', 'surface'], ['on-accent', 'accent'],
      ['on-control', 'control-hover'], ['on-success', 'success'],
    ].map(([foreground, background]) => {
      const [dark, light] = [luminance(foreground), luminance(background)].sort((a, b) => a - b);
      return { foreground, background, ratio: (light + 0.05) / (dark + 0.05) };
    });
  });
  for (const { foreground, background, ratio } of pairs) {
    assert.ok(ratio >= 4.5, `${foreground} over ${background} has contrast ${ratio.toFixed(2)}:1`);
  }
  return Math.min(...pairs.map(({ ratio }) => ratio)).toFixed(2);
}

test('CueCraft authoring and three finished trials through the responsive UI', { timeout: 300_000 }, async t => {
  const { browser, context, page: first, origin } = await openBrowser(t, { base: '/cuecraft/' });
  const output = process.env.CUECRAFT_SCREENSHOTS;
  if (output) await mkdir(output, { recursive: true });

  const uploads = [];
  context.on('request', request => {
    if (request.method() !== 'GET' && request.method() !== 'HEAD') {
      uploads.push(`${request.method()} ${request.url()}`);
    }
  });

  await context.addInitScript(() => {
    // Fix the room’s random choice. All three modes still run their real timers.
    Math.random = () => 0.5;
  });

  for (const width of widths) {
    await t.test(`Viewport ${width} px`, { timeout: 150_000 }, async () => {
      const page = width === widths[0] ? first : await context.newPage();
      await page.setViewportSize({ width, height: 900 });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const screens = output && width !== 390;
      const capture = state => screens ? page.screenshot({
        path: join(output, `${width}-${state}.png`),
        fullPage: true,
        animations: 'disabled',
      }) : undefined;
      const nav = name => page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name, exact: true });
      const start = () => page.locator('#start-trial').click();
      const choose = name => page.getByRole('button', { name, exact: true }).click();

      try {
        await page.goto(origin + '/');
        await page.getByRole('heading', { name: 'Door knock playtest' }).waitFor();
        assert.equal(await page.locator('#trial-summary').textContent(), 'No playtest runs yet');
        assert.equal(await page.locator('#room-status').textContent(), 'Start: press Play muted');
        assert.equal(await page.locator('.privacy').textContent(), 'Runs in your browser. Sounds are not uploaded. No account, no cost.');
        const roomImage = await page.locator('.room-stage').evaluate(async stage => {
          const background = getComputedStyle(stage, '::before').backgroundImage;
          const url = background.match(/url\(["']?(.*?)["']?\)/)?.[1];
          if (!url) return false;
          return new Promise(resolve => {
            const image = new Image();
            image.onload = () => resolve(image.naturalWidth > 1000);
            image.onerror = () => resolve(false);
            image.src = url;
          });
        });
        assert.ok(roomImage, 'The built room image loads from the deployment subpath.');
        await checkLayout(page);
        await capture('01-start');
        if (width === widths[0]) {
          const palette = page.getByRole('group', { name: 'Palette:' });
          assert.equal(await palette.getByRole('button', { name: '1', exact: true }).getAttribute('aria-pressed'), 'true');
          await palette.getByRole('button', { name: '0 (grayscale)', exact: true }).click();
          assert.equal(new URL(page.url()).searchParams.get('palette'), '0');
          t.diagnostic(`Minimum original grayscale text contrast: ${await checkGrayscaleContrast(page)}:1`);
          await palette.getByRole('button', { name: '1', exact: true }).click();
        }

        await page.getByRole('link', { name: 'Add sound' }).click();
        await page.locator('#effect').setInputFiles(sample);
        await page.locator('#licensed-effect').check();
        await page.locator('#classify').click();
        await page.getByText('Running CLAP in your browser…', { exact: true }).waitFor();
        assert.ok(await page.locator('#classify').isDisabled());
        await capture('02-loading');

        await page.waitForFunction(() =>
          /^(Top candidate:|Unknown|Classification failed)/.test(document.querySelector('#classification-status').textContent),
        null, { timeout: 100_000 });
        assert.match(await page.locator('#classification-status').textContent(), /^Top candidate: Footsteps · similarity \d/);
        const candidates = await page.locator('#ranking li').allTextContents();
        assert.equal(candidates.length, 3);
        assert.ok(candidates.every(text => /similarity -?\d\.\d{3}$/.test(text)));
        assert.equal(await page.locator('.confirm-note:visible').textContent(), 'AI suggests. You confirm.');
        assert.equal(await page.locator('#selected-state').textContent(), '○ Unconfirmed');
        assert.ok(await page.locator('#review-form').isVisible());
        await checkLayout(page);
        if (width === 390) {
          const candidatesAboveReview = await page.evaluate(() =>
            document.querySelector('.candidate-panel').getBoundingClientRect().bottom
              < document.querySelector('#review-form').getBoundingClientRect().top);
          assert.ok(candidatesAboveReview, 'On a phone the ranking precedes the editor.');
        }
        await capture('03-ai-candidates');

        await page.locator('#event-id').fill('actor.step');
        await page.locator('#caption-short').fill('Footstep');
        await choose('Confirm and assign cue');
        assert.equal(await page.locator('#selected-state').textContent(), '✓ Confirmed');
        assert.ok(await page.locator('#review-form').isHidden());
        await capture('04-confirmed');

        await nav('Events').click();
        await page.locator('#required-events').fill('actor.step');
        const manifest = await downloadedJson(page, '#export-manifest');
        assert.equal(manifest.name, 'cue-manifest.json');
        assert.deepEqual(manifest.value.cues.map(cue => [cue.event_id, cue.caption_short, cue.confirmed_by_author]),
          [['actor.step', 'Footstep', true]]);
        await page.locator('#required-events').fill('actor.step\ndoor.knock\nobjective.complete');
        assert.equal(await page.locator('#events-coverage').textContent(), '1 of 3 required events covered');
        assert.equal(await page.locator('#event-rows .status-chip.unknown').count(), 2);
        await checkLayout(page);
        await capture('06-event-gaps');
        await choose('Export cue manifest');
        assert.match(await page.locator('#export-status').textContent(), /No cue is assigned to door.knock/);

        await choose('Assign cue for door.knock');
        assert.equal(await page.locator('#event-id').inputValue(), 'door.knock');
        assert.equal(await page.locator('#selected-state').textContent(), '○ Unconfirmed');
        await page.locator('#effect').setInputFiles({
          name: 'unreadable.wav', mimeType: 'audio/wav', buffer: Buffer.from('RIFF....WAVE'),
        });
        await page.locator('#licensed-effect').check();
        await page.locator('#classify').click();
        await page.getByText(/Could not read the audio/).waitFor();
        assert.equal(await page.locator('#selected-state').textContent(), '! Unreadable');
        assert.ok(await page.locator('#review-form').isHidden());
        await capture('05-unreadable-audio');

        await nav('Playtest').click();
        assert.equal(await page.locator('#trial-summary').textContent(), 'No playtest runs yet');
        await page.getByRole('link', { name: 'Classify the room sound' }).click();
        await choose('Classify sample');
        await page.getByText(/^Top candidate:.*· similarity/).waitFor({ timeout: 30_000 });
        await nav('Playtest').click();
        assert.equal(await page.locator('#room-candidates li').count(), 3);

        await page.locator('input[value=sound] + span').click();
        await start();
        if (width === 390) {
          await choose('Restart');
          assert.equal(await page.locator('#trial-summary').textContent(), 'No playtest runs yet');
        }
        await page.waitForFunction(() => document.querySelector('#time-left').textContent === '12 s');
        assert.equal(await page.locator('#room-cue').textContent(), '');
        await choose('Door B, center');
        assert.match(await page.locator('[data-result=sound]').textContent(), /Found the door in 1 of 1 run/);
        await capture('07-sound-on');

        await page.locator('input[value=silent] + span').click();
        await start();
        await page.waitForFunction(() => document.querySelector('#time-left').textContent === '12 s');
        assert.equal(await page.locator('#room-cue').textContent(), '');
        await choose('Door A, left');
        assert.match(await page.locator('[data-result=silent]').textContent(), /Missed the door in 1 of 1 run/);
        await capture('08-muted');

        await page.locator('input[value=visual] + span').click();
        await start();
        await page.getByText('↑ Three knocks at door B.', { exact: true }).waitFor();
        assert.ok(await page.getByRole('button', { name: 'Door B, center' }).evaluate(door => door.hasAttribute('data-cued')));
        await capture('09-muted-with-cues');
        await choose('Door B, center');
        assert.match(await page.locator('[data-result=visual]').textContent(), /Found the door in 1 of 1 run/);
        assert.equal(await page.locator('#trial-summary').textContent(), '3 completed playtest runs');
        await checkLayout(page);
        await capture('10-playtest-results');
        const log = await downloadedJson(page, '#export-trials');
        assert.equal(log.name, 'cuecraft-trials.json');
        assert.deepEqual(log.value.trials.map(trial => [trial.mode, trial.outcome]), [
          ['sound', 'correct'], ['silent', 'wrong_door'], ['visual', 'correct'],
        ]);
        assert.deepEqual(errors, []);
        assert.deepEqual(uploads, []);
      } finally {
        await page.close();
      }
    });
  }
  t.diagnostic(`Chromium ${browser.version()} with real CLAP inference served from /cuecraft/.`);
});
