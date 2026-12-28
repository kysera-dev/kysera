import { expect, test } from '@playwright/test'
import corePackage from '../../packages/core/package.json' with { type: 'json' }

test('keyboard and copy controls use the server-rendered example', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()
  const editor = page.locator('.editor')
  await expect(editor.getByRole('button')).toHaveCount(1)
  await editor.getByRole('button').click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("from '@kysera/executor'")
  await page.getByRole('link', { name: 'Get started', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Getting Started')
  await expect(page.locator('body')).not.toContainText('doc-snippet:')
  await expect(page.locator('#kysera-manual-items')).toHaveCount(0)
  await expect(page.locator('.manual-index a[href="/docs/getting-started/"]')).toBeVisible()
  expect(errors).toEqual([])
})

test('the error page works at a nested URL without JavaScript', async ({ browser, baseURL, request }) => {
  const fallback = await request.get('/404.html')
  expect(fallback.ok()).toBe(true)
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false, viewport: { width: 320, height: 640 } })
  try {
    await page.route('**/missing/nested/guide', route => route.fulfill({ response: fallback, status: 404 }))
    expect((await page.goto('/missing/nested/guide'))?.status()).toBe(404)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await page.getByRole('link', { name: 'API reference' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('API Reference')
  } finally {
    await page.close()
  }
})

test('SSR exposes working navigation, code and permalinks without JS', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false })
  try {
    await page.goto('/')
    const home = page.getByRole('link', { name: 'Kysera home', exact: true })
    await expect(home).toHaveAttribute('aria-current', 'page')
    await expect(home).toHaveAttribute('aria-disabled', 'true')
    await expect(home).toHaveAttribute('tabindex', '-1')
    await expect(home).not.toHaveAttribute('href')
    const release = page.locator('a.release')
    await expect(release).toContainText('Kysera ' + corePackage.version)
    await expect(release).toHaveAttribute('href', 'https://github.com/kysera-dev/kysera/releases/tag/v' + corePackage.version)
    await expect(page.locator('.editor pre')).toContainText('softDeletePlugin')
    await page.getByRole('link', { name: 'API reference', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('API Reference')
    await page.goto('/docs/api/rls#native-postgresql-rls-kyserarlsnative')
    await expect(page.locator(':target')).toContainText('Native PostgreSQL RLS')
    const nav = page.getByRole('navigation', { name: 'Documentation sections' })
    const start = nav.locator('a[href="/docs/getting-started/"]')
    await expect(start).toBeVisible()
    await page.setViewportSize({ width: 320, height: 760 })
    await expect(start).toBeVisible()
    await start.click()
    await expect(page).toHaveURL(/\/docs\/getting-started\/?$/)
    await expect(page.locator('body')).not.toContainText('doc-snippet:')
    await expect(page.locator('#kysera-manual-items')).toHaveCount(0)
    await expect(page.locator('.manual-index a[href="/docs/getting-started/"]')).toBeVisible()
  } finally {
    await page.close()
  }
})

for (const path of ['/', '/docs/introduction/', '/ru/docs/introduction/']) {
  test('the current header link keeps focus and the reading position on ' + path, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const anchor = path === '/' ? '#main-content' : '#core-principles';
    await page.goto(path + '?ref=guide&tag=C%2B%2B' + anchor);
    const current = page.locator('.site-header a[aria-current="page"]');
    await expect(current).toHaveRole('link');
    await expect(current).toHaveAttribute('href', path);
    await expect(current).toBeEnabled();
    await page.evaluate(async () => {
      await document.fonts.ready;
      window.scrollTo({ top: 450, behavior: 'instant' });
    });
    const position = () => page.evaluate(() => ({
      url: location.href, start: performance.timeOrigin, history: history.length, y: window.scrollY,
    }));
    const before = await position();
    expect(before.y).toBeGreaterThan(0);
    const requests: string[] = [];
    page.on('request', request => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) requests.push(request.url());
    });
    await current.focus();
    await expect(current).toBeFocused();
    expect(await position()).toEqual(before);
    await page.keyboard.press('Enter');
    expect(await position()).toEqual(before);
    await current.click();
    await expect(current).toBeFocused();
    expect(await position()).toEqual(before);
    expect(requests).toEqual([]);
  });
}

