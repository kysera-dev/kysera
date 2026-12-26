import React, { useState } from 'react';
import { Drawer } from '@omnitron-dev/prism/components';
import { Button, IconButton } from '@omnitron-dev/prism/ui';
import { MenuIcon, CloseIcon } from '@omnitron-dev/prism/icons';
import { parseIslandProps, serializeIslandProps } from '@omnitron-dev/lumen-ast/islands';
import { DocSidebar, type DocSidebarItem } from '@omnitron-dev/prism/components/doc-layout';

const mainItems: DocSidebarItem[] = [
  ['Docs', '/docs/introduction'], ['Concepts', '/docs/core-concepts/overview'],
  ['Plugins', '/docs/plugins/overview'], ['API', '/docs/api/overview'],
  ['CLI', '/docs/cli/overview'], ['Examples', '/docs/examples/overview'],
].map(([label, href]) => ({ id: href!, label: label!, href }));

export function MainNavigation({ currentPath }: { currentPath?: string }) {
  return <nav aria-label="Main navigation" className="main-navigation">
    {mainItems.map(item => <Button key={item.id} href={item.href} variant="text" color="inherit" size="small"
      aria-current={currentPath === item.href ? 'page' : undefined}>{item.label}</Button>)}
  </nav>;
}

export function MobileNavigation({ items = mainItems, activeId, title, label, iconOnly = false, disabled = false }: {
  items?: DocSidebarItem[]; activeId?: string; title: string; label: string; iconOnly?: boolean; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = { type: 'button' as const, 'aria-label': label, 'aria-haspopup': 'dialog' as const,
    'aria-expanded': open, disabled, onClick: () => setOpen(true) };
  return <>
    {iconOnly ? <IconButton {...trigger}><MenuIcon /></IconButton> : <Button {...trigger} variant="text" startIcon={<MenuIcon />}>{label}</Button>}
    <Drawer open={open} onClose={() => setOpen(false)} title={title} closeIcon={<CloseIcon />}
      anchor="left" width="min(360px, 100vw)" PaperProps={{ role: 'dialog', 'aria-label': title, 'aria-modal': true }}>
      <nav aria-label={title}><DocSidebar items={items} activeId={activeId} /></nav>
    </Drawer>
  </>;
}

// Both islands share one inert payload. Their SSR previews still receive the original items.
const manualId = 'kysera-manual-items';
const manuals = new WeakMap<HTMLScriptElement, DocSidebarItem[]>();

export function ManualNavigationData({ items }: { items: DocSidebarItem[] }) {
  const data = serializeIslandProps({ items }).replaceAll('<', '\\u003c');
  return <script type="application/json" id={manualId}>{data}</script>;
}

function validItem(item: unknown): item is DocSidebarItem {
  return (
    item !== null && typeof item === 'object' &&
    'id' in item && typeof item.id === 'string' &&
    'label' in item && typeof item.label === 'string' &&
    (!('href' in item) || typeof item.href === 'string') &&
    (!('children' in item) || (Array.isArray(item.children) && item.children.every(validItem)))
  );
}

function manualItems() {
  const source = document.getElementById(manualId);
  if (!(source instanceof HTMLScriptElement) || source.type !== 'application/json') {
    throw new Error('Missing Kysera manual navigation');
  }
  const cached = manuals.get(source);
  if (cached) return cached;
  const { items } = parseIslandProps(source.textContent ?? '');
  if (!Array.isArray(items) || !items.every(validItem)) throw new Error('Invalid Kysera manual navigation');
  manuals.set(source, items);
  return items;
}

type ManualProps = { activeId: string; title: string };

export function ManualSidebar(props: ManualProps) {
  return <DocSidebar {...props} items={manualItems()} />;
}

export function MobileManual(props: ManualProps & { label: string }) {
  return <MobileNavigation {...props} items={manualItems()} />;
}
