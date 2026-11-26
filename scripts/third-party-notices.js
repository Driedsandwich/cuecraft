import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';

const noticeFile = 'THIRD_PARTY_NOTICES.txt';
const ortCommit = '89f8206ba4f1c22c39e0297fb55272e8ce8cd7d0';
const ortVersion = '1.22.0-dev.20250409-89f8206ba4';
const ortSource = `https://cdn.jsdelivr.net/gh/microsoft/onnxruntime@${ortCommit}`;
const ortRuntime = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ortVersion}/dist/ort-wasm-simd-threaded.jsep`;
const modelCard = 'https://huggingface.co/Xenova/clap-htsat-unfused/blob/c28f2883575e590e04d3146ff0713c2448d691ba/README.md';
const readText = path => readFileSync(path, 'utf8');
const readJson = path => JSON.parse(readText(path));
const supplementalText = file => readText(new URL(`./notices/${file}`, import.meta.url)).trimEnd();

function lockKey(root, id) {
  // Vite and its CommonJS plugin generate these virtual modules during the build.
  if (id.startsWith('\0vite/') || id === '\0commonjsHelpers.js') return 'node_modules/vite';

  const path = id.replace(/^\0/, '').split('?')[0];
  if (!isAbsolute(path)) return;
  const local = relative(root, path).replaceAll('\\', '/');
  if (!local.startsWith('node_modules/')) return;
  // Keep the full installation path when npm installs more than one version.
  const pattern = /(?:^|\/)node_modules\/(?:@[^/]+\/)?[^/]+(?=\/|$)/g;
  const match = [...local.matchAll(pattern)].at(-1);
  return local.slice(0, match.index + match[0].length);
}

function checkArtifact(path, expected) {
  const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
  if (hash !== expected) throw new Error(`Review the bundled third-party notices for ${path}.`);
}

function renderPackage(root, key, lock, { chunks, ids }) {
  const directory = join(root, key);
  const { name, version, license, dependencies } = readJson(join(directory, 'package.json'));
  if (!license || version !== lock[key]?.version || license !== lock[key]?.license) {
    throw new Error(`Third-party notice metadata for ${key} differs from package-lock.json.`);
  }

  const documents = readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && /^(?:licen[cs]es?|copying|notices?|third[ _-]?party)(?:[._ -]|notices?|licenses?|$)/i.test(entry.name))
    .map(entry => entry.name).sort();
  const text = documents.map(file => {
    const contents = readText(join(directory, file));
    const relevant = name === 'vite' && file === 'LICENSE.md'
      ? contents.split(/^# Licenses of bundled dependencies/m)[0] : contents;
    return `--- ${file} ---\n${relevant.trimEnd()}`;
  });
  const embedded = [];

  if (name === 'onnxruntime-web' || name === 'onnxruntime-common') {
    if (!documents.some(file => /^licen[cs]e/i.test(file))) {
      if (version !== ortVersion && version !== '1.21.0') throw new Error(`Review the MIT license for ${key}.`);
      const source = version === ortVersion ? ortSource : 'https://cdn.jsdelivr.net/gh/microsoft/onnxruntime@v1.21.0';
      text.push(`--- Upstream LICENSE (${source}/LICENSE) ---\n${supplementalText('onnxruntime-MIT.txt')}`);
    }
  } else if (!documents.some(file => /^(?:licen[cs]e|copying)/i.test(file))) {
    throw new Error(`No license text found for ${key}.`);
  }

  if (name === '@huggingface/transformers') {
    checkArtifact(join(directory, 'dist/transformers.web.js'),
      '1b41438d839ca3ea1346031472edee8cb3eefbf0bad48945f969559e2eb03394');
    const buildLock = `https://github.com/huggingface/transformers.js/blob/${version}/package-lock.json`;
    // The published source map's Jinja source matches the 0.5.3 npm artifact byte for byte.
    embedded.push(
      `Bundled component: @huggingface/jinja@0.5.3 [MIT]\n`
        + `From transformers.web.js and its source map. Upstream build lock: ${buildLock}\n`
        + supplementalText('jinja-0.5.3-MIT.txt'),
      `Bundled component: Webpack runtime helpers@5.97.1 [MIT]\n`
        + `Generated into transformers.web.js. Upstream build lock: ${buildLock}\n`
        + supplementalText('webpack-5.97.1-MIT.txt'),
    );
  }

  if (name === 'onnxruntime-web') {
    const entry = join(directory, 'dist/ort.min.mjs');
    checkArtifact(entry, '70869c209b39097fe577ac4c1ae60cbfdf1574747b2d644423c16ffd9af7f2b5');
    const commonKey = `${key}/node_modules/onnxruntime-common`;
    if (dependencies['onnxruntime-common'] !== lock[commonKey]?.version) {
      throw new Error('Review the ONNX Runtime Common version embedded in ONNX Runtime Web.');
    }
    embedded.push(
      renderPackage(root, commonKey, lock, { chunks, ids: new Set() })
        .replace('\nOutput: ', '\nEmbedded in onnxruntime-web (ort.min.mjs source map).\nOutput: '),
      'Bundled component: esbuild runtime helpers [MIT]\n'
        + 'Generated into ort.min.mjs. Upstream build version unspecified.\n'
        + 'Matching helper source and license: https://github.com/evanw/esbuild/tree/v0.25.2\n\n'
        + supplementalText('esbuild-MIT.txt'),
    );
    const { sources, sourcesContent } = readJson(`${entry}.map`);
    const headers = sources.flatMap((source, i) => source.includes('/ops/3rd-party/')
      ? [sourcesContent[i].split('*/')[0] + '*/'] : []);
    embedded.push(
      'Bundled component: TensorFlow.js-derived WebGPU code [Apache-2.0]\n'
      + `Modified files from TensorFlow.js, as marked in ort.min.mjs.map. Upstream TensorFlow.js version unspecified.\n`
      + `Relevant section of ${ortSource}/ThirdPartyNotices.txt\n\n`
      + [...new Set(headers), supplementalText('onnxruntime-tensorflow-js.txt')].join('\n\n'),
    );
  }

  if (ids.has('\0commonjsHelpers.js')) {
    // Vite's published LICENSE.md records the license of its vendored plugin.
    const viteLicense = readText(join(directory, 'LICENSE.md'));
    const section = viteLicense.split(/^## /m).find(part => part.split('\n')[0].includes('@rollup/plugin-commonjs'));
    if (version !== '7.3.1' || !section) throw new Error('Review the license for the Vite CommonJS helper.');
    const licenseText = section.split('\n').filter(line => line.startsWith('>')).map(line => line.replace(/^> ?/, '')).join('\n');
    embedded.push(
      'Bundled component: @rollup/plugin-commonjs@29.0.0 [MIT]\n'
      + 'CommonJS helper emitted by Vite. Sources: Vite LICENSE.md and https://github.com/vitejs/vite/blob/v7.3.1/pnpm-lock.yaml\n'
      + licenseText,
    );
  }

  return [
    `Package: ${name}@${version} [${license}] (lockfile: ${key})\nOutput: ${[...chunks].sort().join(', ')}`,
    ...text,
    ...embedded,
  ].join('\n\n');
}