test('the manual is positioned before the client loads and keeps focus, scroll and disclosures', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 720 });
  let resume!: () => void;
  const gate = new Promise<void>(resolve => { resume = resolve; });
  await page.route('**/assets/*.js', async route => { await gate; await route.continue(); });
  const rail = page.locator('.lumen-doc-sidebar');
  const active = rail.locator('[aria-current="page"]');
  try {
    await page.goto('/docs/cli/overview/', { waitUntil: 'commit' });
    await expect(page.locator('head [data-prism-sidebar-init]')).toHaveCount(1);
    await expect(active).toHaveCount(1);
    await expect(active).toBeInViewport({ ratio: 1 });
    await page.evaluate(() => document.fonts.ready);
    const group = rail.locator('details').first();
    await group.locator(':scope > summary').click();
    await expect(group).not.toHaveAttribute('open');
    const row = rail.locator('a[href="/docs/getting-started/"]');
    await row.focus();
    await expect(row).toBeFocused();
    const before = await rail.evaluate(el => el.scrollTop);
    resume();
    await expect(page.getByRole('button', { name: 'Color theme: system' })).toBeVisible();
    await expect(group).not.toHaveAttribute('open');
    await expect(row).toBeFocused();
    expect(await rail.evaluate(el => el.scrollTop)).toBe(before);
  } finally {
    resume();
    await page.unrouteAll({ behavior: 'wait' });
  }
  await page.locator('.site-header a[href="/docs/api/overview/"]').click();
  await expect(active).toHaveCount(1);
  await expect(active).toHaveAttribute('href', '/docs/api/overview/');
  await expect(active).toBeInViewport({ ratio: 1 });
});

for (const [scheme, width, color] of [
  ['light', 1366, 'rgb(248, 250, 247)'],
  ['dark', 360, 'rgb(16, 27, 27)'],
] as const) {
  test('font decoding starts on the themed canvas before main in ' + scheme, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript(() => {
      const load = document.fonts.load.bind(document.fonts);
      document.fonts.load = (font, text) => {
        if (font.includes('Variable') && !document.getElementById('main-content')) {
          performance.mark('before-article', { detail: {
            font,
            text,
            root: getComputedStyle(document.documentElement).backgroundColor,
            body: getComputedStyle(document.body).backgroundColor,
          } });
        }
        return load(font, text);
      };
    });
    await page.goto('/ru/docs/cli/overview/');
    expect(await page.evaluate(() => performance.getEntriesByName('before-article')
      .map(entry => (entry as PerformanceMark).detail))).toEqual([
      { font: '600 16px "Inter Variable"', text: 'AЯ', root: color, body: color },
      { font: '400 16px "JetBrains Mono Variable"', text: 'AЯ', root: color, body: color },
    ]);
    await expect(page.locator('head link[rel="expect"][blocking="render"]')).toHaveAttribute('href', '#main-content');
    await expect(page.locator('#main-content')).toHaveCount(1);
    const mark = page.locator('.site-header .brand svg[aria-hidden="true"]');
    await expect(mark).toBeVisible();
    await expect(mark).toHaveCSS('width', width < 400 ? '26px' : '32px');
  });
}

// Emulate a host that disallows data: only for fonts. The CSS must still
// reach the optional local copies, even if those requests arrive very late.
async function restrictFontSources(page: import('@playwright/test').Page) {
  await page.route('**/docs/**/overview/', async route => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), 'content-security-policy': "font-src 'self'" },
    });
  });
}

