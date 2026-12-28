import React, { useMemo, useRef, useState } from 'react';
import { staticPageLinkProps } from '@omnitron-dev/lumen-ui/layout';
import { Drawer } from '@omnitron-dev/prism/components';
import { Button, IconButton, List, ListItemButton, ListItemText, Divider } from '@omnitron-dev/prism/ui';
import { MenuIcon, CloseIcon } from '@omnitron-dev/prism/icons';
import { DocSidebar, useDocSidebarScroll, type DocSidebarItem } from '@omnitron-dev/prism/components/doc-layout';
import {
  LOCALE_INFO,
  SITE_STRINGS,
  SUPPORTED_LOCALES,
  localePageHref,
  localeSwitchHref,
  localizeRoute,
  pageHref,
  type SiteLocale,
} from './i18n.ts';

const navDestinations = [
  ['docs', '/docs/introduction'],
  ['concepts', '/docs/core-concepts/overview'],
  ['plugins', '/docs/plugins/overview'],
  ['api', '/docs/api/overview'],
  ['cli', '/docs/cli/overview'],
  ['examples', '/docs/examples/overview'],
] as const;

function normalizePath(path?: string): string {
  if (!path) return '';
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

// Static labels stay inert until Lumen attaches the current-page handler.
export function siteLinkProps(href: string, currentPath?: string) {
  const current = normalizePath(currentPath) === normalizePath(href);
  return staticPageLinkProps(href, current ? 'page' : undefined, { trailingSlash: 'ignore', fallback: 'label' });
}

export function mainNavItems(locale: SiteLocale) {
  const labels = SITE_STRINGS[locale].navLabels;
  return navDestinations.map(([key, route]) => {
    const href = pageHref(localizeRoute(route, locale));
    return { id: href, label: labels[key], href };
  });
}

export function MainNavigation({ currentPath, locale = 'en' }: { currentPath?: string; locale?: SiteLocale }) {
  const items = mainNavItems(locale);
  return (
    <nav aria-label={SITE_STRINGS[locale].mainNavAria} className="main-navigation">
      {items.map((item) => (
        <Button
          key={item.id}
          component="a"
          {...siteLinkProps(item.href, currentPath)}
          variant="text"
          color="inherit"
          size="small"
        >
          {item.label}
        </Button>
      ))}
    </nav>
  );
}

export function StaticLocaleNavigation({
  locale,
  hrefs,
}: {
  locale: SiteLocale;
  hrefs: Record<SiteLocale, string>;
}) {
  return (
    <nav className="static-locales" aria-label={SITE_STRINGS[locale].localeAria}>
      {SUPPORTED_LOCALES.map((loc) => (
        <a
          key={loc}
          {...staticPageLinkProps(hrefs[loc], locale === loc ? 'page' : undefined, { fallback: 'label' })}
          lang={loc}
          hrefLang={locale === loc ? undefined : LOCALE_INFO[loc].hrefLang}
        >
          {LOCALE_INFO[loc].nativeName}
        </a>
      ))}
    </nav>
  );
}

export function MobileNavigation({
  items,
  activeId,
  title,
  label,
  locale = 'en',
  currentPath,
  showLocales = false,
  iconOnly = false,
  disabled = false,
}: {
  items?: DocSidebarItem[];
  activeId?: string;
  title: string;
  label: string;
  locale?: SiteLocale;
  currentPath?: string;
  showLocales?: boolean;
  iconOnly?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const strings = SITE_STRINGS[locale];
  const resolvedItems = items ?? mainNavItems(locale);
  const resolvedPath = currentPath ?? activeId ?? '/';
  const trigger = {
    type: 'button' as const,
    'aria-label': label,
    'aria-haspopup': 'dialog' as const,
    'aria-expanded': open,
    disabled,
    onClick: () => setOpen(true),
  };

  return (
    <>
      {iconOnly ? (
        <IconButton {...trigger}>
          <MenuIcon />
        </IconButton>
      ) : (
        <Button {...trigger} variant="text" startIcon={<MenuIcon />}>
          {label}
        </Button>
      )}
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        showCloseButton={false}
        headerActions={
          <IconButton type="button" edge="end" aria-label={strings.closeNav} onClick={() => setOpen(false)}>
            <CloseIcon />
          </IconButton>
        }
        anchor="left"
        width="min(360px, 100vw)"
        PaperProps={{ role: 'dialog', 'aria-label': title, 'aria-modal': true }}
      >
        <nav aria-label={title}>
          <DocSidebar items={resolvedItems} activeId={activeId} onCurrentPageClick={() => setOpen(false)} />
          {showLocales && (
            <>
              <Divider sx={{ my: 1.5 }} />
              <List disablePadding aria-label={strings.localeAria}>
                <ListItemButton
                  component="a"
                  href="https://github.com/kysera-dev/kysera"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ListItemText primary="GitHub ↗" />
                </ListItemButton>
                {SUPPORTED_LOCALES.filter((loc) => loc !== locale).map((loc) => {
                  const info = LOCALE_INFO[loc];
                  return (
                    <ListItemButton
                      key={loc}
                      component="a"
                      lang={loc}
                      hrefLang={info.hrefLang}
                      href={localeSwitchHref(localePageHref(resolvedPath, loc))}
                    >
                      <ListItemText primary={`${info.nativeName} (${info.shortLabel})`} />
                    </ListItemButton>
                  );
                })}
              </List>
            </>
          )}
        </nav>
      </Drawer>
    </>
  );
}

// Use the same server-rendered tree on large and small screens. The drawer
// reads just this locale's links and never takes ownership of the desktop DOM.
function drawerItems(index: HTMLElement, locale: SiteLocale, activeId: string) {
  const routes = new Set<string>();
  function items(nodes: Element[], group: string): DocSidebarItem[] | null {
    const result: DocSidebarItem[] = [];
    for (const node of nodes) {
      if (node instanceof HTMLDetailsElement) {
        const [summary, ...rows] = node.children;
        const label = summary?.textContent;
        if (summary?.localName !== 'summary' || !label?.trim()) return null;
        const id = group + '/' + result.length;
        const children = items(rows, id);
        if (!children?.length) return null;
        result.push({ id, label, children });
      } else if (node instanceof HTMLAnchorElement) {
        const href = node.getAttribute('href');
        const label = node.textContent;
        if (!href || !label?.trim() || routes.has(href) || !href.startsWith(localizeRoute('/docs/', locale)) ||
            node.origin !== location.origin || node.pathname !== href || node.search || node.hash ||
            node.getAttribute('aria-current') !== (href === activeId ? 'page' : null)) return null;
        routes.add(href);
        result.push({ id: href, href, label });
      } else return null;
    }
    return result;
  }
  const rows = items(Array.from(index.children), 'root');
  return routes.has(activeId) && routes.size === Number(index.dataset.links) ? rows : null;
}

type ManualProps = { activeId: string; title: string; locale: SiteLocale; label: string };

export function MobileManual({ activeId, title, locale, label }: ManualProps) {
  const index = useRef(document.querySelector<HTMLElement>('.lumen-doc-sidebar > nav.manual-index'));
  const items = useMemo(() => index.current && drawerItems(index.current, locale, activeId), [locale, activeId]);
  useDocSidebarScroll(index, { title, firstItem: items?.[0]?.id, activeId, enabled: !!items });
  if (!items) return <span hidden data-manual-fallback="" />;
  return <MobileNavigation {...{ activeId, title, locale, label, items }} />;
}
