// Logical document paths have no trailing slash. Published directory
// URLs must match static Pages routes on the first request without collisions.
export const TRAILING_SLASH = true;

export function pageHref(route: string): string {
  return TRAILING_SLASH && !route.endsWith('/') && !route.endsWith('.html') ? route + '/' : route;
}

export const SUPPORTED_LOCALES = [
  'en',
  'ru',
  'uk',
  'es',
  'fr',
  'de',
  'ja',
  'zh',
  'pt-br',
  'ko',
  'zh-tw',
  'pl',
  'it',
  'tr',
  'vi',
  'id',
] as const;
export type SiteLocale = (typeof SUPPORTED_LOCALES)[number];

export const TRANSLATED_LOCALES = [
  'ru',
  'uk',
  'es',
  'fr',
  'de',
  'ja',
  'zh',
  'pt-br',
  'ko',
  'zh-tw',
  'pl',
  'it',
  'tr',
  'vi',
  'id',
] as const;
export type TranslatedLocale = (typeof TRANSLATED_LOCALES)[number];

export interface LocaleInfo {
  code: SiteLocale;
  shortLabel: string;
  nativeName: string;
  hrefLang: string;
}

export const LOCALE_INFO: Record<SiteLocale, LocaleInfo> = {
  en: { code: 'en', shortLabel: 'EN', nativeName: 'English', hrefLang: 'en' },
  ru: { code: 'ru', shortLabel: 'RU', nativeName: 'Русский', hrefLang: 'ru' },
  uk: { code: 'uk', shortLabel: 'UK', nativeName: 'Українська', hrefLang: 'uk' },
  es: { code: 'es', shortLabel: 'ES', nativeName: 'Español', hrefLang: 'es' },
  fr: { code: 'fr', shortLabel: 'FR', nativeName: 'Français', hrefLang: 'fr' },
  de: { code: 'de', shortLabel: 'DE', nativeName: 'Deutsch', hrefLang: 'de' },
  ja: { code: 'ja', shortLabel: 'JA', nativeName: '日本語', hrefLang: 'ja' },
  zh: { code: 'zh', shortLabel: 'ZH', nativeName: '中文', hrefLang: 'zh' },
  'pt-br': { code: 'pt-br', shortLabel: 'PT-BR', nativeName: 'Português (BR)', hrefLang: 'pt-br' },
  ko: { code: 'ko', shortLabel: 'KO', nativeName: '한국어', hrefLang: 'ko' },
  'zh-tw': { code: 'zh-tw', shortLabel: 'ZH-TW', nativeName: '繁體中文', hrefLang: 'zh-tw' },
  pl: { code: 'pl', shortLabel: 'PL', nativeName: 'Polski', hrefLang: 'pl' },
  it: { code: 'it', shortLabel: 'IT', nativeName: 'Italiano', hrefLang: 'it' },
  tr: { code: 'tr', shortLabel: 'TR', nativeName: 'Türkçe', hrefLang: 'tr' },
  vi: { code: 'vi', shortLabel: 'VI', nativeName: 'Tiếng Việt', hrefLang: 'vi' },
  id: { code: 'id', shortLabel: 'ID', nativeName: 'Bahasa Indonesia', hrefLang: 'id' },
};

const ROUTE_LOCALES: readonly TranslatedLocale[] = [...TRANSLATED_LOCALES].sort((a, b) => b.length - a.length);

export function resolveLocale(raw?: string | null): SiteLocale {
  if (!raw) return 'en';
  const normalized = raw.toLowerCase().replace(/_/g, '-');
  if ((SUPPORTED_LOCALES as readonly string[]).includes(normalized)) return normalized as SiteLocale;
  if (normalized === 'zh-hant' || normalized === 'zh-hk' || normalized === 'zh-mo') return 'zh-tw';
  if (normalized === 'pt' || normalized.startsWith('pt-')) return 'pt-br';
  const primary = normalized.split('-')[0];
  return (SUPPORTED_LOCALES as readonly string[]).includes(primary) ? (primary as SiteLocale) : 'en';
}

export function localeFromRoute(routePath?: string | null): SiteLocale {
  if (!routePath) return 'en';
  for (const loc of ROUTE_LOCALES) {
    if (routePath === `/${loc}` || routePath.startsWith(`/${loc}/`)) return loc;
  }
  return 'en';
}