for (const lang of ['en', 'ru', 'pl', 'ja']) {
  test('first visit, next section and back render the same faces from CSS in ' + lang, async ({ page, context }) => {
    const prefix = lang === 'en' ? '' : '/' + lang;
    const external: string[] = [];
    page.on('request', request => {
      if (/\/(?:inter|jetbrains-mono)-.*\.woff2$/.test(request.url())) external.push(request.url());
    });
    const session = await context.newCDPSession(page);
    try {
      await session.send('DOM.enable');
      await session.send('CSS.enable');
      async function checkArticle(code: boolean) {
        await page.waitForLoadState('load');
        await page.evaluate(() => document.fonts.ready);
        const { root } = await session.send('DOM.getDocument');
        async function fontsFor(selector: string) {
          const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector });
          const { fonts } = await session.send('CSS.getPlatformFontsForNode', { nodeId });
          return fonts.map(font => font.familyName);
        }
        for (const selector of ['.lumen-doc h1', '.lumen-doc p']) {
          const names = await fontsFor(selector);
          // CJK glyphs can be drawn by an installed system font alongside Inter.
          expect(names, selector).toContain('Inter');
          if (lang !== 'ja') expect(names, selector).toEqual(['Inter']);
        }
        if (code) expect(await fontsFor('.lumen-doc pre code')).toContain('JetBrains Mono');
      }
      await page.goto(prefix + '/docs/cli/overview/');
      await checkArticle(false);
      await page.locator('.site-header a[href="' + prefix + '/docs/api/overview/"]').click();
      await expect(page).toHaveURL(prefix + '/docs/api/overview/');
      await checkArticle(true);
      await page.goBack();
      await expect(page).toHaveURL(prefix + '/docs/cli/overview/');
      await checkArticle(false);
      expect(external).toEqual([]);
    } finally {
      await session.detach();
    }
  });
}

test('late article fonts leave the navigation and Japanese active row in place', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  let resume!: () => void;
  const gate = new Promise<void>(resolve => { resume = resolve; });
  await restrictFontSources(page);
  let held = 0;
  await page.route('**/*.woff2', async route => { held++; await gate; await route.continue(); });
  const row = page.locator('.manual-index [aria-current="page"]');
  const geometry = () => page.evaluate(() =>
    ['.site-header .main-navigation', '.header-actions', '.manual-index', '.manual-index [aria-current="page"]']
      .map(selector => {
        const { x, y, width, height } = document.querySelector(selector)!.getBoundingClientRect();
        return { x, y, width, height };
      }),
  );
  try {
    await page.goto('/ja/docs/api/overview/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.site-header [data-lumen-island="theme"] button')).toBeEnabled();
    await expect.poll(() => held).toBeGreaterThan(0);
    await expect(row).toBeInViewport({ ratio: 1 });
    const initial = await geometry();
    resume();
    await page.evaluate(() => document.fonts.ready);
    await expect(row).toBeInViewport({ ratio: 1 });
    expect(await geometry()).toEqual(initial);
  } finally {
    resume();
    await page.unrouteAll({ behavior: 'wait' });
  }
});

