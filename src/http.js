import { createServer } from 'node:http';
import { MAX_AUDIO_BYTES } from './audio.js';
import { checkCueManifest, cueDrafts, InputError } from './service.js';

const MAX_REQUEST_BYTES = Math.ceil(MAX_AUDIO_BYTES / 3) * 4 + 128 * 1024;

function send(response, status, payload) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(payload));
}

async function readBody(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > MAX_REQUEST_BYTES) {
      request.resume();
      return { tooLarge: true };
    }
    chunks.push(chunk);
  }
  return { body: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
}

const routes = new Map([
  ['/cue-drafts', cueDrafts],
  ['/cue-manifest/validate', checkCueManifest],
]);

const server = createServer(async (request, response) => {
  const handler = routes.get(request.url);
  if (!handler) return send(response, 404, { error: 'Unknown route.' });
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return send(response, 405, { error: 'Use POST.' });
  }
  if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return send(response, 415, { error: 'Use application/json.' });
  }

  let input;
  try {
    input = await readBody(request);
  } catch {
    return send(response, 400, { error: 'Expected valid JSON.' });
  }
  if (input.tooLarge) return send(response, 413, { error: 'Request is too large.' });
  try {
    send(response, 200, await handler(input.body));
  } catch (error) {
    if (error instanceof InputError) {
      send(response, 400, { error: error.message });
    } else {
      console.error(error);
      send(response, 500, { error: 'The local CLAP inference failed. Check the server log.' });
    }
  }
});

const port = Number(process.env.CUECRAFT_PORT ?? '4174');
server.listen(port, '127.0.0.1', () => {
  console.error(`CueCraft HTTP listening on http://127.0.0.1:${server.address().port}`);
});