export function localePrefix(locale: SiteLocale): string {
  return locale === 'en' ? '' : `/${locale}`;
}

export function stripLocalePrefix(route: string): string {
  for (const loc of ROUTE_LOCALES) {
    if (route === `/${loc}` || route === `/${loc}/`) return '/';
    if (route.startsWith(`/${loc}/`)) return route.slice(loc.length + 1);
  }
  return route;
}

export function localizeRoute(route: string, locale: SiteLocale): string {
  const base = stripLocalePrefix(route);
  if (locale === 'en') return base;
  if (base === '/') return `/${locale}`;
  return `/${locale}${base}`;
}

export function localePageHref(currentPath: string, locale: SiteLocale): string {
  return pageHref(localizeRoute(currentPath, locale));
}

// Each locale preserves identical heading IDs. Read the live URL when a menu
// opens so switching languages keeps the current section anchor and query.
export function localeSwitchHref(route: string): string {
  if (typeof window === 'undefined') return route;
  return route + window.location.search + window.location.hash;
}

export interface SiteStrings {
  mainNavAria: string;
  mobileNavTitle: string;
  openNav: string;
  closeNav: string;
  browseDocs: string;
  manualTitle: string;
  docSectionsAria: string;
  searchLabel: string;
  searchButtonFull: string;
  themeLabel: string;
  themeLight: string;
  themeDark: string;
  themeSystem: string;
  localeAria: string;
  overviewLabel: string;
  navLabels: {
    docs: string;
    concepts: string;
    plugins: string;
    api: string;
    cli: string;
    examples: string;
  };
}

