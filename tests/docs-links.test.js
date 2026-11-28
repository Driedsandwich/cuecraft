import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve, relative, sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tracked = new Set(execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean));
const docs = ['README.md', 'DESIGN.md'];

function markdownLinks(markdown) {
  const withoutCode = markdown.replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '');
  return [...withoutCode.matchAll(/!?\[[^\]]*\]\(([^\s)]+)(?:\s+[^)]*)?\)/g)].map(match => match[1]);
}

function missingTrackedTargets(markdownPath, markdown) {
  const sourceDirectory = dirname(markdownPath);
  return markdownLinks(markdown).flatMap(link => {
    if (/^https?:/i.test(link)) return [];
    const target = decodeURIComponent(link.split('#', 1)[0]);
    if (!target) return [];
    const path = resolve(root, sourceDirectory, target);
    const repoPath = relative(root, path).split(sep).join('/');
    return tracked.has(repoPath) ? [] : [`${markdownPath}: ${link} -> ${repoPath}`];
  });
}

test('README and DESIGN relative Markdown links target tracked files', () => {
  const missing = docs.flatMap(path => missingTrackedTargets(path, readFileSync(resolve(root, path), 'utf8')));
  assert.deepEqual(missing, [], `Broken or untracked relative Markdown links:\n${missing.join('\n')}`);
});