for (const lang of ['en', 'ru', 'pl', 'ja']) {
  test('text keeps its metrics across hydration and late fonts in ' + lang, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 880 });
    await restrictFontSources(page);
    let allowScripts!: () => void, allowFonts!: () => void;
    const scripts = new Promise<void>(resolve => { allowScripts = resolve; });
    const fonts = new Promise<void>(resolve => { allowFonts = resolve; });
    const requested: string[] = [];
    await page.route('**/assets/*.js', async route => { await scripts; await route.continue(); });
    await page.route('**/*.woff2', async route => {
      requested.push(route.request().url());
      await fonts;
      await route.continue();
    });
    const measure = () => page.evaluate(() =>
      ['.lumen-doc h1', '.lumen-doc p', '.lumen-doc h2', '.lumen-doc pre code', '.lumen-doc-toc nav a']
        .map(selector => {
          const element = document.querySelector(selector)!;
          const range = document.createRange();
          range.selectNodeContents(element);
          const { x, y, width, height } = range.getBoundingClientRect();
          const { fontFamily, fontWeight } = getComputedStyle(element);
          return { x, y, width, height, fontFamily, fontWeight };
        }),
    );
    try {
      await page.goto((lang === 'en' ? '' : '/' + lang) + '/docs/cli/overview/', { waitUntil: 'commit' });
      await expect(page.locator('.lumen-doc h1')).toBeInViewport();
      await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0);
      await expect.poll(() => requested.some(url => url.includes('inter-latin-'))).toBe(true);
      await expect.poll(() => requested.some(url => url.includes('jetbrains-mono-latin-'))).toBe(true);
      const server = await measure();
      allowScripts();
      const current = page.locator('.lumen-doc-toc nav a[aria-current="location"]');
      await expect(current).toBeVisible();
      await expect(current).not.toHaveCSS('border-inline-start-color', 'rgba(0, 0, 0, 0)');
      expect(await measure()).toEqual(server);
      allowFonts();
      await page.waitForLoadState('load');
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      expect(await measure()).toEqual(server);
      expect(requested.filter(url => /-greek(-ext)?-/.test(url))).toEqual([]);
    } finally {
      allowScripts();
      allowFonts();
      await page.unrouteAll({ behavior: 'wait' });
    }
  });
}

test('mobile menu focus returns to the sticky header without moving the article', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto('/docs/introduction/#core-principles');
  const trigger = page.getByRole('button', { name: 'Color theme: system' });
  await expect(trigger).toBeVisible();
  await expect(page.locator(':target')).toBeInViewport();
  const position = await page.evaluate(async () => {
    await document.fonts.ready;
    const header = document.querySelector('.site-header')!.getBoundingClientRect();
    const heading = document.querySelector(':target')!.getBoundingClientRect();
    return { y: window.scrollY, clear: heading.top >= header.bottom };
  });
  expect(position.clear).toBe(true);
  expect(position.y).toBeGreaterThan(0);
  await trigger.click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(position.y);
});