export const SITE_STRINGS: Record<SiteLocale, SiteStrings> = {
  en: {
    mainNavAria: 'Main navigation',
    mobileNavTitle: 'Navigation',
    openNav: 'Open navigation',
    closeNav: 'Close navigation',
    browseDocs: 'Browse documentation',
    manualTitle: 'Kysera documentation',
    docSectionsAria: 'Documentation sections',
    searchLabel: 'Search',
    searchButtonFull: 'Search all documentation',
    themeLabel: 'Color theme',
    themeLight: 'Light',
    themeDark: 'Dark',
    themeSystem: 'System',
    localeAria: 'Language',
    overviewLabel: 'Overview',
    navLabels: { docs: 'Docs', concepts: 'Concepts', plugins: 'Plugins', api: 'API', cli: 'CLI', examples: 'Examples' },
  },
  ru: {
    mainNavAria: 'Основная навигация',
    mobileNavTitle: 'Навигация',
    openNav: 'Открыть навигацию',
    closeNav: 'Закрыть меню',
    browseDocs: 'Разделы документации',
    manualTitle: 'Документация Kysera',
    docSectionsAria: 'Разделы документации',
    searchLabel: 'Поиск',
    searchButtonFull: 'Искать по всей документации',
    themeLabel: 'Тема оформления',
    themeLight: 'Светлая',
    themeDark: 'Тёмная',
    themeSystem: 'Системная',
    localeAria: 'Язык интерфейса',
    overviewLabel: 'Обзор',
    navLabels: { docs: 'Документация', concepts: 'Концепции', plugins: 'Плагины', api: 'API', cli: 'CLI', examples: 'Примеры' },
  },
  uk: {
    mainNavAria: 'Основна навігація',
    mobileNavTitle: 'Навігація',
    openNav: 'Відкрити навігацію',
    closeNav: 'Закрити меню',
    browseDocs: 'Розділи документації',
    manualTitle: 'Документація Kysera',
    docSectionsAria: 'Розділи документації',
    searchLabel: 'Пошук',
    searchButtonFull: 'Шукати по всій документації',
    themeLabel: 'Тема оформлення',
    themeLight: 'Світла',
    themeDark: 'Темна',
    themeSystem: 'Системна',
    localeAria: 'Мова інтерфейсу',
    overviewLabel: 'Огляд',
    navLabels: { docs: 'Документація', concepts: 'Концепції', plugins: 'Плагіни', api: 'API', cli: 'CLI', examples: 'Приклади' },
  },
  es: {
    mainNavAria: 'Navegación principal',
    mobileNavTitle: 'Navegación',
    openNav: 'Abrir navegación',
    closeNav: 'Cerrar menú',
    browseDocs: 'Explorar documentación',
    manualTitle: 'Documentación de Kysera',
    docSectionsAria: 'Secciones de documentación',
    searchLabel: 'Buscar',
    searchButtonFull: 'Buscar en toda la documentación',
    themeLabel: 'Tema de color',
    themeLight: 'Claro',
    themeDark: 'Oscuro',
    themeSystem: 'Sistema',
    localeAria: 'Idioma',
    overviewLabel: 'Resumen',
    navLabels: { docs: 'Docs', concepts: 'Conceptos', plugins: 'Plugins', api: 'API', cli: 'CLI', examples: 'Ejemplos' },
  },
  fr: {
    mainNavAria: 'Navigation principale',
    mobileNavTitle: 'Navigation',
    openNav: 'Ouvrir la navigation',
    closeNav: 'Fermer le menu',
    browseDocs: 'Parcourir la documentation',
    manualTitle: 'Documentation Kysera',
    docSectionsAria: 'Sections de la documentation',
    searchLabel: 'Rechercher',
    searchButtonFull: 'Rechercher dans toute la documentation',
    themeLabel: 'Thème de couleur',
    themeLight: 'Clair',
    themeDark: 'Sombre',
    themeSystem: 'Système',
    localeAria: 'Langue',
    overviewLabel: 'Aperçu',
    navLabels: { docs: 'Docs', concepts: 'Concepts', plugins: 'Plugins', api: 'API', cli: 'CLI', examples: 'Exemples' },
  },
  de: {
    mainNavAria: 'Hauptnavigation',
    mobileNavTitle: 'Navigation',
    openNav: 'Navigation öffnen',
    closeNav: 'Menü schließen',
    browseDocs: 'Dokumentation erkunden',
    manualTitle: 'Kysera-Dokumentation',
    docSectionsAria: 'Dokumentationsabschnitte',
    searchLabel: 'Suche',
    searchButtonFull: 'Gesamte Dokumentation durchsuchen',
    themeLabel: 'Farbschema',
    themeLight: 'Hell',
    themeDark: 'Dunkel',
    themeSystem: 'System',
    localeAria: 'Sprache',
    overviewLabel: 'Überblick',
    navLabels: { docs: 'Doku', concepts: 'Konzepte', plugins: 'Plugins', api: 'API', cli: 'CLI', examples: 'Beispiele' },
  },
  ja: {
    mainNavAria: 'メインナビゲーション',
    mobileNavTitle: 'ナビゲーション',
    openNav: 'ナビゲーションを開く',
    closeNav: 'メニューを閉じる',
    browseDocs: 'ドキュメント一覧',
    manualTitle: 'Kysera ドキュメント',
    docSectionsAria: 'ドキュメントセクション',
    searchLabel: '検索',
    searchButtonFull: '全ドキュメントを検索',
    themeLabel: 'カラーテーマ',
    themeLight: 'ライト',
    themeDark: 'ダーク',
    themeSystem: 'システム',
    localeAria: '言語',
    overviewLabel: '概要',
    navLabels: { docs: 'ドキュメント', concepts: '基本概念', plugins: 'プラグイン', api: 'API', cli: 'CLI', examples: 'サンプル' },
  },
  zh: {
    mainNavAria: '主导航',
    mobileNavTitle: '导航',
    openNav: '打开导航',
    closeNav: '关闭菜单',
    browseDocs: '浏览文档',
    manualTitle: 'Kysera 文档',
    docSectionsAria: '文档栏目',
    searchLabel: '搜索',
    searchButtonFull: '搜索全部文档',
    themeLabel: '配色主题',
    themeLight: '浅色',
    themeDark: '深色',
    themeSystem: '跟随系统',
    localeAria: '语言',
    overviewLabel: '概览',
    navLabels: { docs: '文档', concepts: '核心概念', plugins: '插件', api: 'API', cli: 'CLI', examples: '示例' },
  },
  'pt-br': {
    mainNavAria: 'Navegação principal',
    mobileNavTitle: 'Navegação',
    openNav: 'Abrir navegação',
    closeNav: 'Fechar menu',
    browseDocs: 'Explorar documentação',
    manualTitle: 'Documentação do Kysera',
    docSectionsAria: 'Seções da documentação',
    searchLabel: 'Pesquisar',
    searchButtonFull: 'Pesquisar em toda a documentação',
    themeLabel: 'Tema de cor',
    themeLight: 'Claro',
    themeDark: 'Escuro',
    themeSystem: 'Sistema',
    localeAria: 'Idioma',
    overviewLabel: 'Visão geral',
    navLabels: { docs: 'Docs', concepts: 'Conceitos', plugins: 'Plugins', api: 'API', cli: 'CLI', examples: 'Exemplos' },
  },
  ko: {
    mainNavAria: '주 탐색',
    mobileNavTitle: '탐색',
    openNav: '탐색 열기',
    closeNav: '메뉴 닫기',
    browseDocs: '문서 둘러보기',
    manualTitle: 'Kysera 문서',
    docSectionsAria: '문서 섹션',
    searchLabel: '검색',
    searchButtonFull: '전체 문서 검색',
    themeLabel: '색상 테마',
    themeLight: '라이트',
    themeDark: '다크',
    themeSystem: '시스템',
    localeAria: '언어',
    overviewLabel: '개요',
    navLabels: { docs: '문서', concepts: '핵심 개념', plugins: '플러그인', api: 'API', cli: 'CLI', examples: '예제' },
  },
  'zh-tw': {
    mainNavAria: '主導覽',
    mobileNavTitle: '導覽',
    openNav: '開啟導覽',
    closeNav: '關閉選單',
    browseDocs: '瀏覽文件',
    manualTitle: 'Kysera 文件',
    docSectionsAria: '文件章節',
    searchLabel: '搜尋',
    searchButtonFull: '搜尋全部文件',
    themeLabel: '色彩主題',
    themeLight: '淺色',
    themeDark: '深色',
    themeSystem: '跟隨系統',
    localeAria: '語言',
    overviewLabel: '概覽',
    navLabels: { docs: '文件', concepts: '核心概念', plugins: '外掛', api: 'API', cli: 'CLI', examples: '範例' },
  },
  pl: {
    mainNavAria: 'Nawigacja główna',
    mobileNavTitle: 'Nawigacja',
    openNav: 'Otwórz nawigację',
    closeNav: 'Zamknij menu',
    browseDocs: 'Przeglądaj dokumentację',
    manualTitle: 'Dokumentacja Kysera',
    docSectionsAria: 'Sekcje dokumentacji',
    searchLabel: 'Szukaj',
    searchButtonFull: 'Przeszukaj całą dokumentację',
    themeLabel: 'Motyw kolorystyczny',
    themeLight: 'Jasny',
    themeDark: 'Ciemny',
    themeSystem: 'Systemowy',
    localeAria: 'Język',
    overviewLabel: 'Przegląd',
    navLabels: { docs: 'Dokumentacja', concepts: 'Koncepcje', plugins: 'Wtyczki', api: 'API', cli: 'CLI', examples: 'Przykłady' },
  },
  it: {
    mainNavAria: 'Navigazione principale',
    mobileNavTitle: 'Navigazione',
    openNav: 'Apri navigazione',
    closeNav: 'Chiudi menu',
    browseDocs: 'Esplora documentazione',
    manualTitle: 'Documentazione Kysera',
    docSectionsAria: 'Sezioni della documentazione',
    searchLabel: 'Cerca',
    searchButtonFull: 'Cerca in tutta la documentazione',
    themeLabel: 'Tema cromatico',
    themeLight: 'Chiaro',
    themeDark: 'Scuro',
    themeSystem: 'Sistema',
    localeAria: 'Lingua',
    overviewLabel: 'Panoramica',
    navLabels: { docs: 'Docs', concepts: 'Concetti', plugins: 'Plugin', api: 'API', cli: 'CLI', examples: 'Esempi' },
  },
  tr: {
    mainNavAria: 'Ana gezinme',
    mobileNavTitle: 'Gezinme',
    openNav: 'Gezinmeyi aç',
    closeNav: 'Menüyü kapat',
    browseDocs: 'Belgelere göz at',
    manualTitle: 'Kysera belgeleri',
    docSectionsAria: 'Belge bölümleri',
    searchLabel: 'Ara',
    searchButtonFull: 'Tüm belgelerde ara',
    themeLabel: 'Renk teması',
    themeLight: 'Açık',
    themeDark: 'Koyu',
    themeSystem: 'Sistem',
    localeAria: 'Dil',
    overviewLabel: 'Genel bakış',
    navLabels: { docs: 'Belgeler', concepts: 'Kavramlar', plugins: 'Eklentiler', api: 'API', cli: 'CLI', examples: 'Örnekler' },
  },
  vi: {
    mainNavAria: 'Điều hướng chính',
    mobileNavTitle: 'Điều hướng',
    openNav: 'Mở điều hướng',
    closeNav: 'Đóng trình đơn',
    browseDocs: 'Duyệt tài liệu',
    manualTitle: 'Tài liệu Kysera',
    docSectionsAria: 'Các mục tài liệu',
    searchLabel: 'Tìm kiếm',
    searchButtonFull: 'Tìm kiếm toàn bộ tài liệu',
    themeLabel: 'Chủ đề màu',
    themeLight: 'Sáng',
    themeDark: 'Tối',
    themeSystem: 'Hệ thống',
    localeAria: 'Ngôn ngữ',
    overviewLabel: 'Tổng quan',
    navLabels: { docs: 'Tài liệu', concepts: 'Khái niệm', plugins: 'Plugin', api: 'API', cli: 'CLI', examples: 'Ví dụ' },
  },
  id: {
    mainNavAria: 'Navigasi utama',
    mobileNavTitle: 'Navigasi',
    openNav: 'Buka navigasi',
    closeNav: 'Tutup menu',
    browseDocs: 'Telusuri dokumentasi',
    manualTitle: 'Dokumentasi Kysera',
    docSectionsAria: 'Bagian dokumentasi',
    searchLabel: 'Cari',
    searchButtonFull: 'Cari di seluruh dokumentasi',
    themeLabel: 'Tema warna',
    themeLight: 'Terang',
    themeDark: 'Gelap',
    themeSystem: 'Sistem',
    localeAria: 'Bahasa',
    overviewLabel: 'Ringkasan',
    navLabels: { docs: 'Dokumentasi', concepts: 'Konsep', plugins: 'Plugin', api: 'API', cli: 'CLI', examples: 'Contoh' },
  },
};

