import React from 'react'
import { renderCodeBlockHtml } from '@omnitron-dev/lumen-ast'
import { Button, Link } from '@omnitron-dev/prism/ui'
import { ArrowIcon } from './icons.tsx'
import corePackage from '../../../packages/core/package.json' with { type: 'json' }

const example = `import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const db = await createExecutor(kysely, [
  softDeletePlugin({ tables: ['users'] })
])

const users = await db
  .selectFrom('users')
  .select(['id', 'name'])
  .orderBy('name')
  .execute()`

const patterns = [
  {
    id: 'repository',
    label: 'Repository',
    body: 'Validate input at the repository boundary. Use the same executor for reads, writes and transactions.',
    href: '/docs/core-concepts/repository-pattern',
    code: `const users = orm.createRepository(exec =>
  createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUser) }
  })
)`
  },
  {
    id: 'dal',
    label: 'Functional DAL',
    body: 'Give a query its parameters and a typed context. Pass a transaction context when it belongs to a larger operation.',
    href: '/docs/api/dal',
    code: `const byEmail = createQuery(
  (ctx: DbContext<DB>, email: string) =>
    ctx.db.selectFrom('users')
      .selectAll()
      .where('email', '=', email)
      .executeTakeFirst()
)`
  }
]
const guides = [
  ['Soft delete', 'Filter archived rows and restore them when needed.', '/docs/plugins/soft-delete'],
  ['Row-level security', 'Scope reads and mutations to a tenant.', '/docs/plugins/rls'],
  ['Audit trail', 'Record the changes made by repositories.', '/docs/plugins/audit'],
  ['Timestamps', 'Maintain creation and modification times.', '/docs/plugins/timestamps'],
  ['Transactions', 'Carry query policies across transaction boundaries.', '/docs/core-concepts/transactions'],
  ['Migrations', 'Track schema revisions and plan a rollback.', '/docs/api/migrations'],
  ['CLI', 'Initialize a project and inspect its configuration.', '/docs/cli/overview'],
  ['Testing', 'Set up fixtures and isolate database tests.', '/docs/api/testing'],
  ['Production', 'Check connections and diagnose failures.', '/docs/guides/production']
]
function Code({ source }: { source: string }) {
  return <div className="sample-code" dangerouslySetInnerHTML={{ __html: renderCodeBlockHtml(source, 'typescript') }} />
}
export function Home() {
  return (
    <main id="main-content" className="landing" tabIndex={-1}>
      <section className="hero">
        <div className="intro">
          <Link className="release" href={`https://github.com/kysera-dev/kysera/releases/tag/v${corePackage.version}`}>Kysera {corePackage.version} <span>TypeScript · ESM</span></Link>
          <h1>Type-safe data access for <em>Kysely.</em></h1>
          <p>Build repositories and queries on the same executor. Apply soft delete and row-level security where the SQL takes shape.</p>
          <div className="hero-actions">
            <Button component="a" href="/docs/getting-started" variant="contained" size="large" endIcon={<ArrowIcon />}>Get started</Button>
            <Button component="a" href="/docs/api/overview" variant="outlined" size="large">API reference</Button>
          </div>
        </div>
        <div className="editor">
          <div className="editor-head"><span>users.ts</span><span>TypeScript</span></div>
          <Code source={example} />
          <div className="editor-result"><span className="tree-line" aria-hidden="true">└─</span> <code>deleted_at IS NULL</code> <Link href="/docs/plugins/soft-delete">How it works →</Link></div>
        </div>
      </section>
      <div className="databases">
        <Link href="/docs/api/dialects">SQL dialects</Link>
        {['PostgreSQL', 'MySQL', 'SQLite', 'SQL Server'].map(name => <span key={name}>{name}</span>)}
      </div>
      <section className="chapter">
        <p className="chapter-tag">01 / Query patterns</p>
        <h2>One executor, two ways to work</h2>
        <div className="patterns">
          {patterns.map(pattern => <article key={pattern.id}>
            <h3><Link href={pattern.href}>{pattern.label} →</Link></h3>
            <p>{pattern.body}</p>
            <Code source={pattern.code} />
          </article>)}
        </div>
        <Link href="/docs/guides/dal-vs-repository">Compare query patterns in one application →</Link>
      </section>
      <section className="chapter">
        <p className="chapter-tag">02 / Field guide</p>
        <h2>From a first query to production</h2>
        <div className="guides">
          {guides.map(([label, desc, url]) => <a href={url} key={url}>
            <h3>{label}<span aria-hidden="true">↗</span></h3>
            <p>{desc}</p>
          </a>)}
        </div>
      </section>
    </main>
  )
}
