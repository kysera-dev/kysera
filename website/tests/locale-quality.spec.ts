import { expect, test } from '@playwright/test';

const locales = [
  ['en', 'English', 'Language', 'Open navigation', 'Browse documentation', 'Close navigation', 'Getting Started', 'Color theme'],
  ['ru', 'Русский', 'Язык интерфейса', 'Открыть навигацию', 'Разделы документации', 'Закрыть меню', 'Быстрый старт', 'Тема оформления'],
  ['uk', 'Українська', 'Мова інтерфейсу', 'Відкрити навігацію', 'Розділи документації', 'Закрити меню', 'Швидкий старт', 'Тема оформлення'],
  ['es', 'Español', 'Idioma', 'Abrir navegación', 'Explorar documentación', 'Cerrar menú', 'Primeros pasos', 'Tema de color'],
  ['fr', 'Français', 'Langue', 'Ouvrir la navigation', 'Parcourir la documentation', 'Fermer le menu', 'Démarrage rapide', 'Thème de couleur'],
  ['de', 'Deutsch', 'Sprache', 'Navigation öffnen', 'Dokumentation erkunden', 'Menü schließen', 'Erste Schritte', 'Farbschema'],
  ['ja', '日本語', '言語', 'ナビゲーションを開く', 'ドキュメント一覧', 'メニューを閉じる', 'クイックスタート', 'カラーテーマ'],
  ['zh', '中文', '语言', '打开导航', '浏览文档', '关闭菜单', '快速开始', '配色主题'],
  ['pt-br', 'Português (BR)', 'Idioma', 'Abrir navegação', 'Explorar documentação', 'Fechar menu', 'Primeiros passos', 'Tema de cor'],
  ['ko', '한국어', '언어', '탐색 열기', '문서 둘러보기', '메뉴 닫기', '시작하기', '색상 테마'],
  ['zh-tw', '繁體中文', '語言', '開啟導覽', '瀏覽文件', '關閉選單', '快速開始', '色彩主題'],
  ['pl', 'Polski', 'Język', 'Otwórz nawigację', 'Przeglądaj dokumentację', 'Zamknij menu', 'Pierwsze kroki', 'Motyw kolorystyczny'],
  ['it', 'Italiano', 'Lingua', 'Apri navigazione', 'Esplora documentazione', 'Chiudi menu', 'Per iniziare', 'Tema cromatico'],
  ['tr', 'Türkçe', 'Dil', 'Gezinmeyi aç', 'Belgelere göz at', 'Menüyü kapat', 'Başlangıç', 'Renk teması'],
  ['vi', 'Tiếng Việt', 'Ngôn ngữ', 'Mở điều hướng', 'Duyệt tài liệu', 'Đóng trình đơn', 'Bắt đầu nhanh', 'Chủ đề màu'],
  ['id', 'Bahasa Indonesia', 'Bahasa', 'Buka navigasi', 'Telusuri dokumentasi', 'Tutup menu', 'Mulai Cepat', 'Tema warna'],
] as const;

const query = '?ref=manual&tag=C%2B%2B&tag=kysera';
const hash = '#next-steps';
const prefix = (code: string) => (code === 'en' ? '' : '/' + code);
const intro = (code: string) => prefix(code) + '/docs/introduction';

// Each sample selects one distinct range in the CSS served by this build.
const extraGlyph: Record<string, string> = { ru: 'Ж', uk: 'ї', pl: 'Ł', tr: 'Ş', vi: 'ệ' };

