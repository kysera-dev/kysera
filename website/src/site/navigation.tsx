import React, { useState } from 'react';
import { staticPageLinkProps } from '@omnitron-dev/lumen-ui/layout';
import { Drawer } from '@omnitron-dev/prism/components';
import { Button, IconButton, List, ListItemButton, ListItemText, Divider } from '@omnitron-dev/prism/ui';
import { MenuIcon, CloseIcon } from '@omnitron-dev/prism/icons';
import sidebars from '../data/sidebars.json' with { type: 'json' };
import { DocSidebar, type DocSidebarItem } from '@omnitron-dev/prism/components/doc-layout';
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

type ManualEntry = {
  type: string;
  label: string;
  id?: string;
  href?: string;
  items?: ManualEntry[];
};

const manualCache = new Map<SiteLocale, DocSidebarItem[]>();

function buildSidebar(entries: ManualEntry[], locale: SiteLocale, parent = 'root'): DocSidebarItem[] {
  const overviewLabel = SITE_STRINGS[locale].overviewLabel;
  return entries.map((entry, index) => {
    const id = `${parent}/${index}`;
    const { label, href } = entry;
    if (entry.type === 'category' && entry.items) {
      const normalizedHref = href ? pageHref(href) : undefined;
      return {
        id,
        label,
        children: [
          ...(normalizedHref ? [{ id: normalizedHref, label: overviewLabel, href: normalizedHref }] : []),
          ...buildSidebar(entry.items, locale, id),
        ],
      };
    }
    if (entry.type === 'doc' && entry.id) {
      const docSlug = locale === 'en' ? entry.id : entry.id.slice(locale.length + 1);
      const route = pageHref(localizeRoute('/docs/' + docSlug.replace(/\/index$/, ''), locale));
      return { id: route, href: route, label };
    }
    if (entry.type === 'link' && href) return { id, href, label };
    throw new Error('Invalid sidebar entry: ' + id);
  });
}

export function manualFor(locale: SiteLocale = 'en'): DocSidebarItem[] {
  let cached = manualCache.get(locale);
  if (!cached) {
    const key = locale === 'en' ? 'docs' : `${locale}-docs`;
    const entries = (sidebars as Record<string, ManualEntry[] | undefined>)[key] ?? sidebars.docs;
    cached = buildSidebar(entries, locale);
    manualCache.set(locale, cached);
  }
  return cached;
}

type ManualProps = { activeId: string; title: string; locale?: SiteLocale };

export function ManualSidebar({ locale = 'en', ...props }: ManualProps) {
  return <DocSidebar {...props} items={manualFor(locale)} />;
}

export function MobileManual({ locale = 'en', ...props }: ManualProps & { label: string }) {
  return <MobileNavigation {...props} locale={locale} items={manualFor(locale)} />;
}
