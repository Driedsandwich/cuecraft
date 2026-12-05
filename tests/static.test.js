import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';
import lockfile from '../package-lock.json' with { type: 'json' };
import roomManifest from '../data/room-manifest.json' with { type: 'json' };
import { downloadedJson } from './browser-helpers.js';

const mount = '/a/b/c/';
const sample = fileURLToPath(new URL('../evaluation/audio/rpg-audio/footstep04.ogg', import.meta.url));
const roomAudio = roomManifest.cues[0].sound_file;
const roomClip = fileURLToPath(new URL('../dist/' + roomAudio, import.meta.url));
const demoAudio = 'audio/rpg-audio/footstep09.mp3';
const ortVersion = lockfile.packages['node_modules/onnxruntime-web'].version;
const ortBase = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ortVersion}/dist/ort-wasm-simd-threaded.jsep`;
const failedStatus = 'Classification failed. AI model files could not be loaded. Check your connection and try again.';

async function serveDist(t) {
  const root = await mkdtemp(join(tmpdir(), 'cuecraft-static-'));
  const dist = fileURLToPath(new URL('../dist/', import.meta.url));
  let server;
  t.after(async () => {
    if (server && server.exitCode === null && server.signalCode === null) {
      const stopped = once(server, 'close');
      server.kill();
      await stopped;
    }
    await rm(root, { recursive: true, force: true });
  });

  const files = await Promise.all((await readdir(dist, { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile()).map(async entry => {
      const path = join(entry.parentPath, entry.name);
      return { path: relative(dist, path), bytes: (await stat(path)).size };
    }));
  files.sort((a, b) => b.bytes - a.bytes);
  assert.match(roomAudio, /\.mp3$/);
  assert.ok(files.some(file => file.path === roomAudio));
  for (const file of files) {
    assert.ok(file.bytes <= 8 * 1024 ** 2, `${file.path}: ${file.bytes} bytes`);
    assert.doesNotMatch(file.path, /\.(?:ogg|oga|wasm|mjs)$/i);
  }

  await cp(dist, join(root, mount), { recursive: true });
  server = spawn('python3', ['-u', '-m', 'http.server', '--bind', '127.0.0.1', '--directory', root, '0']);
  const port = await new Promise((resolve, reject) => {
    let output = '';
    server.stdout.on('data', chunk => {
      output += chunk;
      const match = /Serving HTTP on 127\.0\.0\.1 port (\d+)/.exec(output);
      if (match) resolve(match[1]);
    });
    server.stderr.on('data', chunk => { output += chunk; });
    server.once('error', reject);
    server.once('exit', code => reject(new Error(`Python HTTP server exited (${code}). ${output}`)));
  });
  return { url: `http://127.0.0.1:${port}${mount}index.html`, files };
}

async function selectClip(page, clip = sample) {
  await page.getByRole('link', { name: 'Add sound' }).click();
  await page.locator('#effect').setInputFiles(clip);
  await page.locator('#licensed-effect').check();
}

async function classify(page) {
  await page.locator('#classify').click();
  await page.waitForFunction(() => /^(Top candidate:|Unknown|Classification failed)/
    .test(document.querySelector('#classification-status').textContent), null, { timeout: 150_000 });
  return page.locator('#classification-status').textContent();
}