// Keep server-rendered copy separate so the client bundle only ships interactive strings.
export interface DocumentStrings {
  skipToContent: string;
  homeAria: string;
  onThisPage: string;
  pageSectionsAria: string;
  documentationLabel: string;
  paginationAria: string;
  previous: string;
  next: string;
  readMarkdown: string;
  agentIndex: string;
  footer: {
    copyright: string;
    learnTitle: string;
    gettingStarted: string;
    coreConcepts: string;
    examples: string;
    referenceTitle: string;
    api: string;
    cli: string;
    plugins: string;
    projectTitle: string;
    github: string;
    kysely: string;
    markdownIndex: string;
    builtWithLumen: string;
  };
}

export const DOCUMENT_STRINGS: Record<SiteLocale, DocumentStrings> = {
  en: {
    skipToContent: 'Skip to content',
    homeAria: 'Kysera home',
    onThisPage: 'ON THIS PAGE',
    pageSectionsAria: 'Page sections',
    documentationLabel: 'Documentation',
    paginationAria: 'Docs pagination',
    previous: 'Previous',
    next: 'Next',
    readMarkdown: 'Read Markdown ↗',
    agentIndex: 'Agent index ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: 'Learn',
      gettingStarted: 'Getting started',
      coreConcepts: 'Core concepts',
      examples: 'Examples',
      referenceTitle: 'Reference',
      api: 'API',
      cli: 'CLI',
      plugins: 'Plugins',
      projectTitle: 'Project',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Markdown index',
      builtWithLumen: 'Built with Lumen ↗',
    },
  },
  ru: {
    skipToContent: 'Перейти к содержимому',
    homeAria: 'Kysera — главная',
    onThisPage: 'НА ЭТОЙ СТРАНИЦЕ',
    pageSectionsAria: 'Разделы страницы',
    documentationLabel: 'Документация',
    paginationAria: 'Переходы между страницами документации',
    previous: 'Назад',
    next: 'Далее',
    readMarkdown: 'Открыть Markdown ↗',
    agentIndex: 'Индекс для агентов ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: 'Обучение',
      gettingStarted: 'Быстрый старт',
      coreConcepts: 'Ключевые концепции',
      examples: 'Примеры',
      referenceTitle: 'Справочник',
      api: 'API',
      cli: 'CLI',
      plugins: 'Плагины',
      projectTitle: 'Проект',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Индекс Markdown',
      builtWithLumen: 'Собрано на Lumen ↗',
    },
  },
  uk: {
    skipToContent: 'Перейти до вмісту',
    homeAria: 'Kysera — головна',
    onThisPage: 'НА ЦІЙ СТОРІНЦІ',
    pageSectionsAria: 'Розділи сторінки',
    documentationLabel: 'Документація',
    paginationAria: 'Переходи між сторінками документації',
    previous: 'Назад',
    next: 'Далі',
    readMarkdown: 'Відкрити Markdown ↗',
    agentIndex: 'Індекс для агентів ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: 'Навчання',
      gettingStarted: 'Швидкий старт',
      coreConcepts: 'Ключові концепції',
      examples: 'Приклади',
      referenceTitle: 'Довідник',
      api: 'API',
      cli: 'CLI',
      plugins: 'Плагіни',
      projectTitle: 'Проєкт',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Індекс Markdown',
      builtWithLumen: 'Створено на Lumen ↗',
    },
  },
  es: {
    skipToContent: 'Saltar al contenido',
    homeAria: 'Inicio de Kysera',
    onThisPage: 'EN ESTA PÁGINA',
    pageSectionsAria: 'Secciones de la página',
    documentationLabel: 'Documentación',
    paginationAria: 'Paginación de la documentación',
    previous: 'Anterior',
    next: 'Siguiente',
    readMarkdown: 'Leer en Markdown ↗',
    agentIndex: 'Índice para agentes ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: 'Aprender',
      gettingStarted: 'Primeros pasos',
      coreConcepts: 'Conceptos básicos',
      examples: 'Ejemplos',
      referenceTitle: 'Referencia',
      api: 'API',
      cli: 'CLI',
      plugins: 'Plugins',
      projectTitle: 'Proyecto',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Índice Markdown',
      builtWithLumen: 'Creado con Lumen ↗',
    },
  },
  fr: {
    skipToContent: 'Aller au contenu',
    homeAria: 'Accueil Kysera',
    onThisPage: 'SUR CETTE PAGE',
    pageSectionsAria: 'Sections de la page',
    documentationLabel: 'Documentation',
    paginationAria: 'Pagination de la documentation',
    previous: 'Précédent',
    next: 'Suivant',
    readMarkdown: 'Lire en Markdown ↗',
    agentIndex: 'Index pour agents ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: 'Apprendre',
      gettingStarted: 'Démarrage rapide',
      coreConcepts: 'Concepts clés',
      examples: 'Exemples',
      referenceTitle: 'Référence',
      api: 'API',
      cli: 'CLI',
      plugins: 'Plugins',
      projectTitle: 'Projet',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Index Markdown',
      builtWithLumen: 'Construit avec Lumen ↗',
    },
  },
  de: {
    skipToContent: 'Zum Inhalt springen',
    homeAria: 'Kysera Startseite',
    onThisPage: 'AUF DIESER SEITE',
    pageSectionsAria: 'Seitenabschnitte',
    documentationLabel: 'Dokumentation',
    paginationAria: 'Seitennavigation der Dokumentation',
    previous: 'Zurück',
    next: 'Weiter',
    readMarkdown: 'Als Markdown lesen ↗',
    agentIndex: 'Agenten-Index ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: 'Lernen',
      gettingStarted: 'Erste Schritte',
      coreConcepts: 'Kernkonzepte',
      examples: 'Beispiele',
      referenceTitle: 'Referenz',
      api: 'API',
      cli: 'CLI',
      plugins: 'Plugins',
      projectTitle: 'Projekt',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Markdown-Index',
      builtWithLumen: 'Erstellt mit Lumen ↗',
    },
  },
  ja: {
    skipToContent: '本文へスキップ',
    homeAria: 'Kysera ホーム',
    onThisPage: 'このページの内容',
    pageSectionsAria: 'ページ内セクション',
    documentationLabel: 'ドキュメント',
    paginationAria: 'ドキュメントのページ移動',
    previous: '前へ',
    next: '次へ',
    readMarkdown: 'Markdown で表示 ↗',
    agentIndex: 'エージェント用インデックス ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: '学ぶ',
      gettingStarted: 'はじめに',
      coreConcepts: '基本概念',
      examples: 'サンプル',
      referenceTitle: 'リファレンス',
      api: 'API',
      cli: 'CLI',
      plugins: 'プラグイン',
      projectTitle: 'プロジェクト',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Markdown インデックス',
      builtWithLumen: 'Lumen で構築 ↗',
    },
  },
  zh: {
    skipToContent: '跳至正文',
    homeAria: 'Kysera 首页',
    onThisPage: '本页目录',
    pageSectionsAria: '页面章节',
    documentationLabel: '文档',
    paginationAria: '文档翻页',
    previous: '上一页',
    next: '下一页',
    readMarkdown: '阅读 Markdown ↗',
    agentIndex: '智能体索引 ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: '学习指南',
      gettingStarted: '快速开始',
      coreConcepts: '核心概念',
      examples: '示例',
      referenceTitle: '参考',
      api: 'API',
      cli: 'CLI',
      plugins: '插件',
      projectTitle: '项目',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Markdown 索引',
      builtWithLumen: '基于 Lumen 构建 ↗',
    },
  },
  'pt-br': {
    skipToContent: 'Pular para o conteúdo',
    homeAria: 'Página inicial do Kysera',
    onThisPage: 'NESTA PÁGINA',
    pageSectionsAria: 'Seções da página',
    documentationLabel: 'Documentação',
    paginationAria: 'Paginação da documentação',
    previous: 'Anterior',
    next: 'Próximo',
    readMarkdown: 'Ler em Markdown ↗',
    agentIndex: 'Índice para agentes ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: 'Aprender',
      gettingStarted: 'Primeiros passos',
      coreConcepts: 'Conceitos fundamentais',
      examples: 'Exemplos',
      referenceTitle: 'Referência',
      api: 'API',
      cli: 'CLI',
      plugins: 'Plugins',
      projectTitle: 'Projeto',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Índice Markdown',
      builtWithLumen: 'Feito com Lumen ↗',
    },
  },
  ko: {
    skipToContent: '본문으로 건너뛰기',
    homeAria: 'Kysera 홈',
    onThisPage: '이 페이지의 목차',
    pageSectionsAria: '페이지 섹션',
    documentationLabel: '문서',
    paginationAria: '문서 페이지 이동',
    previous: '이전',
    next: '다음',
    readMarkdown: 'Markdown으로 보기 ↗',
    agentIndex: '에이전트 색인 ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: '학습',
      gettingStarted: '시작하기',
      coreConcepts: '핵심 개념',
      examples: '예제',
      referenceTitle: '레퍼런스',
      api: 'API',
      cli: 'CLI',
      plugins: '플러그인',
      projectTitle: '프로젝트',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Markdown 색인',
      builtWithLumen: 'Lumen으로 구축 ↗',
    },
  },
  'zh-tw': {
    skipToContent: '跳至正文',
    homeAria: 'Kysera 首頁',
    onThisPage: '本頁目錄',
    pageSectionsAria: '頁面章節',
    documentationLabel: '文件',
    paginationAria: '文件分頁導覽',
    previous: '上一頁',
    next: '下一頁',
    readMarkdown: '閱讀 Markdown ↗',
    agentIndex: '代理程式索引 ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: '學習指南',
      gettingStarted: '快速開始',
      coreConcepts: '核心概念',
      examples: '範例',
      referenceTitle: '參考',
      api: 'API',
      cli: 'CLI',
      plugins: '外掛',
      projectTitle: '專案',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Markdown 索引',
      builtWithLumen: '使用 Lumen 建置 ↗',
    },
  },
  pl: {
    skipToContent: 'Przejdź do treści',
    homeAria: 'Strona główna Kysera',
    onThisPage: 'NA TEJ STRONIE',
    pageSectionsAria: 'Sekcje strony',
    documentationLabel: 'Dokumentacja',
    paginationAria: 'Paginacja dokumentacji',
    previous: 'Poprzednia',
    next: 'Następna',
    readMarkdown: 'Czytaj Markdown ↗',
    agentIndex: 'Indeks dla agentów ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: 'Nauka',
      gettingStarted: 'Pierwsze kroki',
      coreConcepts: 'Kluczowe koncepcje',
      examples: 'Przykłady',
      referenceTitle: 'Dokumentacja',
      api: 'API',
      cli: 'CLI',
      plugins: 'Wtyczki',
      projectTitle: 'Projekt',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Indeks Markdown',
      builtWithLumen: 'Zbudowano z Lumen ↗',
    },
  },
  it: {
    skipToContent: 'Vai al contenuto',
    homeAria: 'Home di Kysera',
    onThisPage: 'IN QUESTA PAGINA',
    pageSectionsAria: 'Sezioni della pagina',
    documentationLabel: 'Documentazione',
    paginationAria: 'Paginazione della documentazione',
    previous: 'Precedente',
    next: 'Successivo',
    readMarkdown: 'Leggi in Markdown ↗',
    agentIndex: 'Indice per agenti ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: 'Impara',
      gettingStarted: 'Per iniziare',
      coreConcepts: 'Concetti chiave',
      examples: 'Esempi',
      referenceTitle: 'Riferimento',
      api: 'API',
      cli: 'CLI',
      plugins: 'Plugin',
      projectTitle: 'Progetto',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Indice Markdown',
      builtWithLumen: 'Creato con Lumen ↗',
    },
  },
  tr: {
    skipToContent: 'İçeriğe atla',
    homeAria: 'Kysera ana sayfa',
    onThisPage: 'BU SAYFADA',
    pageSectionsAria: 'Sayfa bölümleri',
    documentationLabel: 'Belgeler',
    paginationAria: 'Belge sayfalama',
    previous: 'Önceki',
    next: 'Sonraki',
    readMarkdown: 'Markdown olarak oku ↗',
    agentIndex: 'Ajan dizini ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: 'Öğren',
      gettingStarted: 'Başlangıç',
      coreConcepts: 'Temel kavramlar',
      examples: 'Örnekler',
      referenceTitle: 'Başvuru',
      api: 'API',
      cli: 'CLI',
      plugins: 'Eklentiler',
      projectTitle: 'Proje',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Markdown dizini',
      builtWithLumen: 'Lumen ile oluşturuldu ↗',
    },
  },
  vi: {
    skipToContent: 'Chuyển đến nội dung chính',
    homeAria: 'Trang chủ Kysera',
    onThisPage: 'TRÊN TRANG NÀY',
    pageSectionsAria: 'Các mục trong trang',
    documentationLabel: 'Tài liệu',
    paginationAria: 'Phân trang tài liệu',
    previous: 'Trước',
    next: 'Tiếp',
    readMarkdown: 'Đọc Markdown ↗',
    agentIndex: 'Chỉ mục tác tử ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: 'Học tập',
      gettingStarted: 'Bắt đầu nhanh',
      coreConcepts: 'Khái niệm cốt lõi',
      examples: 'Ví dụ',
      referenceTitle: 'Tham chiếu',
      api: 'API',
      cli: 'CLI',
      plugins: 'Plugin',
      projectTitle: 'Dự án',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Chỉ mục Markdown',
      builtWithLumen: 'Xây dựng bằng Lumen ↗',
    },
  },
  id: {
    skipToContent: 'Langsung ke konten',
    homeAria: 'Beranda Kysera',
    onThisPage: 'DI HALAMAN INI',
    pageSectionsAria: 'Bagian halaman',
    documentationLabel: 'Dokumentasi',
    paginationAria: 'Paginasi dokumentasi',
    previous: 'Sebelumnya',
    next: 'Berikutnya',
    readMarkdown: 'Baca Markdown ↗',
    agentIndex: 'Indeks agen ↗',
    footer: {
      copyright: 'Kysera · MIT',
      learnTitle: 'Belajar',
      gettingStarted: 'Mulai cepat',
      coreConcepts: 'Konsep inti',
      examples: 'Contoh',
      referenceTitle: 'Referensi',
      api: 'API',
      cli: 'CLI',
      plugins: 'Plugin',
      projectTitle: 'Proyek',
      github: 'GitHub ↗',
      kysely: 'Kysely ↗',
      markdownIndex: 'Indeks Markdown',
      builtWithLumen: 'Dibangun dengan Lumen ↗',
    },
  },
};
