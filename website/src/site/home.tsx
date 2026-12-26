import React from 'react';
import { renderCodeBlockHtml } from '@omnitron-dev/lumen-ast';
import { Button, Link } from '@omnitron-dev/prism/ui';
import { ArrowIcon } from './icons.tsx';
import { HOME_COPY } from './home-locales.ts';
import { localizeRoute, pageHref, type SiteLocale } from './i18n.ts';
import corePackage from '../../../packages/core/package.json' with { type: 'json' };

const example = `import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const db = await createExecutor(kysely, [
  softDeletePlugin({ tables: ['users'] })
])

const users = await db
  .selectFrom('users')
  .select(['id', 'name'])
  .orderBy('name')
  .execute()`;

const repositoryCode = `const users = orm.createRepository(exec =>
  createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUser) }
  })
)`;

const dalCode = `const byEmail = createQuery(
  (ctx: DbContext<DB>, email: string) =>
    ctx.db.selectFrom('users')
      .selectAll()
      .where('email', '=', email)
      .executeTakeFirst()
)`;

function Code({ source }: { source: string }) {
  return <div className="sample-code" dangerouslySetInnerHTML={{ __html: renderCodeBlockHtml(source, 'typescript') }} />;
}

export function Home({ locale = 'en' }: { locale?: SiteLocale }) {
  const copy = HOME_COPY[locale];
  const link = (route: string) => pageHref(localizeRoute(route, locale));
  const patterns = [
    {
      id: 'repository',
      label: copy.repositoryLabel,
      body: copy.repositoryBody,
      href: link('/docs/core-concepts/repository-pattern'),
      code: repositoryCode,
    },
    {
      id: 'dal',
      label: copy.dalLabel,
      body: copy.dalBody,
      href: link('/docs/api/dal'),
      code: dalCode,
    },
  ];

  return (
    <main id="main-content" className="landing" tabIndex={-1}>
      <section className="hero">
        <div className="intro">
          <Link className="release" href={`https://github.com/kysera-dev/kysera/releases/tag/v${corePackage.version}`}>
            Kysera {corePackage.version} <span>TypeScript · ESM</span>
          </Link>
          <h1>
            {copy.h1Prefix}
            <em>{copy.h1Em}</em>
            {copy.h1Suffix}
          </h1>
          <p>{copy.heroLead}</p>
          <div className="hero-actions">
            <Button component="a" href={link('/docs/getting-started')} variant="contained" size="large" endIcon={<ArrowIcon />}>
              {copy.ctaStart}
            </Button>
            <Button component="a" href={link('/docs/api/overview')} variant="outlined" size="large">
              {copy.ctaApi}
            </Button>
          </div>
        </div>
        <div className="editor">
          <div className="editor-head">
            <span>users.ts</span>
            <span>TypeScript</span>
          </div>
          <Code source={example} />
          <div className="editor-result">
            <span className="tree-line" aria-hidden="true">└─</span> <code>deleted_at IS NULL</code>{' '}
            <Link href={link('/docs/plugins/soft-delete')}>{copy.howItWorks}</Link>
          </div>
        </div>
      </section>
      <div className="databases">
        <Link href={link('/docs/api/dialects')}>{copy.sqlDialects}</Link>
        {['PostgreSQL', 'MySQL', 'SQLite', 'SQL Server'].map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <section className="chapter">
        <p className="chapter-tag">{copy.chapter1Tag}</p>
        <h2>{copy.chapter1Title}</h2>
        <div className="patterns">
          {patterns.map((pattern) => (
            <article key={pattern.id}>
              <h3>
                <Link href={pattern.href}>{pattern.label} →</Link>
              </h3>
              <p>{pattern.body}</p>
              <Code source={pattern.code} />
            </article>
          ))}
        </div>
        <Link href={link('/docs/guides/dal-vs-repository')}>{copy.comparePatterns}</Link>
      </section>
      <section className="chapter">
        <p className="chapter-tag">{copy.chapter2Tag}</p>
        <h2>{copy.chapter2Title}</h2>
        <div className="guides">
          {copy.guides.map(([label, desc, url]) => (
            <a href={link(url)} key={url}>
              <h3>
                {label}
                <span aria-hidden="true">↗</span>
              </h3>
              <p>{desc}</p>
            </a>
          ))}
        </div>
      </section>
    </main>
  );
}
