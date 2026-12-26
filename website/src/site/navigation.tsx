import React, { useState } from 'react';
import { Drawer } from '@omnitron-dev/prism/components';
import { Button, IconButton } from '@omnitron-dev/prism/ui';
import { MenuIcon, CloseIcon } from '@omnitron-dev/prism/icons';
import sidebars from '../data/sidebars.json' with { type: 'json' };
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

// Both the SSR layout and the client import the same immutable navigation.
// Labels are editorial. Resolve local document paths once, then check them
// against Lumen's actual routes while building each locale.
type ManualEntry = {
  type: string;
  label: string;
  id?: string;
  href?: string;
  items?: ManualEntry[];
};

function sidebar(entries: ManualEntry[], parent = 'root'): DocSidebarItem[] {
  return entries.map((entry, index) => {
    const id = `${parent}/${index}`;
    const { label, href } = entry;
    if (entry.type === 'category' && entry.items) {
      return { id, label, children: [
        ...(href ? [{ id: href, label: 'Overview', href }] : []),
        ...sidebar(entry.items, id),
      ] };
    }
    if (entry.type === 'doc' && entry.id) {
      const route = '/docs/' + entry.id.replace(/\/index$/, '');
      return { id: route, href: route, label };
    }
    if (entry.type === 'link' && href) return { id, href, label };
    throw new Error('Invalid sidebar entry: ' + id);
  });
}

export const manual = sidebar(sidebars.docs);

type ManualProps = { activeId: string; title: string };

export function ManualSidebar(props: ManualProps) {
  return <DocSidebar {...props} items={manual} />;
}

export function MobileManual(props: ManualProps & { label: string }) {
  return <MobileNavigation {...props} items={manual} />;
}
