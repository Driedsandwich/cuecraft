import { readFile } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';
import { createServer, preview } from 'vite';

export async function openBrowser(t, { base = '/', engine } = {}) {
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
  const selectedEngine = engine ?? (process.env.CUECRAFT_TEST_WEBKIT === '1' ? 'webkit' : 'chromium');
  browser = await (selectedEngine === 'webkit' ? webkit : chromium).launch({
    headless: selectedEngine === 'webkit' && process.env.CUECRAFT_TEST_WEBKIT_HEADLESS === '0' ? false : true,
    executablePath: selectedEngine === 'chromium' ? process.env.CUECRAFT_CHROMIUM || undefined : undefined,
    env: selectedEngine === 'webkit' && process.env.CUECRAFT_WEBKIT_LIBS
      ? { ...process.env, LD_LIBRARY_PATH: process.env.CUECRAFT_WEBKIT_LIBS }
      : undefined,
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
