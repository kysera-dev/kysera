import type { ThemeMode } from '@omnitron-dev/prism/theme';

import { getLumenSearchMessages } from '@omnitron-dev/lumen-ui/search';
import { usePrismContext } from '@omnitron-dev/prism/core';
import React, { useState, useContext, createContext } from 'react';
import { Menu, Button, Tooltip, MenuItem, IconButton } from '@omnitron-dev/prism/ui';

import { ThemeIcon, SearchIcon } from './icons.tsx';
import { SITE_STRINGS, type SiteLocale } from './i18n.ts';
import { SEARCH_MESSAGE_OVERRIDES } from './search-locales.ts';

export const SearchControls = createContext<{
  open: () => void;
  headerButton: React.RefObject<HTMLButtonElement | null>;
} | null>(null);

export function SearchTrigger({ full = false, locale = 'en' }: { full?: boolean; locale?: SiteLocale }) {
  const controls = useContext(SearchControls);
  const strings = SITE_STRINGS[locale];
  const dialogLabel = getLumenSearchMessages(locale, SEARCH_MESSAGE_OVERRIDES[locale]).dialog;

  return (
    <Button
      className="search-trigger"
      variant={full ? 'outlined' : 'text'}
      onClick={controls?.open}
      ref={full ? undefined : controls?.headerButton}
      startIcon={<SearchIcon />}
      aria-haspopup="dialog"
      aria-label={full ? strings.searchButtonFull : dialogLabel}
      aria-keyshortcuts="Control+k Meta+k /"
    >
      {full ? strings.searchButtonFull : (
        <>
          {strings.searchLabel}
          <kbd aria-hidden="true">/</kbd>
        </>
      )}
    </Button>
  );
}

export function SearchPage({ locale = 'en' }: { locale?: SiteLocale }) {
  return <SearchTrigger full locale={locale} />;
}

export function ThemeSelector({ preview = false, locale = 'en' }: { preview?: boolean; locale?: SiteLocale }) {
  const { settings, setMode } = usePrismContext();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const strings = SITE_STRINGS[locale];
  const mode = settings.mode;
  const modeName = (value: ThemeMode) =>
    value === 'light' ? strings.themeLight : value === 'dark' ? strings.themeDark : strings.themeSystem;
  const label = preview ? strings.themeLabel : `${strings.themeLabel}: ${modeName(mode).toLowerCase()}`;
  const menuId = React.useId();

  return (
    <>
      <Tooltip title={label}>
        <IconButton
          aria-label={label}
          aria-disabled={preview || undefined}
          tabIndex={preview ? -1 : 0}
          aria-controls={anchor ? menuId : undefined}
          aria-haspopup="menu"
          aria-expanded={Boolean(anchor)}
          onClick={(event) => setAnchor(event.currentTarget)}
        >
          <ThemeIcon />
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        slotProps={{ list: { id: menuId, 'aria-label': strings.themeLabel } }}
      >
        {(['system', 'light', 'dark'] as ThemeMode[]).map((value) => (
          <MenuItem
            key={value}
            role="menuitemradio"
            aria-checked={mode === value}
            selected={mode === value}
            onClick={() => {
              setMode(value);
              setAnchor(null);
            }}
          >
            <ThemeIcon mode={value} sx={{ mr: 1 }} />
            {modeName(value)}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
