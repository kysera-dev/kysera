import '@omnitron-dev/prism/components/research/styles.css';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './site.css';

import { createRoot } from 'react-dom/client';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { LumenShell } from '@omnitron-dev/lumen-ui/runtime';
import { LumenSearchDialog } from '@omnitron-dev/lumen-ui/search';
import { DocSectionNav } from '@omnitron-dev/lumen-ui/layout';
import { PrismProvider, usePrismContext } from '@omnitron-dev/prism/core';

import { kyseraTheme } from './theme.ts';
import { LocaleSelector } from './locale-selector.tsx';
import { MobileManual, MobileNavigation } from './navigation.tsx';
import { SearchControls, SearchPage, SearchTrigger, ThemeSelector } from './controls.tsx';
import { resolveLocale, stripLocalePrefix } from './i18n.ts';
import { SEARCH_MESSAGE_OVERRIDES } from './search-locales.ts';

const islands = {
  MobileManual,
  MobileNavigation,
  DocSectionNav,
  MermaidDiagram: React.lazy(() => import('./mermaid-diagram.tsx').then(m => ({ default: m.MermaidDiagram }))),
  LocaleSelector,
  SearchTrigger,
  SearchPage,
  ThemeSelector,
};

function Content() {
  const { theme } = usePrismContext();
  const locale = resolveLocale(document.documentElement.lang);
  const cleanPath = location.pathname.replace(/\/$/, '') || '/';
  const searchRoute = stripLocalePrefix(cleanPath) === '/search';
  const [searchOpen, setSearchOpen] = useState(searchRoute);
  const headerButton = useRef<HTMLButtonElement>(null);
  const search = useMemo(() => ({ headerButton, open: () => setSearchOpen(true) }), []);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [role="menu"], dialog, input, textarea, select, [contenteditable]')) return;
      const modifier = event.metaKey || event.ctrlKey;
      if ((!modifier && event.key === '/') || (modifier && event.key.toLowerCase() === 'k')) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);

  return (
    <SearchControls.Provider value={search}>
      <LumenShell
        theme={theme.palette.mode}
        locale={locale}
        currentPath={location.pathname}
        islands={islands}
        disablePrismProvider
      >
        <LumenSearchDialog
          open={searchOpen}
          returnFocusRef={headerButton}
          onClose={() => setSearchOpen(false)}
          locale={locale}
          messages={SEARCH_MESSAGE_OVERRIDES[locale]}
          pagefindLanguage={locale}
          pagefindUrl="/pagefind/pagefind.js"
          initialQuery={searchRoute ? (new URLSearchParams(location.search).get('q') ?? '').slice(0, 256) : ''}
          maxResults={12}
        />
      </LumenShell>
    </SearchControls.Provider>
  );
}

function Client() {
  return (
    <PrismProvider modeStorageKey="kysera-theme" themeOverrides={kyseraTheme}>
      <Content />
    </PrismProvider>
  );
}

const host = document.getElementById('kysera-interactive-root');
if (host) createRoot(host).render(<Client />);