async function verifyPlaytest(page, url) {
  await page.addInitScript(() => {
    Math.random = () => 0.5;
    window.knocks = { started: 0, ended: 0 };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const signal = this.buffer?.getChannelData(0);
      const audible = this.context.state === 'running' && signal?.some(sample => Math.abs(sample) > 0.001);
      const result = start.apply(this, args);
      if (audible) {
        window.knocks.started++;
        this.addEventListener('ended', () => window.knocks.ended++, { once: true });
      }
      return result;
    };
  });
  await page.goto(url + '?palette=2');
  assert.equal(await page.title(), 'CueCraft');
  await page.getByRole('heading', { name: 'Door knock playtest' }).waitFor();
  assert.equal(await page.locator('#trial-summary').textContent(), 'No playtest runs yet');
  assert.equal(await page.locator('#project-summary').textContent(), '0 confirmed · 1 unassigned · 0 unknown (your project)');
  assert.equal(await page.locator('#room-event-gaps').textContent(), '1 unassigned event');
  assert.match(await page.locator('#playtest-details').textContent(), /Confirmed/);
  assert.equal(await page.locator('#room-filename').textContent(), roomAudio.split('/').at(-1));
  const root = page.locator('html');
  assert.equal(await root.getAttribute('data-palette'), '1');
  assert.equal(await page.locator('#palette-switcher').count(), 0);
  const palettes = await root.evaluate(element => {
    const style = getComputedStyle(element);
    return Object.fromEntries(['background', 'surface', 'surface-strong', 'border', 'text', 'text-muted', 'accent', 'on-accent', 'success', 'on-success', 'danger', 'on-danger', 'warning', 'on-warning', 'focus', 'decision-1', 'decision-2', 'decision-3', 'control', 'control-hover', 'on-control', 'result-strong', 'on-result-strong', 'room-ink', 'room-line', 'cue-keyline']
      .map(name => [name, style.getPropertyValue('--' + name).trim()]));
  });
  assert.deepEqual(palettes, { background: '#F4F4F4', surface: '#E9E9E9', 'surface-strong': '#D8D8D8', border: '#A3A3A3', text: '#222222', 'text-muted': '#4B4B4B', accent: '#FFC757', 'on-accent': '#261803', success: '#2D583A', 'on-success': '#FFFFFF', danger: '#8D3028', 'on-danger': '#FFFFFF', warning: '#525521', 'on-warning': '#FFFFFF', focus: '#645A4B', 'decision-1': '#0E2A57', 'decision-2': '#724B86', 'decision-3': '#74716A', control: '#39342B', 'control-hover': '#51483A', 'on-control': '#FCFCFC', 'result-strong': '#201D19', 'on-result-strong': '#FCFCFC', 'room-ink': '#151515', 'room-line': '#FFFFFF', 'cue-keyline': '#151515' });

  for (const [mode, choice] of [['sound', 'center'], ['silent', 'left'], ['visual', 'center']]) {
    await page.locator(`input[name="mode"][value="${mode}"] + span`).click();
    await page.locator('#start-trial').click();
    if (mode === 'visual') {
      await page.getByText('↑ Three knocks at door B.', { exact: true }).waitFor();
      assert.equal(await page.locator('[data-door=center]').getAttribute('data-cued'), '');
    } else {
      await page.getByText('12 s', { exact: true }).waitFor();
      assert.equal(await page.locator('#room-cue').textContent(), '');
    }
    if (mode === 'sound') {
      await page.waitForFunction(() => window.knocks.ended === 3, null, { timeout: 10_000 });
    }
    await page.locator(`[data-door="${choice}"]`).click();
  }
  const { value: { trials } } = await downloadedJson(page, '#export-trials');
  assert.deepEqual(trials.map(({ mode, outcome }) => [mode, outcome]), [
    ['sound', 'correct'], ['silent', 'wrong_door'], ['visual', 'correct'],
  ]);
  const knocks = await page.evaluate(() => window.knocks);
  assert.deepEqual(knocks, { started: 3, ended: 3 });
  return { palettes, trials, knocks };
}

