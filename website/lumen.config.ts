import { defineLumenConfig } from '@omnitron-dev/lumen';

import { SiteLayout } from './src/site/layout.tsx';
import sidebars from './src/data/sidebars.json' with { type: 'json' };

export default defineLumenConfig({
  title: 'Kysera',
  tagline: 'Type-safe data access for Kysely.',
  url: 'https://kysera.dev',
  baseUrl: '/',
  srcDir: 'docs',
  pagesDir: 'pages',
  publicDir: 'static',
  outDir: process.env.LUMEN_OUT_DIR || 'build',
  clientEntry: 'src/site/client.tsx',
  trailingSlash: false,
  externalSsrStyles: true,
  singleClientStylesheet: true,
  compactCodeLines: true,
  cacheSsrThemes: true,
  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',
  sidebars,
  theme: { defaultMode: 'dark', layout: SiteLayout },
});
