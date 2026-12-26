import type { ThemeMode } from '@omnitron-dev/prism/theme';

import { usePrismContext } from '@omnitron-dev/prism/core';
import React, { useState, useContext, createContext } from 'react';
import { Menu, Button, Tooltip, MenuItem, IconButton } from '@omnitron-dev/prism/ui';

import { ThemeIcon, SearchIcon } from './icons.tsx';

export const OpenSearch = createContext<() => void>(() => {});
export function SearchTrigger({ full = false }: { full?: boolean }) {
  const open = useContext(OpenSearch);
  return (
    <Button
      className="search-trigger"
      variant={full ? 'outlined' : 'text'}
      onClick={open}
      startIcon={<SearchIcon />}
      aria-label="Search documentation"
      aria-keyshortcuts="Control+k Meta+k /"
    >
      Search{!full && <kbd aria-hidden="true">/</kbd>}
    </Button>
  );
}
export function SearchPage() {
  return <SearchTrigger full />;
}
export function ThemeSelector({ preview = false }: { preview?: boolean }) {
  const { settings, setMode } = usePrismContext();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const mode = settings.mode;
  const label = preview ? 'Color theme' : `Color theme: ${mode}`;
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
        slotProps={{ list: { id: menuId, 'aria-label': 'Color theme' } }}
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
            {value[0].toUpperCase() + value.slice(1)}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
