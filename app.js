const express = require('express');
const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;

const URLS = [
  'https://cmlabs.co',
  'https://sequence.day',
  'https://laravel.com',
];

async function detectSiteType(page) {
  const html = await page.content();
  const isPWA = html.includes('serviceWorker') || html.includes('manifest.json') || html.includes('manifest.webmanifest');
  const isSPA = html.includes('id="__next"') || html.includes('id="app"') || html.includes('id="root"');
  const isSSR = html.includes('</body>') && html.length > 5000 && !isSPA;
  if (isPWA) return 'PWA';
  if (isSPA) return 'SPA';
  if (isSSR) return 'SSR';
  return 'Unknown';
}

async function waitForDOMStable(page, timeout = 4000) {
  const hardTimeout = new Promise((r) => setTimeout(r, timeout));
  const observe = page
    .evaluate((debounce) => {
      return new Promise((resolve) => {
        let timer = setTimeout(resolve, debounce);
        const observer = new MutationObserver(() => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            observer.disconnect();
            resolve();
          }, debounce);
        });
        observer.observe(document.body, { childList: true, subtree: true });
      });
    }, 600)
    .catch(() => {});
  await Promise.race([observe, hardTimeout]);
}

async function autoScroll(page) {
  await page
    .evaluate(async () => {
      await new Promise((resolve) => {
        let totalHeight = 0;
        let maxScrolls = 60;
        const distance = 400;
        let lastHeight = document.body.scrollHeight;

        const timer = setInterval(() => {
          window.scrollBy(0, distance);
          totalHeight += distance;
          maxScrolls--;

          const newHeight = document.body.scrollHeight;
          if (newHeight > lastHeight) {
            lastHeight = newHeight;
            maxScrolls = Math.min(maxScrolls + 10, 40);
          }

          if (totalHeight >= document.body.scrollHeight || maxScrolls <= 0) {
            clearInterval(timer);
            window.scrollTo(0, 0);
            resolve();
          }
        }, 200);
      });
    })
    .catch(() => {});
}

async function blockHeavyResources(page) {
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const type = req.resourceType();
    if (['image', 'media', 'font'].includes(type)) {
      req.abort();
    } else {
      req.continue();
    }
  });
}

async function crawlPage(browser, url) {
  const page = await browser.newPage();

  await page.setViewport({ width: 1440, height: 900 });
  await page.setUserAgent(
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  );

  await blockHeavyResources(page);

  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => document.readyState === 'complete', { timeout: 30000 });

  const siteType = await detectSiteType(page);
  console.log(`  → Detected as: ${siteType}`);

  await waitForDOMStable(page, 5000);

  await new Promise((r) => setTimeout(r, 2000));

  await autoScroll(page);

  await new Promise((r) => setTimeout(r, 1500));

  const content = await page.content();
  await page.close();
  return { content, siteType };
}

app.get('/crawl', async (req, res) => {
  const browser = await puppeteer.launch({
    headless: 'new',
    protocolTimeout: 120000,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-blink-features=AutomationControlled',
      '--disable-infobars',
      '--window-size=1440,900',
    ],
  });

  const results = [];
  const errors = [];

  for (const url of URLS) {
    try {
      console.log(`\nCrawling: ${url}`);
      
      const { content, siteType } = await crawlPage(browser, url);
      const filename = url.replace('https://', '').replace(/[^a-zA-Z0-9]/g, '_') + '.html';
      const filepath = path.join(__dirname, filename);
      const baseTag = `<base href="${url}/">`;
      const contentWithBase = content.replace('<head>', `<head>\n  ${baseTag}`);

      fs.writeFileSync(filepath, contentWithBase, 'utf8');
      console.log(`  → Saved: ${filename} (${(content.length / 1024).toFixed(1)} KB)`);
      results.push({ url, siteType, filename, size_kb: (content.length / 1024).toFixed(1) });
    } catch (err) {
      console.error(`  → Failed: ${url} — ${err.message}`);
      errors.push({ url, error: err.message });
    }
  }

  await browser.close();

  res.json({
    message: 'Crawling completed',
    results,
    ...(errors.length > 0 && { errors }),
  });
});

app.listen(PORT, () => {
  console.log(`Crawler API running at http://localhost:${PORT}`);
  console.log(`Trigger crawl: GET http://localhost:${PORT}/crawl`);
});