export function thirdPartyNotices() {
  let root;
  const workerModules = new Map();

  return {
    worker: () => ({
      name: 'cuecraft-worker-notices',
      generateBundle(_, bundle) {
        for (const chunk of Object.values(bundle)) {
          if (chunk.type === 'chunk') workerModules.set(chunk.fileName, chunk.modules);
        }
      },
    }),
    build: {
      name: 'cuecraft-third-party-notices',
      apply: 'build',
      configResolved(config) { root = config.root; },
      generateBundle: {
        // Vite emits the worker's JavaScript chunks as assets in the main build.
        order: 'post',
        handler(_, bundle) {
          const packages = new Map();
          for (const output of Object.values(bundle)) {
            const modules = output.type === 'chunk' ? output.modules : workerModules.get(output.fileName);
            if (!modules) continue;
            for (const [id, module] of Object.entries(modules)) {
              if (!module.renderedLength) continue;
              const key = lockKey(root, id);
              if (!key) continue;
              if (!packages.has(key)) packages.set(key, { chunks: new Set(), ids: new Set() });
              const { chunks, ids } = packages.get(key);
              chunks.add(output.fileName);
              ids.add(id);
            }
          }

          const lock = readJson(join(root, 'package-lock.json')).packages;
          const notices = [...packages.keys()].sort().map(key => renderPackage(root, key, lock, packages.get(key)));
          const source = [
            'CueCraft third-party notices',
            'JavaScript components in the production output',
            ...notices,
            'Shipped sound assets',
            'Kenney Impact Sounds 1.0 — CC0-1.0. See audio/License.txt.',
            'Kenney RPG Audio — CC0-1.0. See audio/rpg-audio/License.txt.',
            'Runtime downloads (not distributed in dist)\n'
              + `ONNX Runtime Web Wasm and JS loader — MIT — ${ortRuntime}.wasm and ${ortRuntime}.mjs — upstream third-party notices: ${ortSource}/ThirdPartyNotices.txt\n`
              + 'laion/clap-htsat-unfused — original CLAP model, Apache-2.0 — https://huggingface.co/laion/clap-htsat-unfused\n'
              + `Xenova/clap-htsat-unfused — quantized ONNX conversion of the LAION model, Apache-2.0 base model — ${modelCard}`,
          ].join('\n\n');
          this.emitFile({ type: 'asset', fileName: noticeFile, source: source + '\n' });
        },
      },
    },
  };
}
