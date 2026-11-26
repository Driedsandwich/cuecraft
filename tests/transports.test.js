import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import catalog from '../data/categories.json' with { type: 'json' };
import manifest from '../data/room-manifest.json' with { type: 'json' };

const audio = await readFile(new URL('../evaluation/audio/rpg-audio/footstep04.ogg', import.meta.url));
const draftRequest = {
  audio_base64: audio.toString('base64'),
  sound_file: 'footstep04.ogg',
  candidates: catalog,
  license_confirmed: true,
};

test('HTTP handles both POST endpoints over loopback with real model inference', { timeout: 180_000 }, async t => {
  const child = spawn(process.execPath, ['src/http.js'], {
    env: { ...process.env, CUECRAFT_PORT: '0' },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  t.after(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const stopped = once(child, 'close');
    child.kill();
    await stopped;
  });
  const port = await new Promise((resolve, reject) => {
    let logs = '';
    child.stderr.setEncoding('utf8').on('data', chunk => {
      logs += chunk;
      const address = /listening on http:\/\/127\.0\.0\.1:(\d+)/.exec(logs);
      if (address) resolve(Number(address[1]));
    });
    child.once('error', reject);
    child.once('exit', code => reject(new Error(`API stopped (${code}). ${logs}`)));
  });
  async function post(route, body) {
    const response = await fetch(`http://127.0.0.1:${port}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  }

  const missing = await post('/cue-manifest/validate', { manifest, required_event_ids: ['door.knock', 'door.close'] });
  assert.equal(missing.status, 200);
  assert.equal(missing.data.valid, false);
  assert.ok(missing.data.issues.some(issue => issue.code === 'missing_event_assignment'));
  const valid = await post('/cue-manifest/validate', { manifest, required_event_ids: ['door.knock'] });
  assert.deepEqual(valid.data, { valid: true, issues: [] });
  const prohibitedInput = await post('/cue-drafts', { ...draftRequest, license_confirmed: false });
  assert.equal(prohibitedInput.status, 400);
  const draft = await post('/cue-drafts', draftRequest);
  assert.equal(draft.status, 200, JSON.stringify(draft.data));
  assert.equal(draft.data.category, 'footsteps');
  assert.equal(draft.data.top3.length, 3);
  assert.equal(draft.data.drafts.length, 3);
  assert.equal(draft.data.drafts[0].confirmed_by_author, false);
});

test('an MCP stdio client lists and calls both tools with real inference', { timeout: 180_000 }, async t => {
  const client = new Client({ name: 'cuecraft-test', version: '1.0.0' });
  const env = Object.fromEntries(['CUECRAFT_MODEL_DIR', 'CUECRAFT_CACHE_DIR', 'NODE_USE_SYSTEM_CA']
    .filter(name => process.env[name]).map(name => [name, process.env[name]]));
  const transport = new StdioClientTransport({
    command: process.execPath, args: ['src/mcp.js'], env, stderr: 'inherit',
  });
  t.after(() => client.close());
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), ['cue_drafts', 'cue_manifest_validate']);

  const lint = await client.callTool({
    name: 'cue_manifest_validate', arguments: { manifest, required_event_ids: ['door.knock'] },
  });
  assert.deepEqual(lint.structuredContent, { valid: true, issues: [] });

  const drafts = await client.callTool({ name: 'cue_drafts', arguments: draftRequest }, undefined, { timeout: 150_000 });
  assert.equal(drafts.structuredContent?.category, 'footsteps', JSON.stringify(drafts));
  assert.equal(drafts.structuredContent.drafts.length, 3);
  const stopped = await client.callTool({
    name: 'cue_drafts', arguments: { ...draftRequest, min_confidence: 1 },
  }, undefined, { timeout: 150_000 });
  assert.equal(stopped.structuredContent?.category, 'unknown', JSON.stringify(stopped));
  assert.equal(stopped.structuredContent.top3.length, 3);
  assert.deepEqual(stopped.structuredContent.drafts, []);
});