test('theme is persistent and system mode follows the OS', async ({ page }) => {
  const icon = (scheme: string) => page.locator(`[data-theme-icon="${scheme}"]`);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-prism-color-scheme', 'light');
  await expect(icon('light')).toBeVisible();
  await page.getByRole('button', { name: 'Color theme: system' }).click();
  await expect(page.getByRole('menuitemradio', { name: 'System' })).toBeChecked();
  await page.getByRole('menuitemradio', { name: 'Dark', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-prism-color-scheme', 'dark');

  // The saved scheme must reach the root before a blocking stylesheet can delay it.
  let unblockStyles!: () => void;
  const styles = new Promise<void>(resolve => { unblockStyles = resolve; });
  const cssRequest = page.waitForRequest(request => request.resourceType() === 'stylesheet');
  await page.route('**/*.css', async route => { await styles; await route.continue(); });

  // Hold the client separately so the server-rendered header can be checked.
  let resume!: () => void;
  const paused = new Promise<void>(resolve => { resume = resolve; });
  await page.route('**/assets/*.js', async route => { await paused; await route.continue(); });
  try {
    await Promise.all([page.reload({ waitUntil: 'commit' }), cssRequest]);
    await expect(page.locator('html')).toHaveAttribute('data-prism-color-scheme', 'dark');
    unblockStyles();
    await expect(page.getByRole('button', { name: 'Color theme', exact: true })).toBeDisabled();
    await expect(icon('dark')).toBeVisible();
    await expect(icon('light')).toBeHidden();
  } finally {
    unblockStyles();
    resume();
    await page.unrouteAll({ behavior: 'wait' });
  }
  await expect(page.locator('html')).toHaveAttribute('data-prism-color-scheme', 'dark');
  await page.getByRole('button', { name: 'Color theme: dark' }).click();
  await expect(page.getByRole('menuitemradio', { name: 'Dark' })).toBeChecked();
  await expect(icon('dark')).toBeVisible();
  await page.getByRole('menuitemradio', { name: 'System', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-prism-color-scheme', 'light');
  await expect(icon('light')).toBeVisible();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-prism-color-scheme', 'dark');
  await expect(icon('dark')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Color theme: system' })).toBeVisible();
});

test('search loads the generated local index and restores focus on Escape', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Search documentation' }).click();
  const dialog = page.getByRole('dialog', { name: 'Search documentation' });
  await expect(dialog).toHaveCSS('opacity', '1');
  const bounds = await dialog.boundingBox();
  await page.getByRole('searchbox', { name: 'Search query' }).fill('"zznonexistentsearchtermzz"');
  await expect(dialog).toContainText('No results found');
  expect(Math.abs((await dialog.boundingBox())!.height - bounds!.height)).toBeLessThan(1.5);
  await page.getByRole('searchbox', { name: 'Search query' }).fill('Repository');
  await expect(page.locator('.lumen-search-result-link').first()).toBeVisible();
  expect(Math.abs((await dialog.boundingBox())!.height - bounds!.height)).toBeLessThan(1.5);
  await expect(page.getByRole('list', { name: 'Search results', exact: true })).toContainText(/Repository/i);
  await page.getByRole('searchbox', { name: 'Search query' }).press('Escape');
  await expect(page.getByRole('searchbox', { name: 'Search query' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeFocused();
});


for (const width of [320, 390, 768, 1024, 1440]) {
  test('layout and article navigation at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 })
    for (const path of ['/', '/docs/api/repository', '/docs/core-concepts/architecture']) {
      await page.goto(path)
      await page.evaluate(() => document.fonts.ready)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(1)
      if (path === '/') {
        expect(await page.locator('.editor pre').evaluate(pre => pre.scrollWidth - pre.clientWidth)).toBeLessThanOrEqual(1)
      }
    }
    if (width <= 960) {
      await page.getByRole('button', { name: 'Open navigation', exact: true }).click()
      const menu = page.getByRole('dialog', { name: 'Navigation' })
      await expect(menu).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      await page.getByRole('button', { name: 'Browse documentation', exact: true }).click()
      const docs = page.getByRole('dialog', { name: 'Kysera documentation' })
      await docs.getByRole('link', { name: 'Getting Started' }).click()
      await expect(page).toHaveURL(/\/docs\/getting-started\/?$/)
    }
  })
}

test('Mermaid diagrams are visible and searchable locally', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/docs/core-concepts/architecture')
  const figure = page.locator('main figure.lumen-diagram-mermaid').first()
  await figure.scrollIntoViewIfNeeded()
  const diagram = figure.locator('svg[id^="lumen-mermaid-"]').first()
  await expect(diagram).toBeVisible({ timeout: 12_000 })
  await page.keyboard.press('/')
  await expect(page.getByRole('searchbox', { name: 'Search query' })).toBeVisible()
  expect(errors).toEqual([])
})

test('Lumen credit is accessible on the home page and manual without hydration', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false })
  try {
    for (const url of ['/', '/docs/getting-started']) {
      await page.goto(url)
      const link = page.getByRole('contentinfo').getByRole('link', { name: 'Built with Lumen' })
      await expect(link).toHaveAttribute('href', 'https://omnitron.dev/docs/lumen/overview')
      await expect(link).toHaveAttribute('target', '_blank')
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      for (const width of [320, 1440]) {
        await page.setViewportSize({ width, height: 760 })
        for (const colorScheme of ['dark', 'light'] as const) {
          await page.emulateMedia({ colorScheme })
          await link.scrollIntoViewIfNeeded()
          await expect(link).toBeInViewport({ ratio: 1 })
          await link.focus()
          await expect(link).toBeFocused()
          expect(await link.evaluate(el => el.closest('footer')!.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
        }
      }
    }
  } finally {
    await page.close()
  }
})
