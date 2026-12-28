import type { LumenSidebarItem, LumenPageLayoutProps } from '@omnitron-dev/lumen';

import React from 'react';
import { Link, Button } from '@omnitron-dev/prism/ui';
import { PortalIslandHost } from '@omnitron-dev/lumen-ui/runtime';
import { PrismProvider, PrismThemeScript } from '@omnitron-dev/prism/core';
import { useDocSidebarPrepaint, type DocSidebarItem } from '@omnitron-dev/prism/components/doc-layout';
import { DocLayout, LumenFooter, DocPagination, DocSectionNav, staticPageLinkProps } from '@omnitron-dev/lumen-ui/layout';

import { Home } from './home.tsx';
import { kyseraTheme } from './theme.ts';
import { SearchTrigger, ThemeSelector } from './controls.tsx';
import { LocaleSelector } from './locale-selector.tsx';
import { alternateRoutes, corpusIndex } from './translations.ts';
import { MainNavigation, MobileNavigation, StaticLocaleNavigation, siteLinkProps } from './navigation.tsx';
import {
  DOCUMENT_STRINGS,
  LOCALE_INFO,
  SITE_STRINGS,
  SUPPORTED_LOCALES,
  localeFromRoute,
  localizeRoute,
  pageHref,
  resolveLocale,
  stripLocalePrefix,
  type SiteLocale,
} from './i18n.ts';

// Resolve the same local files as the client stylesheet, only in the SSR layout.
const inter = (subset: string) =>
  new URL(import.meta.resolve(`@fontsource-variable/inter/files/inter-${subset}-wght-normal.woff2`));
const latin = inter('latin');
const mono = new URL(import.meta.resolve('@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2'));
const cyrillic = inter('cyrillic');
const extended = inter('latin-ext');
const additional: Partial<Record<SiteLocale, URL>> = {
  ru: cyrillic, uk: cyrillic, pl: extended, tr: extended, vi: inter('vietnamese'),
};

type ManualProps = { items: DocSidebarItem[]; activeId: string; title: string; locale: SiteLocale; links: number };

function ManualIndex({ items, activeId, title, locale, links }: ManualProps) {
  const prepaint = useDocSidebarPrepaint({ title, firstItem: items[0]?.id });
  function rows(entries: DocSidebarItem[]): React.ReactNode {
    return entries.map(({ id, label, children, href }) => {
      if (children) {
        return (
          <details key={id} open>
            <summary>{label}</summary>
            {rows(children)}
          </details>
        );
      }
      if (!href) throw new Error('Missing documentation URL for ' + id);
      return (
        <a key={id} {...staticPageLinkProps(href, href === activeId ? 'page' : undefined, { trailingSlash: 'ignore' })}>
          {label}
        </a>
      );
    });
  }
  return (
    <>
      <strong className="manual-title">{title}</strong>
      <nav className="manual-index" aria-label={SITE_STRINGS[locale].docSectionsAria} data-links={links} {...prepaint}>
        {rows(items)}
      </nav>
    </>
  );
}