test('the static build plays and classifies from a deep path and recovers from a CDN failure',
  { timeout: 360_000 }, async t => {
    const { url, files } = await serveDist(t);
    const browser = await chromium.launch({ executablePath: process.env.CUECRAFT_CHROMIUM || undefined });
    t.after(() => browser.close());
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    const responses = [];
    const uploads = [];
    const errors = [];
    context.on('request', request => {
      if (!['GET', 'HEAD'].includes(request.method()) || request.postData()) uploads.push(request.method());
    });
    context.on('response', response => {
      const address = new URL(response.url());
      if (!['http:', 'https:'].includes(address.protocol)) return;
      // Exclude the expiring signed query strings on model download redirects.
      responses.push({ url: address.origin + address.pathname, status: response.status() });
    });
    page.on('pageerror', error => errors.push(error.message));
    const { palettes, trials, knocks } = await verifyPlaytest(page, url);

    await selectClip(page);
    assert.match(await classify(page), /^Top candidate: Footsteps/);
    const ranking = await page.locator('#ranking li').allTextContents();
    assert.equal(ranking.length, 3);

    await page.getByRole('button', { name: /^footstep09\.mp3/ }).click();
    const preview = page.locator('#effect-preview');
    assert.equal(new URL(await preview.getAttribute('src')).pathname, mount + demoAudio);
    const previewDuration = await preview.evaluate(async audio => {
      await audio.play();
      return audio.duration;
    });
    assert.ok(previewDuration > 0 && previewDuration <= 10);
    await page.getByRole('button', { name: 'Classify sample' }).click();
    await page.getByText(/^Top candidate: Footsteps/).waitFor();
    const demoRanking = await page.locator('#ranking li').allTextContents();
    assert.equal(demoRanking.length, 3);
    const [first, second] = demoRanking.map(row => Number(row.split('similarity ').at(-1)));
    assert.ok(first - second >= 0.05, demoRanking.join(' | '));
    assert.ok(files.some(file => file.path === 'audio/rpg-audio/License.txt'));

    for (const extension of ['mjs', 'wasm']) {
      assert.ok(responses.some(response => response.url === `${ortBase}.${extension}` && response.status === 200),
        `CDN ${extension} response missing`);
    }
    const modelResponses = responses.filter(response =>
      response.url.startsWith('https://huggingface.co/Xenova/clap-htsat-unfused/resolve/'));
    for (const model of ['audio', 'text']) {
      assert.ok(modelResponses.some(response =>
        response.url.endsWith(`/onnx/${model}_model_quantized.onnx`) && response.status < 400));
    }
    const origin = new URL(url).origin;
    const localResponses = responses.filter(response => response.url.startsWith(origin));
    assert.deepEqual(localResponses.filter(response => !response.url.startsWith(origin + mount)
      || response.status >= 400 || /\.(wasm|mjs)$/.test(response.url)), []);
    assert.ok(localResponses.some(response => response.url === origin + mount + roomAudio && response.status === 200));
    assert.ok(localResponses.some(response =>
      response.url === origin + mount + demoAudio && response.status === 200));
    assert.deepEqual(errors, []);

    // Start a new worker so CDN initialization runs again. Keep the already downloaded model cache.
    const retry = await context.newPage();
    let blocked = 0;
    await retry.route(`${ortBase}.mjs`, route => {
      blocked++;
      return route.abort();
    });
    await retry.goto(url);
    await selectClip(retry);
    const failure = await classify(retry);
    assert.equal(blocked, 1);
    assert.equal(failure, failedStatus);
    await retry.unroute(`${ortBase}.mjs`);
    const recovered = await classify(retry);
    assert.match(recovered, /^Top candidate: Footsteps/);
    assert.deepEqual(uploads, []);

    const evidence = {
      tested_at_utc: new Date().toISOString(), browser: `Chromium ${browser.version()}`, url,
      server: 'python3 -m http.server', files, total_bytes: files.reduce((total, file) => total + file.bytes, 0),
      palettes, trials, knocks, ranking, local_responses: localResponses,
      demo: { audio: demoAudio, preview_duration_seconds: previewDuration, ranking: demoRanking },
      cdn_responses: responses.filter(response => response.url.startsWith(ortBase)),
      model_responses: modelResponses,
      blocked_cdn_response: failure, retry_status: recovered, uploads, page_errors: errors,
    };
    if (process.env.CUECRAFT_STATIC_EVIDENCE) {
      await writeFile(process.env.CUECRAFT_STATIC_EVIDENCE, JSON.stringify(evidence, null, 2) + '\n');
    }
    t.diagnostic(`${evidence.browser}, ${url}, ${evidence.total_bytes} bytes. ${ranking.join(' | ')}. ${failure} Retry passed.`);
  });

test('WebKit plays and classifies a local MP3 from the deep static path', {
  timeout: 200_000,
  skip: process.env.CUECRAFT_TEST_WEBKIT !== '1' && 'Set CUECRAFT_TEST_WEBKIT=1 to run with Playwright WebKit.',
}, async t => {
  const { url } = await serveDist(t);
  const browser = await webkit.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ acceptDownloads: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const { palettes, trials, knocks } = await verifyPlaytest(page, url);
  await selectClip(page, roomClip);
  const status = await classify(page);
  const ranking = await page.locator('#ranking li').allTextContents();
  assert.match(status, /^(Top candidate:|Unknown)/);
  assert.equal(ranking.length, 3);
  assert.deepEqual(errors, []);

  const fileTypes = await page.locator('#effect').getAttribute('accept');
  assert.deepEqual(fileTypes.split(','), ['.wav', '.ogg', '.oga', '.mp3', '.m4a']);
  // Exercise the Safari fallback even when this WebKit build has Vorbis support.
  await page.evaluate(() => {
    OfflineAudioContext.prototype.decodeAudioData = () => Promise.reject(new DOMException('Unsupported codec'));
  });
  await page.locator('#effect').setInputFiles(sample);
  await page.locator('#licensed-effect').check();
  await page.locator('#classify').click();
  await page.getByText('This browser cannot decode Ogg. Try WAV, MP3 or M4A.', { exact: true }).waitFor();

  const evidence = {
    tested_at_utc: new Date().toISOString(), browser: `WebKit ${browser.version()}`, url,
    server: 'python3 -m http.server', palettes, trials, knocks,
    uploaded_audio: roomAudio, status, ranking, page_errors: errors, simulated_ogg_failure: true,
  };
  if (process.env.CUECRAFT_WEBKIT_EVIDENCE) {
    await writeFile(process.env.CUECRAFT_WEBKIT_EVIDENCE, JSON.stringify(evidence, null, 2) + '\n');
  }
  t.diagnostic(`${evidence.browser}, ${url}. ${ranking.join(' | ')}`);
});
