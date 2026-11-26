import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer, preview } from 'vite';

export async function openBrowser(t, { base = '/' } = {}) {
  const listen = { host: '127.0.0.1', port: 0, strictPort: true };
  const dev = process.env.CUECRAFT_TEST_DEV === '1';
  let server;
  let browser;
  t.after(async () => {
    await browser?.close();
    if (!server) return;
    if (dev) {
      await server.close();
    } else {
      await new Promise((resolve, reject) =>
        server.httpServer.close(error => error ? reject(error) : resolve()));
    }
  });

  if (dev) {
    server = await createServer({ base, server: { ...listen, strictPort: false } });
    await server.listen();
  } else {
    server = await preview({ base, preview: listen });
  }
  browser = await chromium.launch({
    executablePath: process.env.CUECRAFT_CHROMIUM || undefined,
  });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}${base.replace(/\/$/, '')}`;
  return { browser, context, page, origin };
}

export async function downloadedJson(page, selector) {
  const pending = page.waitForEvent('download');
  await page.locator(selector).click();
  const download = await pending;
  return { name: download.suggestedFilename(), value: JSON.parse(await readFile(await download.path(), 'utf8')) };
}