export function SiteLayout({ children, document: doc, documents, config, clientAssetUrl }: LumenPageLayoutProps) {
  if (!doc.routePath) throw new Error(`Page document has no public route: ${doc.id}`);
  const locale = resolveLocale(doc.locale ?? localeFromRoute(doc.routePath));
  const extra = additional[locale];
  const fonts = new Set([clientAssetUrl?.(latin), extra && clientAssetUrl?.(extra), clientAssetUrl?.(mono)]);
  const strings = SITE_STRINGS[locale];
  const docStrings = DOCUMENT_STRINGS[locale];
  const { byId, byRoute } = corpusIndex(documents);

  const hrefs = alternateRoutes(doc, documents);
  for (const loc of SUPPORTED_LOCALES) {
    if (hrefs[loc] !== localizeRoute(doc.routePath, loc)) {
      throw new Error('Inconsistent alternate for ' + doc.path);
    }
    hrefs[loc] = pageHref(hrefs[loc]);
  }

  const sidebarKey = locale === 'en' ? 'docs' : `${locale}-docs`;
  const items = config.sidebars[sidebarKey] ?? [];
  // Build the native rail and the pagination in one pass. A category may
  // already list its own overview as the first document.
  const ordered: (typeof doc)[] = [];
  const routes = new Set<string>();
  function entry(item: typeof doc | undefined, label?: string): DocSidebarItem {
    if (!item?.routePath) throw new Error('Unknown manual entry: ' + label);
    const href = pageHref(item.routePath);
    if (routes.has(href)) throw new Error('Duplicate manual entry: ' + href);
    ordered.push(item);
    routes.add(href);
    return { id: href, href, label: label ?? item.title };
  }
  function tree(entries: LumenSidebarItem[], parent = 'root'): DocSidebarItem[] {
    return entries.map((item, n) => {
      if (item.type === 'doc') return entry(byId.get(item.id), item.label);
      if (item.type === 'link') return entry(byRoute.get(item.href), item.label);
      const id = parent + '/' + n;
      const landing = item.href && byRoute.get(item.href);
      const overview = landing && !item.items.some(child => child.type === 'doc' && child.id === landing.id)
        ? [entry(landing, strings.overviewLabel)] : [];
      return { id, label: item.label, children: [...overview, ...tree(item.items, id)] };
    });
  }
  const manual = tree(items);
  const index = ordered.findIndex((item) => item?.id === doc.id);
  if (index >= 0) {
    const docSlug = locale === 'en' ? doc.id : doc.id.slice(locale.length + 1);
    const expectedRoute = localizeRoute('/docs/' + docSlug.replace(/\/index$/, ''), locale);
    if (doc.routePath !== expectedRoute) {
      throw new Error(`Sidebar route does not match the generated page: ${doc.id} (${doc.routePath} !== ${expectedRoute})`);
    }
  }

  const adjacent = (item: typeof doc | undefined) =>
    item?.routePath ? { href: pageHref(item.routePath), label: item.title } : undefined;
  const activeHref = pageHref(doc.routePath);
  const sidebarProps = { activeId: activeHref, title: strings.manualTitle, locale };
  const headings = (doc.headers ?? [])
    .filter((item) => item.depth === 2 || item.depth === 3)
    .map((item) => ({ ...item, level: item.depth }));

  const baseRoute = stripLocalePrefix(doc.routePath);
  const home = doc.frontmatter?.layout === 'home';
  const page = doc.id.startsWith('page:');
  const isNotFound = baseRoute === '/404.html';
  const siteUrl = config.url?.replace(/\/$/, '') ?? 'https://kysera.dev';
  const homeHref = pageHref(localizeRoute('/', locale));
  const link = (route: string) => pageHref(localizeRoute(route, locale));

  return (
    <PrismProvider modeStorageKey="kysera-theme" themeOverrides={kyseraTheme}>
      {[...fonts].map((href) => href && (
        <link key={href} rel="preload" as="font" type="font/woff2" href={href} crossOrigin="anonymous" />
      ))}
      <link rel="icon" href="/img/favicon.svg" type="image/svg+xml" />
      {isNotFound && <meta name="robots" content="noindex" />}
      {SUPPORTED_LOCALES.map((loc: SiteLocale) => (
        <link key={loc} rel="alternate" hrefLang={LOCALE_INFO[loc].hrefLang} href={siteUrl + hrefs[loc]} />
      ))}
      <link rel="alternate" hrefLang="x-default" href={siteUrl + hrefs.en} />
      <PrismThemeScript modeStorageKey="kysera-theme" />
      <div className="kysera-site" data-locale={locale}>
        <a className="skip-link" href="#main-content">
          {docStrings.skipToContent}
        </a>
        <header className="site-header">
          <a className="brand" {...siteLinkProps(homeHref, activeHref)} aria-label={docStrings.homeAria}>
            <img src="/img/favicon.svg" width="32" height="32" alt="" /> Kysera
          </a>
          <MainNavigation currentPath={doc.routePath} locale={locale} />
          <div className="header-actions">
            <PortalIslandHost
              islandId="locale"
              component="LocaleSelector"
              hydrate="load"
              props={{ locale, currentPath: doc.routePath }}
            >
              <LocaleSelector locale={locale} currentPath={doc.routePath} disabled />
            </PortalIslandHost>
            <PortalIslandHost islandId="search" component="SearchTrigger" hydrate="load" props={{ locale }}>
              <SearchTrigger locale={locale} />
            </PortalIslandHost>
            <PortalIslandHost islandId="theme" component="ThemeSelector" hydrate="load" props={{ locale }}>
              <ThemeSelector preview locale={locale} />
            </PortalIslandHost>
            <Button
              className="source-link"
              component="a"
              href="https://github.com/kysera-dev/kysera"
              target="_blank"
              rel="noopener noreferrer"
              size="small"
            >
              GitHub ↗
            </Button>
          </div>
          <div className="mobile-nav">
            <PortalIslandHost
              islandId="main-navigation"
              component="MobileNavigation"
              hydrate="load"
              props={{
                activeId: activeHref,
                currentPath: doc.routePath,
                title: strings.mobileNavTitle,
                label: strings.openNav,
                locale,
                showLocales: true,
                iconOnly: true,
              }}
            >
              <MobileNavigation
                activeId={activeHref}
                currentPath={doc.routePath}
                title={strings.mobileNavTitle}
                label={strings.openNav}
                locale={locale}
                showLocales
                iconOnly
                disabled
              />
            </PortalIslandHost>
          </div>
        </header>
        <noscript>
          <style>{`
            .mobile-nav, .mobile-document-nav, .header-actions button { display: none; }
            @media (max-width: 960px) {
              .site-header { height: auto; padding-block: 12px; flex-wrap: wrap; position: static; gap: 8px; }
              .site-header .main-navigation { display: flex; flex-wrap: wrap; flex-basis: 100%; order: 1; }
              .lumen-doc-sidebar {
                display: block;
                position: static;
                height: auto;
                max-height: 40vh;
                overflow: auto;
                padding: 12px 20px;
                border-right: none;
              }
            }
          `}</style>
          <StaticLocaleNavigation locale={locale} hrefs={hrefs} />
        </noscript>
        {home ? (
          <Home locale={locale} />
        ) : (
          <>
            <div className="document-context">
              <Link component="a" {...siteLinkProps(link('/docs/introduction'), activeHref)}>
                {docStrings.documentationLabel}
              </Link>
              <span>/</span>
              <strong>{doc.title}</strong>
            </div>
            {!page && (
              <div className="mobile-document-nav">
                <PortalIslandHost
                  islandId="section-navigation"
                  component="MobileManual"
                  hydrate="load"
                  props={{ ...sidebarProps, label: strings.browseDocs }}
                >
                  <MobileNavigation {...sidebarProps} items={manual} label={strings.browseDocs} disabled />
                </PortalIslandHost>
              </div>
            )}
            <DocLayout
              sidebar={!page && <ManualIndex {...sidebarProps} items={manual} links={routes.size} />}
              sectionNav={
                headings.length > 0 && (
                  <>
                    <p className="sidebar-label">{docStrings.onThisPage}</p>
                    <PortalIslandHost
                      islandId="page-sections"
                      component="DocSectionNav"
                      hydrate="load"
                      props={{ headings, ariaLabel: docStrings.pageSectionsAria }}
                    >
                      <DocSectionNav headings={headings} ariaLabel={docStrings.pageSectionsAria} />
                    </PortalIslandHost>
                    <div className="page-tools">
                      <Link href={`${doc.routePath}.md`} target="_blank" rel="noopener noreferrer">
                        {docStrings.readMarkdown}
                      </Link>
                      <Link href="/llms.txt" target="_blank" rel="noopener noreferrer">
                        {docStrings.agentIndex}
                      </Link>
                    </div>
                  </>
                )
              }
            >
              <div id="main-content" tabIndex={-1}>
                {children}
              </div>
              {index >= 0 && (
                <DocPagination
                  prev={adjacent(ordered[index - 1])}
                  next={adjacent(ordered[index + 1])}
                  labels={{
                    navigation: docStrings.paginationAria,
                    previous: docStrings.previous,
                    next: docStrings.next,
                  }}
                />
              )}
            </DocLayout>
          </>
        )}
        <LumenFooter
          copyright={docStrings.footer.copyright}
          columns={[
            {
              title: docStrings.footer.learnTitle,
              items: [
                { label: docStrings.footer.gettingStarted, href: link('/docs/getting-started') },
                { label: docStrings.footer.coreConcepts, href: link('/docs/core-concepts/overview') },
                { label: docStrings.footer.examples, href: link('/docs/examples/overview') },
              ],
            },
            {
              title: docStrings.footer.referenceTitle,
              items: [
                { label: docStrings.footer.api, href: link('/docs/api/overview') },
                { label: docStrings.footer.cli, href: link('/docs/cli/overview') },
                { label: docStrings.footer.plugins, href: link('/docs/plugins/overview') },
              ],
            },
            {
              title: docStrings.footer.projectTitle,
              items: [
                { label: docStrings.footer.github, href: 'https://github.com/kysera-dev/kysera', external: true },
                { label: docStrings.footer.kysely, href: 'https://kysely.dev', external: true },
                { label: docStrings.footer.markdownIndex, href: '/llms.txt' },
                {
                  label: docStrings.footer.builtWithLumen,
                  href: 'https://omnitron.dev/docs/lumen/overview',
                  external: true,
                },
              ],
            },
          ]}
        />
        <div id="kysera-interactive-root" />
      </div>
    </PrismProvider>
  );
}