async function expectTypefacePreloads(page: import('@playwright/test').Page, code: string) {
  await page.waitForLoadState('domcontentloaded');
  const { hints, faces } = await page.evaluate(async (glyphs) => {
    await document.fonts.ready;
    const facesInSheets = Array.from(document.styleSheets).flatMap(sheet => Array.from(sheet.cssRules))
      .filter((rule): rule is CSSFontFaceRule => rule instanceof CSSFontFaceRule);
    const samples = glyphs.map(glyph => ({ family: 'Inter Variable', weight: '100 900', glyph }));
    samples.push({ family: 'JetBrains Mono Variable', weight: '100 800', glyph: 'K' });
    const faces = samples.map(({ family, weight, glyph }) => {
      const rules = facesInSheets.filter(rule => rule.style.fontFamily.replace(/["']/g, '') === family &&
        rule.style.fontWeight === weight && rule.style.fontStyle === 'normal');
      if (rules.some(rule => rule.style.getPropertyValue('font-display') !== 'optional')) {
        throw new Error('Late font swaps enabled for ' + family);
      }
      const point = glyph.codePointAt(0)!;
      const matches = rules.filter(rule =>
        rule.style.getPropertyValue('unicode-range').split(',').some(range => {
          const [, low, high] = /U\+([0-9A-F?]+)(?:-([0-9A-F]+))?/i.exec(range)!;
          return point >= parseInt(low.replaceAll('?', '0'), 16) &&
            point <= parseInt((high ?? low).replaceAll('?', 'F'), 16);
        }));
      if (matches.length !== 1 || !document.fonts.check(`16px "${family}"`, glyph)) {
        throw new Error(`Expected one loaded ${family} face for ${glyph}, found ${matches.length}`);
      }
      const rule = matches[0]!;
      const source = /^url\(["']?([^"')]+)["']?\)/.exec(rule.style.getPropertyValue('src'))?.[1];
      if (!source) throw new Error('Missing font source for ' + glyph);
      const url = new URL(source, rule.parentStyleSheet?.href ?? location.href);
      if (url.origin !== location.origin || !url.pathname.endsWith('.woff2')) throw new Error('Unexpected font URL');
      return url.href;
    });
    const hints = Array.from(document.querySelectorAll<HTMLLinkElement>('head link[rel="preload"][as="font"]'), link => {
      if (link.type !== 'font/woff2' || link.crossOrigin !== 'anonymous') throw new Error('Invalid font hint');
      return link.href;
    });
    return { hints, faces };
  }, ['K', ...(extraGlyph[code] ?? '')]);
  expect(hints.sort(), code).toEqual(faces.sort());
  expect(new Set(hints).size, code).toBe(hints.length);
}

async function expectTranslation(page: import('@playwright/test').Page, code: string) {
  await expect(page).toHaveURL(
    (url) => url.pathname.replace(/\/$/, '') === intro(code) && url.search === query && url.hash === hash,
  );
  await expect(page.locator('html')).toHaveAttribute('lang', code);
  await expect(page.locator(hash)).toBeInViewport();
  if (code !== 'en') {
    await expect(page.locator('nav[aria-label="Docs pagination"], nav[aria-label="Table of contents"]')).toHaveCount(0);
  }
}

test('keyboard locale switching preserves the live section and query across all languages', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(intro('en') + '/' + query);
  for (const [i, [code, , language]] of locales.entries()) {
    const [next, nativeName] = locales[(i + 1) % locales.length]!;
    const trigger = page.getByRole('button', { name: language + ': ' + code.toUpperCase(), exact: true });
    await expect(trigger).toBeEnabled();
    if (i === 0) await page.evaluate((anchor) => { window.location.hash = anchor; }, hash);
    await trigger.press('Enter');
    const menu = page.getByRole('menu', { name: language, exact: true });
    await expect(menu.getByRole('menuitem')).toHaveCount(locales.length);
    await expect(menu.locator('[aria-current="page"]')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    const target = menu.getByRole('menuitem', { name: nativeName + ' (' + next.toUpperCase() + ')', exact: true });
    await expect(target).toBeFocused();
    await expect(target).toHaveAttribute('lang', next);
    await expect(target).toHaveAttribute('hreflang', next);
    await page.keyboard.press('Enter');
    await expectTranslation(page, next);
    await expectTypefacePreloads(page, next);
  }
});

for (const [i, [code, , , open, browseDocs, close, gettingStarted, themeName]] of locales.entries()) {
  test('mobile section navigation and language links in ' + code, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(intro(code) + '/' + query + hash);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);

    const theme = page.getByRole('button', { name: new RegExp('^' + themeName + ': ') });
    await theme.click();
    const themeMenu = page.getByRole('menu', { name: themeName, exact: true });
    await expect(themeMenu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(themeMenu).toBeHidden();

    await page.getByRole('button', { name: browseDocs, exact: true }).click();
    const drawer = page.getByRole('dialog');
    const startLink = drawer.getByRole('link', { name: gettingStarted, exact: true });
    await expect(startLink).toHaveAttribute('href', prefix(code) + '/docs/getting-started/');
    await drawer.getByRole('button', { name: close, exact: true }).click();
    await expect(drawer).toBeHidden();

    await page.getByRole('button', { name: open, exact: true }).click();
    await expect(drawer.getByRole('button', { name: close, exact: true })).toBeVisible();
    await expect(drawer.locator('a[hreflang]')).toHaveCount(locales.length - 1);
    const [next, nativeName] = locales[(i + 1) % locales.length]!;
    const target = drawer.getByRole('link', { name: nativeName + ' (' + next.toUpperCase() + ')', exact: true });
    await expect(target).toHaveAttribute('lang', next);
    await expect(target).toHaveAttribute('hreflang', next);
    await target.click();
    await expectTranslation(page, next);
  });
}

test.describe('language navigation without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('home requests both Inter subsets and JetBrains Mono once before render-blocking CSS arrives', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', request => requests.push(request.url()));
    const counts = (urls: string[]) => urls.map(url => requests.filter(request => request === url).length);
    let release!: () => void;
    const styles = new Promise<void>(resolve => { release = resolve; });
    let blocked = false;
    await page.route(/\.css(?:\?.*)?$/, async route => {
      blocked = true;
      await styles;
      await route.continue();
    });
    const links = page.locator('head link[rel="preload"][as="font"]');
    let urls: string[];
    try {
      await page.goto('/ru/', { waitUntil: 'commit' });
      await expect(links).toHaveCount(3);
      urls = await links.evaluateAll(nodes => nodes.map(node => (node as HTMLLinkElement).href));
      await expect.poll(() => blocked && counts(urls)).toEqual([1, 1, 1]);
    } finally {
      release();
    }
    await page.waitForLoadState('load');
    await expectTypefacePreloads(page, 'ru');
    expect(counts(urls)).toEqual([1, 1, 1]);
  });

  for (const width of [320, 1440]) {
    test('native links use the translated document at ' + width + 'px', async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(intro('uk') + '/');
      const nav = page.getByRole('navigation', { name: 'Мова інтерфейсу', exact: true });
      await expect(nav.getByRole('link')).toHaveCount(locales.length);
      await expect(nav.locator('[aria-current="page"]')).toHaveText('Українська');
      for (const [code, nativeName] of locales) {
        const link = nav.getByRole('link', { name: nativeName, exact: true });
        await expect(link).toBeVisible();
        await expect(link).toHaveAttribute('lang', code);
        if (code === 'uk') {
          await expect(link).toHaveAttribute('aria-current', 'page');
          await expect(link).toHaveAttribute('aria-disabled', 'true');
          await expect(link).toHaveAttribute('tabindex', '-1');
          await expect(link).not.toHaveAttribute('href');
          await expect(link).toHaveAttribute('data-lumen-href', intro(code) + '/');
        } else {
          await expect(link).not.toHaveAttribute('aria-current');
          await expect(link).toHaveAttribute('hreflang', code);
          await expect(link).toHaveAttribute('href', intro(code) + '/');
        }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await nav.getByRole('link', { name: '日本語' }).click();
      await expect(page).toHaveURL(/\/ja\/docs\/introduction\/?$/);
      await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
    });
  }
});

for (const [code, searchQuery, expectedPathPrefix] of [
  ['ru', 'репозитории', '/ru/docs/'],
  ['ja', 'リポジトリ', '/ja/docs/'],
  ['zh', '软删除', '/zh/docs/'],
  ['ko', '리포지토리', '/ko/docs/'],
  ['pt-br', 'repositório', '/pt-br/docs/'],
] as const) {
  test('localized Pagefind search returns results in ' + code, async ({ page }) => {
    await page.goto(prefix(code) + '/');
    await expect(page.locator('html')).toHaveAttribute('lang', code);
    await page.keyboard.press('/');
    const searchbox = page.getByRole('searchbox');
    await expect(searchbox).toBeVisible();
    await searchbox.fill(searchQuery);
    const firstResult = page.locator('.lumen-search-result-link').first();
    await expect(firstResult).toBeVisible({ timeout: 10_000 });
    const href = await firstResult.getAttribute('href');
    expect(href).toContain(expectedPathPrefix);
  });
}
