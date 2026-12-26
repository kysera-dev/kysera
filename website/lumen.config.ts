import { defineLumenConfig } from '@omnitron-dev/lumen';

import { SUPPORTED_LOCALES, TRAILING_SLASH } from './src/site/i18n.ts';
import { translationGate } from './src/site/translations.ts';
import { SiteLayout } from './src/site/layout.tsx';
import sidebars from './src/data/sidebars.json' with { type: 'json' };

export default defineLumenConfig({
  title: 'Kysera',
  tagline: 'Type-safe data access for Kysely.',
  url: process.env.SITE_URL || 'https://kysera.dev',
  baseUrl: process.env.SITE_BASE_URL || '/',
  srcDir: 'docs',
  pagesDir: 'pages',
  publicDir: 'static',
  outDir: process.env.LUMEN_OUT_DIR || 'dist',
  clientEntry: 'src/site/client.tsx',
  locales: {
    defaultLocale: 'en',
    locales: [...SUPPORTED_LOCALES],
  },
  gates: [translationGate],
  trailingSlash: TRAILING_SLASH,
  externalSsrStyles: true,
  singleClientStylesheet: true,
  compactCodeLines: true,
  cacheSsrThemes: true,
  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',
  sidebars,
  theme: { defaultMode: 'dark', layout: SiteLayout },
});
