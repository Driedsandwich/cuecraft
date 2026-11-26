import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';
import lock from '../package-lock.json' with { type: 'json' };

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
const read = (path, base = root) => readFile(new URL(path, base), 'utf8');

test('the production notice lists the shipped npm components at their locked versions', async () => {
  const notice = await read('THIRD_PARTY_NOTICES.txt', dist);
  const entries = [...notice.matchAll(/^Package: (\S+)@(\S+) \[([^\]]+)\] \(lockfile: (\S+)\)$/gm)];
  assert.deepEqual(entries.map(entry => entry[4]).sort(), [
    'node_modules/@huggingface/transformers',
    'node_modules/ajv',
    'node_modules/fast-deep-equal',
    'node_modules/fast-uri',
    'node_modules/json-schema-traverse',
    'node_modules/onnxruntime-common',
    'node_modules/onnxruntime-web',
    'node_modules/onnxruntime-web/node_modules/onnxruntime-common',
    'node_modules/vite',
  ]);

  for (const [, name, version, license, key] of entries) {
    assert.equal(name, key.split('node_modules/').at(-1));
    assert.equal(version, lock.packages[key]?.version, key);
    assert.equal(license, lock.packages[key]?.license, key);
  }

  const outputs = [...notice.matchAll(/^Output: (.+)$/gm)].flatMap(match => match[1].split(', '));
  for (const output of new Set(outputs)) await access(new URL(output, dist));

  for (const key of ['@huggingface/transformers', 'ajv', 'fast-deep-equal', 'fast-uri', 'json-schema-traverse']) {
    const licenseText = await read(`node_modules/${key}/LICENSE`);
    assert.ok(notice.includes(licenseText.trimEnd()), `Full LICENSE for ${key}`);
  }

  assert.match(notice, /^Bundled component: @huggingface\/jinja@0\.5\.3 \[MIT\]$/m);
  assert.match(notice, /^Bundled component: Webpack runtime helpers@5\.97\.1 \[MIT\]$/m);
  assert.match(notice, /^Bundled component: esbuild runtime helpers \[MIT\]$/m);
  assert.match(notice, /^Bundled component: @rollup\/plugin-commonjs@29\.0\.0 \[MIT\]$/m);
  assert.match(notice, /^Bundled component: TensorFlow\.js-derived WebGPU code \[Apache-2\.0\]$/m);
  assert.match(notice, /Copyright 2019 Google LLC/);
  assert.match(notice, /Copyright \(c\) Microsoft Corporation/);
  assert.match(notice, /Copyright \(c\) 2020 Evan Wallace/);
});

test('the built footer links to the notice, which ends with the runtime asset credits', async () => {
  const html = await read('index.html', dist);
  assert.equal([...html.matchAll(/href="\.\/THIRD_PARTY_NOTICES\.txt"/g)].length, 1);
  assert.match(html, /<footer\b[\s\S]*?<a href="\.\/THIRD_PARTY_NOTICES\.txt">Third-party notices<\/a>[\s\S]*?<\/footer>/);

  const notice = await read('THIRD_PARTY_NOTICES.txt', dist);
  const runtime = notice.trimEnd().split('\n').slice(-4);
  assert.equal(runtime[0], 'Runtime downloads (not distributed in dist)');
  const worker = await read('src/classification-worker.js');
  const [, cdn] = worker.match(/const ortDist = '([^']+)'/);
  const ortVersion = lock.packages['node_modules/onnxruntime-web'].version;
  assert.ok(cdn.includes(`onnxruntime-web@${ortVersion}/`));
  assert.ok(runtime[1].includes(cdn + 'ort-wasm-simd-threaded.jsep.wasm'));
  assert.ok(runtime[1].includes(cdn + 'ort-wasm-simd-threaded.jsep.mjs'));
  assert.match(runtime[1], /MIT/);
  assert.match(runtime[2], /^laion\/clap-htsat-unfused .*Apache-2\.0/);
  assert.match(runtime[3], /^Xenova\/clap-htsat-unfused .*ONNX.*Apache-2\.0/);
  const [, revision] = (await read('src/classifier.js')).match(/export const REVISION = '([^']+)'/);
  assert.ok(runtime[3].includes(`/blob/${revision}/README.md`));
});
