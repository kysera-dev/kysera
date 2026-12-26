import { verifyStaticSite } from '@xec-sh/ops/site'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { format } from 'node:util'
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import semver from 'semver'
import ts from 'typescript'

function report(...values: unknown[]): void {
  process.stdout.write(format(...values) + '\n')
}

const ROOT = resolve(fileURLToPath(new URL('../../', import.meta.url)))
const website = join(ROOT, 'website')
const DOCS_DIR = join(website, 'docs')
const virtualRoot = join(ROOT, '.xec', 'virtual-docs')
const snippetRoot = join(virtualRoot, 'snippets')

/** The snippets and their relative imports exist only for this compiler run. */
function exampleProgram(
  files: Map<string, string>,
  options: ts.CompilerOptions,
  signal?: AbortSignal
): ts.Program {
  const host = ts.createCompilerHost(options)
  const read = host.readFile.bind(host)
  const exists = host.fileExists.bind(host)
  const directoryExists = host.directoryExists?.bind(host)
  const directories = new Set<string>()
  for (const name of files.keys()) {
    let dir = dirname(name)
    while (dir.startsWith(ROOT + sep) && !directories.has(dir)) {
      directories.add(dir)
      dir = dirname(dir)
    }
  }
  host.readFile = file => {
    signal?.throwIfAborted()
    return files.get(resolve(file)) ?? read(file)
  }
  host.fileExists = file => files.has(resolve(file)) || exists(file)
  host.directoryExists = dir => directories.has(resolve(dir)) || Boolean(directoryExists?.(dir))
  return ts.createProgram([...files.keys()], options, host)
}

/** Check complete README examples against workspace source packages. */
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8')
function readmeExamples(): Record<string, string> {
  const blocks = (f: string, section = ''): string[] => {
    const all = read(f)
    assert.ok(all.includes(section), f + ' missing ' + section)
    const sources = [
      ...all.slice(all.indexOf(section)).matchAll(/```typescript\r?\n([\s\S]*?)```/g)
    ].map(m => m[1] ?? '')
    assert.ok(sources.length, f + ' missing a TypeScript block under ' + section)
    return sources
  }
  const [rootExample, tx] = blocks('README.md'),
    [, plugin, usage] = blocks('docs/PLUGIN_AUTHORING_GUIDE.md')
  assert.ok(
    rootExample?.includes('} finally {') &&
      usage?.includes("import { observeTable } from '../src/plugin.js'")
  )
  assert.ok(rootExample && tx && plugin && usage)
  const sample = (file: string, section: string): string => {
    const [body] = blocks(file, section)
    assert.ok(body, file + ' missing example under ' + section)
    return body
  }
  const samples: Record<string, string> = {
    root: rootExample.replace('} finally {', tx + '\n} finally {'),
    start: blocks('docs/GETTING_STARTED.md').join('\n'),
    plugin:
      plugin +
      '\n' +
      usage.replace(
        "import { observeTable } from '../src/plugin.js'",
        "import type { Kysely } from 'kysely'\ninterface Database {users:{id: number, name: string, email: string}}\ndeclare const db: Kysely<Database>"
      ),
    metrics: read('packages/core/examples/metrics-usage.ts'),
    cli: sample('apps/cli/README.md', '### TypeScript Configuration')
  }
  for (const p of KYSERA_PACKAGES) {
    const file = 'packages/' + p + '/README.md',
      quick = blocks(file, 'Quick Start')
    assert.ok(quick[0])
    const first = p === 'rls' ? quick.slice(0, 3).join('\n') : quick[0]
    samples[p] = first
    if (p === 'repository')
      samples['repoPlugin'] =
        sample(file, '### Using Plugins') + '\n' + sample(file, '## CQRS-lite Pattern')
    if (p === 'infra') samples[p] = first + '\n' + sample(file, '### Retrying a transaction')
    if (p === 'audit')
      samples[p] =
        first +
        '\n' +
        blocks(file, '### Complete Transaction Example').slice(0, 2).join('\n') +
        '\n' +
        sample(file, '### Extended Repository Methods')
    if (p === 'executor') samples[p] = first + '\n' + sample(file, '### Transaction builders')
  }
  assert.equal(Object.keys(samples).length, KYSERA_PACKAGES.length + 6)
  for (const [k, v] of Object.entries(samples)) assert.ok(v && !/^undefined$/m.test(v), k)
  return samples
}

export function checkReadmes(signal?: AbortSignal): void {
  signal?.throwIfAborted()
  const samples = readmeExamples()
  const options: ts.CompilerOptions = {
    noEmit: true,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    module: ts.ModuleKind.ESNext,
    strict: true,
    skipLibCheck: true,
    types: ['node'],
    target: ts.ScriptTarget.ESNext,
    paths: {
      '@kysera/*': [ROOT + '/packages/*/src/index.ts'],
      '@kysera/cli': [ROOT + '/apps/cli/src/api.ts'],
      zod: [ROOT + '/packages/repository/node_modules/zod'],
      vitest: [ROOT + '/packages/repository/node_modules/vitest']
    }
  }
  const files = new Map(
    Object.entries(samples).map(([name, code]) => [join(virtualRoot, name + '.ts'), code])
  )
  const prog = exampleProgram(files, options, signal)
  const deps = prog
    .getSourceFiles()
    .map(f => (files.has(resolve(f.fileName)) ? null : realpathSync.native(f.fileName)))
    .filter((p): p is string => p !== null)
  // Pnpm may symlink dependencies. Check the real path, not just a matching package name.
  const kysely = realpathSync(join(ROOT, 'node_modules/kysely')) + sep
  assert.ok(
    deps.some(file => file.startsWith(kysely)),
    'Missing workspace Kysely types'
  )
  assert.ok(
    !deps.some(
      file => file.includes(join('node_modules', 'kysely') + sep) && !file.startsWith(kysely)
    ),
    'Mixed Kysely declarations'
  )
  for (const p of KYSERA_PACKAGES)
    assert.ok(deps.includes(join(ROOT, 'packages', p, 'src/index.ts')), p)
  assert.ok(deps.includes(join(ROOT, 'apps/cli/src/api.ts')))
  const { version } = JSON.parse(read('node_modules/kysely/package.json')) as { version: string }
  const { devDependencies } = JSON.parse(read('package.json')) as {
    devDependencies: { kysely: string }
  }
  assert.ok(
    semver.satisfies(version, devDependencies.kysely),
    `Installed Kysely ${version} does not match ${devDependencies.kysely}`
  )
  report('TypeScript', ts.version, 'Kysely', version)
  let passed = 0
  for (const name of files.keys()) {
    signal?.throwIfAborted()
    const f = prog.getSourceFile(name)
    assert.ok(f, name)
    const diagnostics = [...prog.getSyntacticDiagnostics(f), ...prog.getSemanticDiagnostics(f)]
    if (!diagnostics.length) passed++
    for (const d of diagnostics)
      console.error(
        basename(name),
        f.getLineAndCharacterOfPosition(d.start ?? 0).line + 1,
        ts.flattenDiagnosticMessageText(d.messageText, ' ')
      )
  }
  report(String(passed) + '/' + String(files.size), Object.keys(samples))
  if (passed !== Object.keys(samples).length) throw new Error('README example typecheck failed')
}

// Lumen hides HTML comments. Count legacy MDX markers as well so moving a
// snippet between documentation versions never silently changes the census.
const SKIP_MARKERS = ['{/* doc-snippet: skip */}', '<!-- doc-snippet: skip -->']

// ---------------------------------------------------------------------------
// Ambient prelude: globals that doc snippets may assume without declaring.
// Snippet-local declarations legally shadow these (each snippet is a module).
// Extend this list as the docs grow; prefer precise types over `any`.
// ---------------------------------------------------------------------------
const PRELUDE = `\
import type { Kysely, Transaction, SelectQueryBuilder, Generated } from 'kysely'
import type { Pool } from 'pg'
import type { KyseraExecutor } from '@kysera/executor'
import type { DbContext, QueryFunction } from '@kysera/dal'
import type { KyseraLogger } from '@kysera/core'

declare global {
  /**
   * Canonical example schema used across the docs.
   * Only the columns snippets routinely insert are required; everything else
   * is Generated so partial inserts (the documented style) typecheck.
   */
  interface UsersTable {
    id: Generated<number>
    email: string
    name: Generated<string>
    bio: Generated<string | null>
    role: Generated<string>
    // tenant/org ids appear as string ('tenant-a') on some pages, number on others
    tenant_id: Generated<string | number>
    organization_id: Generated<string | number>
    is_active: Generated<boolean>
    status: Generated<string>
    balance: Generated<number>
    version: Generated<number>
    deleted_at: Generated<Date | string | null>
    created_at: Generated<Date | string>
    updated_at: Generated<Date | string | null>
  }
  interface PostsTable {
    id: Generated<number>
    user_id: Generated<number>
    author_id: Generated<number>
    tenant_id: Generated<string | number>
    title: string
    content: Generated<string>
    status: Generated<string>
    published: Generated<boolean>
    body: Generated<string>
    views: Generated<number>
    view_count: Generated<number>
    deleted_at: Generated<Date | string | null>
    created_at: Generated<Date | string>
    updated_at: Generated<Date | string | null>
  }
  interface CommentsTable {
    id: Generated<number>
    post_id: Generated<number>
    user_id: Generated<number>
    author_id: Generated<number>
    tenant_id: Generated<string | number>
    content: string
    deleted_at: Generated<Date | string | null>
    created_at: Generated<Date | string>
  }
  /** Auxiliary tables referenced by individual pages — intentionally loose. */
  type LooseTable = Record<string, any>
  interface Database {
    users: UsersTable
    posts: PostsTable
    comments: CommentsTable
    orders: LooseTable
    order_items: LooseTable
    accounts: LooseTable
    user_stats: LooseTable
    events: LooseTable
    tenants: LooseTable
    profiles: LooseTable
    products: LooseTable
    premium_features: LooseTable
    organization_members: LooseTable
    organizations: LooseTable
    notifications: LooseTable
    data: LooseTable
    cart_items: LooseTable
    auth_users: LooseTable
    admin_settings: LooseTable
    audit_logs: LooseTable
    public_content: LooseTable
    resources: LooseTable
    sessions: LooseTable
    settings: LooseTable
    categories: LooseTable
    documents: LooseTable
    projects: LooseTable
    wallets: LooseTable
    payments: LooseTable
    tenant_users: LooseTable
    items: LooseTable
    seats: LooseTable
    inventory_movements: LooseTable
  }

  /** Row shapes (selected) for prose examples. */
  interface User {
    id: number
    email: string
    name: string
    role: string
    roles: string[]
    tenantId: string
    status: string
    password: string
    deleted_at: Date | string | null
    created_at: Date
    createdAt: Date
    updated_at: Date | string | null
  }
  interface Post {
    id: number
    user_id: number
    author_id: number
    title: string
    content: string
    status: string
    published: boolean
    views: number
    view_count: number
    deleted_at: Date | string | null
    created_at: Date
  }

  const db: Kysely<Database>
  const trx: Transaction<Database>
  const executor: KyseraExecutor<Database>
  const ctx: DbContext<Database>
  const pool: Pool
  const logger: KyseraLogger

  /**
   * Loose repository shape: common methods are declared (so callback
   * parameters get contextual types under noImplicitAny) and the index
   * signature admits page-specific extensions.
   */
  interface DocRepo {
    findAll(opts?: any): Promise<any[]>
    findById(id: any, opts?: any): Promise<any>
    find(opts?: any): Promise<any[]>
    findOne(opts?: any): Promise<any>
    create(data: any): Promise<any>
    createMany(data: any[]): Promise<any[]>
    update(id: any, data: any): Promise<any>
    delete(id: any): Promise<any>
    softDelete(id: any): Promise<any>
    softDeleteMany(ids: any[]): Promise<any>
    restore(id: any): Promise<any>
    hardDelete(id: any): Promise<any>
    findAllWithDeleted(opts?: any): Promise<any[]>
    findWithDeleted(id: any): Promise<any>
    canAccess(op: any, row?: any): Promise<boolean>
    withTransaction(trx: any): DocRepo
    // audit plugin repository extensions
    getAuditLogs(...args: any[]): Promise<any[]>
    getEntityHistory(...args: any[]): Promise<any[]>
    getUserChanges(...args: any[]): Promise<any[]>
    getTableAuditLogs(...args: any[]): Promise<any[]>
    restoreFromAudit(...args: any[]): Promise<any>
    [k: string]: any
  }

  // Loosely-typed conveniences that appear in narrative fragments.
  const orm: {
    transaction<T>(fn: (ctx: DbContext<Database>) => Promise<T>): Promise<T>
    createRepository(factoryFn: any): DocRepo
    repositories?: any
    [k: string]: any
  }
  const userRepo: DocRepo
  const postRepo: DocRepo
  const commentRepo: DocRepo
  const repo: DocRepo
  const repos: any
  const query: SelectQueryBuilder<Database, 'users', User>
  const rawError: unknown
  const error: unknown
  const cursor: string
  const startDate: Date
  const endDate: Date
  const userId: number
  const postId: number
  const tenantId: string
  const currentUser: { id: any; uuid: string; role: string; roles: string[]; tenantId: string; organizationId: number } | undefined
  const seatId: any
  const SeatTakenError: any
  const metrics: any
  const MyService: any
  const currentUserId: number
  const user: User
  const users: User[]
  const post: Post
  const posts: Post[]
  const data: any
  const userData: any
  const rlsSchema: any
  const rlsContext: any
  const adapter: any
  const app: import('express').Application
  const factory: any
  const migrations: any[]
  // repository factories: typed so createRepository/createRepos infer 'any'
  const createUserRepository: (executor: any) => any
  const createPostRepository: (executor: any) => any
  const createCommentRepository: (executor: any) => any
  const createOrderRepository: (executor: any) => any
  const createRepos: any
  const CreateUserSchema: any
  const UpdateUserSchema: any
  const UserSchema: any
  // narrative references that individual pages leave undeclared
  type DB = Database
  const createUser: any
  // DAL-style query functions: typed as QueryFunction so the composition
  // helpers (compose/chain/parallel/conditional) infer DB = Database.
  const getUser: QueryFunction<Database, any[], any>
  const getUsers: QueryFunction<Database, any[], any[]>
  const getUserById: QueryFunction<Database, any[], any>
  const getPosts: QueryFunction<Database, any[], any[]>
  const getUserPosts: QueryFunction<Database, any[], any[]>
  const createProfile: (...args: any[]) => Promise<any>
  const profileData: any
  const authenticate: (req: any) => Promise<any>
  const mapUserRow: (row: any) => User
  const breaker: any
  const runner: any
  const e: any
  const eb: any
  const qb: any
  const input: any
  const request: any
  const metricsPool: any
  const loggingService: any
  const orderRepo: DocRepo
  const productRepo: DocRepo
  const baseRepo: DocRepo
  const order: any
  const id: number
  const ids: number[]
  const tenantSchema: any
  const pgPool: any
  const myPlugin: any
  const monitoring: any
  type CreateUserInput = { email: string; name: string; [k: string]: any }

  // Long-tail narrative identifiers (census-harvested). All deliberately
  // loose: they exist so fragments referencing surrounding prose compile,
  // while the kysera API calls in the same snippet stay fully checked.
  const getCurrentUserId: (...args: any[]) => any
  const getAllUsers: QueryFunction<Database, any[], any[]>
  const getAllPosts: QueryFunction<Database, any[], any[]>
  const findUserById: (...args: any[]) => Promise<any>
  const findUserByEmail: (...args: any[]) => Promise<any>
  const createRepositories: any
  const auditLogId: any
  const alerting: any
  const userContext: any
  const thirtyDaysAgo: Date
  const table: any
  const session: any
  const riskyOperation: any
  const pluginA: any
  const pluginB: any
  const plugins: any[]
  const pkConfig: any
  const originalCreatedAt: any
  const orderId: any
  const now: any
  const notifySlack: any
  const monitor: any
  const item: any
  const items: any[]
  const invalidData: any
  const getFollowers: any
  const getDashboardStats: any
  const getCurrentRequest: any
  const extractTenantFromSubdomain: any
  const createUserWithProfile: any
  const createProductRepository: any
  const createProfileRepository: any
  const createMigrationRepository: any
  const createCartRepository: any
  const createPost: any
  const cache: any
  const auditId: any
  const allRows: any[]
  const yesterday: Date
  const today: Date
  const where: any
  const validateData: any
  const validateAndPrepareUserData: any
  const updates: any
  const updateProfile: any
  const updateExternalService: any
  const updateAccountBalance: any
  const totalCount: number
  const testDb: any
  const tenantContext: any
  const taskRepo: DocRepo
  const syncContextToPostgres: any
  const startOfWeek: Date
  const startOfMonth: Date
  const endOfWeek: Date
  const endOfMonth: Date
  const lastMonth: Date
  const oneMonthAgo: Date
  const sqliteError: unknown
  const pgError: unknown
  const mysqlError: unknown
  const mssqlError: unknown
  const someValue: any
  const someCondition: boolean
  const signedCursor: string
  const sendWelcomeEmail: any
  const sendEmail: any
  const runMigration: any
  const rows: any[]
  const row: any
  const roleSchema: any
  const processUser: any
  const processOrder: any
  const previousCursor: string
  const postData: any
  const pg: any
  const paymentId: any
  const originalPath: any
  const orderData: any
  const offset: number
  const myLogger: any
  const mockQb: any
  const migrateToLatest: any
  const logToMonitoring: any
  const logError: any
  const listUsers: any
  const lastCursor: string
  const getUserStats: QueryFunction<Database, any[], any>
  const getUsersQuery: any
  const getStats: QueryFunction<Database, any[], any>
  const getSettings: QueryFunction<Database, any[], any>
  const getProcessedCount: any
  const getPremiumFeatures: QueryFunction<Database, any[], any[]>
  const getPostsByUserId: QueryFunction<Database, any[], any[]>
  const getNotifications: QueryFunction<Database, any[], any[]>
  const getComplexAnalytics: QueryFunction<Database, any[], any>
  const flushPendingWork: any
  const flushCache: any
  const fetchExternalService: any
  const fetchExternalProfile: any
  const eventRepo: DocRepo
  const dialect: any
  const deleteUser: any
  const defaultOptions: any
  const customSchema: any
  const CURSOR_SECRET: string
  const credit: any
  const debit: any
  const createTestUser: any
  const createTestDb: any
  const createPool: any
  const createConnection: any
  const contactRepo: DocRepo
  const conditions: any
  const cleanup: any
  const baseDb: any
  const baseCtx: any
  const apm: any
  const amount: number
  const adminUserId: any
  const acmePostId: any
  const accountId: any
  // Names used in type position by narrative fragments
  type T = any
  type MyDB = Database
  type MyPluginOptions = any
  type Order = any
  type Product = any
  type UserInput = any
  const Order: any
  const Product: any
  const BusinessError: any
  const ApplicationError: any
  const ConflictError: any
  const CreateTenantUserSchema: any
  const config: any
  const options: any
  const result: any
  const plugin: any
  const schema: any
  const req: any
  const res: any
  const next: any
}

export {}
`

// Ambient module declarations for packages referenced in docs but not
// installed anywhere in the workspace. Keep this list short and census-driven.
const AMBIENT_MODULES: string[] = [
  // integration examples reference these without shipping them in the workspace
  'winston',
  'pino'
]

// Deno npm: specifiers that re-export real workspace/registry types so
// `new Kysely<Database>()` etc. stay fully checked in the runtimes guide.
const NPM_REEXPORTS = `
declare module 'npm:pg@^8.23.1' {
  import pg from 'pg'
  export default pg
}
declare module 'npm:kysely@^0.29.10' {
  export * from 'kysely'
}
declare module 'npm:@kysera/core@0.10.7' {
  export * from '@kysera/core'
}
declare module 'npm:@kysera/executor@0.10.7' {
  export * from '@kysera/executor'
}
`

// ---------------------------------------------------------------------------
// Synthetic import injection.
//
// Doc snippets deliberately elide imports for well-known names (`z`, `Kysely`,
// `createORM`, …). For every identifier a snippet uses but neither declares
// nor imports, and that maps to a known module export, the generator appends
// a synthetic `import { name } from 'module'` line AFTER the snippet body
// (TypeScript hoists imports, and appending keeps md line mapping intact).
// @kysera/* export lists are harvested from the real package sources; the
// entries below cover third-party modules.
// ---------------------------------------------------------------------------
const THIRD_PARTY_IMPORTS: Record<string, string> = {
  // kysely
  Kysely: 'kysely',
  Transaction: 'kysely',
  Generated: 'kysely',
  GeneratedAlways: 'kysely',
  ColumnType: 'kysely',
  Selectable: 'kysely',
  Insertable: 'kysely',
  Updateable: 'kysely',
  sql: 'kysely',
  PostgresDialect: 'kysely',
  MysqlDialect: 'kysely',
  SqliteDialect: 'kysely',
  CamelCasePlugin: 'kysely',
  CompiledQuery: 'kysely',
  SelectQueryBuilder: 'kysely',
  ExpressionBuilder: 'kysely',
  Expression: 'kysely',
  RawBuilder: 'kysely',
  KyselyPlugin: 'kysely',
  QueryResult: 'kysely',
  RootOperationNode: 'kysely',
  UnknownRow: 'kysely',
  DatabaseConnection: 'kysely',
  PluginTransformQueryArgs: 'kysely',
  PluginTransformResultArgs: 'kysely',
  // zod
  z: 'zod',
  ZodError: 'zod',
  // pg
  Pool: 'pg',
  PoolClient: 'pg',
  PoolConfig: 'pg',
  // vitest
  describe: 'vitest',
  it: 'vitest',
  test: 'vitest',
  expect: 'vitest',
  beforeEach: 'vitest',
  afterEach: 'vitest',
  beforeAll: 'vitest',
  afterAll: 'vitest',
  vi: 'vitest'
}

/** Packages whose export lists are harvested for import injection (order = precedence). */
const KYSERA_PACKAGES = [
  'repository',
  'dal',
  'executor',
  'core',
  'soft-delete',
  'audit',
  'timestamps',
  'rls',
  'migrations',
  'dialects',
  'debug',
  'infra',
  'testing'
]

/** name → module map for injection, merged from harvested exports + third-party. */
function buildInjectionMap(): Map<string, string> {
  const map = new Map<string, string>()
  for (const [name, mod] of Object.entries(THIRD_PARTY_IMPORTS)) map.set(name, mod)

  const entryFiles: { pkg: string; file: string }[] = []
  for (const pkg of KYSERA_PACKAGES) {
    const entry = join(ROOT, 'packages', pkg, 'src', 'index.ts')
    if (existsSync(entry)) entryFiles.push({ pkg: `@kysera/${pkg}`, file: entry })
  }
  const program = ts.createProgram(
    entryFiles.map(e => e.file),
    {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      skipLibCheck: true,
      paths: buildKyseraPaths()
    }
  )
  const checker = program.getTypeChecker()
  // later entries must not override earlier ones (precedence order above)
  for (const { pkg, file } of entryFiles) {
    const sf = program.getSourceFile(file)
    if (!sf) continue
    const symbol = checker.getSymbolAtLocation(sf)
    if (!symbol) continue
    for (const exp of checker.getExportsOfModule(symbol)) {
      if (!map.has(exp.name)) map.set(exp.name, pkg)
    }
  }
  return map
}

/**
 * Names a snippet uses as identifiers minus names it declares or imports
 * itself, intersected with the injection map.
 */
function isNamedDeclaration(node: ts.Node): node is ts.NamedDeclaration {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isClassDeclaration(node) ||
    ts.isInterfaceDeclaration(node) ||
    ts.isTypeAliasDeclaration(node) ||
    ts.isEnumDeclaration(node) ||
    ts.isModuleDeclaration(node)
  )
}

function isPropertyName(node: ts.Identifier): boolean {
  const p = node.parent
  if (ts.isQualifiedName(p)) return p.right === node
  return (
    (ts.isPropertyAccessExpression(p) ||
      ts.isPropertyAssignment(p) ||
      ts.isPropertySignature(p) ||
      ts.isPropertyDeclaration(p) ||
      ts.isMethodDeclaration(p) ||
      ts.isMethodSignature(p)) &&
    p.name === node
  )
}

function computeInjections(
  code: string,
  injectable: Map<string, string>
): Map<string, Set<string>> {
  const src = ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest, true)
  const declared = new Set<string>()
  const used = new Set<string>()

  const collectBinding = (name: ts.BindingName): void => {
    if (ts.isIdentifier(name)) declared.add(name.text)
    else {
      for (const el of name.elements) {
        if (ts.isBindingElement(el)) collectBinding(el.name)
      }
    }
  }

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && node.importClause) {
      const clause = node.importClause
      if (clause.name) declared.add(clause.name.text)
      if (clause.namedBindings) {
        if (ts.isNamedImports(clause.namedBindings)) {
          for (const el of clause.namedBindings.elements) declared.add(el.name.text)
        } else {
          declared.add(clause.namedBindings.name.text)
        }
      }
    } else if (ts.isVariableDeclaration(node)) {
      collectBinding(node.name)
    } else if (isNamedDeclaration(node) && node.name && ts.isIdentifier(node.name)) {
      declared.add(node.name.text)
    } else if (ts.isIdentifier(node) && !isPropertyName(node)) {
      used.add(node.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(src)

  const byModule = new Map<string, Set<string>>()
  for (const name of used) {
    if (declared.has(name)) continue
    const mod = injectable.get(name)
    if (!mod) continue
    const set = byModule.get(mod) ?? new Set<string>()
    set.add(name)
    byModule.set(mod, set)
  }
  return byModule
}

// Relative-import stubs: specifier -> exported names with precise types where
// the name matches a well-known doc identifier. Auto-extended at runtime with
// `any`-typed exports for whatever names snippets actually import.
const KNOWN_EXPORT_TYPES: Record<string, string> = {
  db: "import('kysely').Kysely<Database>",
  executor: "import('@kysera/executor').KyseraExecutor<Database>",
  pool: "import('pg').Pool",
  ctx: "import('@kysera/dal').DbContext<Database>",
  logger: "import('@kysera/core').KyseraLogger"
}

// ---------------------------------------------------------------------------
// Snippet extraction
// ---------------------------------------------------------------------------

interface Snippet {
  /** doc path relative to repo root, posix-style */
  docPath: string
  /** 1-based line number of the opening fence */
  fenceLine: number
  /** snippet body (indent stripped) */
  code: string
  /** Compile without the shared example context, import inference or mock modules. */
  standalone: boolean
  /** generated file absolute path */
  genPath: string
}

interface FileCensus {
  docPath: string
  checked: number
  skipped: number
  failed: number
}

const TRANSLATED_LOCALES = [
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
  'id'
] as const
const SUPPORTED_LOCALES = ['en', ...TRANSLATED_LOCALES] as const
const TRANSLATED_LOCALE_SET = new Set<string>(TRANSLATED_LOCALES)

function localizeRoute(route: string, locale: string): string {
  if (locale === 'en') return route
  return route === '/' ? `/${locale}` : `/${locale}${route}`
}

function publicRoutePath(route: string): string {
  if (route === '/') return '/'
  if (route === '/404' || route.endsWith('/404')) return `${route}.html`
  return route.endsWith('/') || route.endsWith('.html') ? route : `${route}/`
}

function listMarkdownFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile() && entry.name.endsWith('.md')) {
      const full = join(entry.parentPath, entry.name)
      const rel = relative(dir, full).split(sep).join('/')
      const top = rel.split('/', 1)[0] ?? ''
      if (TRANSLATED_LOCALE_SET.has(top)) continue
      out.push(full)
    }
  }
  return out.sort()
}

function verifyTranslatedSnippetParity(enFiles: string[], signal?: AbortSignal): void {
  for (const abs of enFiles) {
    signal?.throwIfAborted()
    const rel = relative(DOCS_DIR, abs)
    const enDocPath = relative(ROOT, abs).split(sep).join('/')
    const enCensus: FileCensus = { docPath: enDocPath, checked: 0, skipped: 0, failed: 0 }
    const enExcluded: Snippet[] = []
    const enChecked = extractSnippets(readFileSync(abs, 'utf8'), enDocPath, enCensus, enExcluded)
    for (const locale of TRANSLATED_LOCALES) {
      const trAbs = join(DOCS_DIR, locale, rel)
      assert.ok(existsSync(trAbs), `Missing translated doc for snippet parity: ${locale}/${rel}`)
      const trDocPath = relative(ROOT, trAbs).split(sep).join('/')
      const trCensus: FileCensus = { docPath: trDocPath, checked: 0, skipped: 0, failed: 0 }
      const trExcluded: Snippet[] = []
      const trChecked = extractSnippets(readFileSync(trAbs, 'utf8'), trDocPath, trCensus, trExcluded)
      assert.equal(
        trChecked.length,
        enChecked.length,
        `Checked TypeScript snippet count mismatch in ${trDocPath}`
      )
      assert.equal(
        trExcluded.length,
        enExcluded.length,
        `Skipped TypeScript snippet count mismatch in ${trDocPath}`
      )
      for (const [i, snip] of enChecked.entries()) {
        const trSnip = trChecked[i]
        assert.ok(trSnip)
        assert.equal(
          trSnip.standalone,
          snip.standalone,
          `Standalone flag mismatch in ${trDocPath} snippet #${String(i + 1)}`
        )
        assert.equal(
          trSnip.code,
          snip.code,
          `TypeScript snippet drift in ${trDocPath} snippet #${String(i + 1)} (line ${String(trSnip.fenceLine)})`
        )
      }
    }
  }
}

const FENCE_OPEN = /^(\s*)```(\S*)(.*)$/

function snippetFence(
  lang: string,
  meta: string,
  previous: string,
  position: string
): { isTs: boolean; exclude: boolean; standalone: boolean } {
  const exclude = SKIP_MARKERS.includes(previous)
  const isTs = ['ts', 'typescript'].includes(lang.toLowerCase())
  if (exclude && !isTs)
    throw new Error(position + ' expected a TypeScript fence after doc-snippet: skip')
  const standalone = meta.trim().split(/\s+/).includes('standalone')
  if (standalone && (!isTs || exclude))
    throw new Error(position + ' standalone requires a checked TypeScript block')
  return { isTs, exclude, standalone }
}

export function extractSnippets(
  text: string,
  docPath: string,
  census: FileCensus,
  excluded: Snippet[]
): Snippet[] {
  const lines = text.split('\n')
  const snippets: Snippet[] = []
  const record = (skip: boolean, snippet: Snippet): void => {
    const destination = skip ? excluded : snippets
    destination.push(snippet)
    census[skip ? 'skipped' : 'checked']++
  }

  let inFence = false
  let fenceIndent = 0
  let isTs = false
  let exclude = false
  let standalone = false
  let fenceLine = 0
  let body: string[] = []
  /** last non-blank line seen outside fences */
  let lastNonBlank = ''

  for (const [i, line] of lines.entries()) {
    if (!inFence) {
      const m = FENCE_OPEN.exec(line)
      if (m) {
        inFence = true
        fenceIndent = (m[1] ?? '').length
        const options = snippetFence(
          m[2] ?? '',
          m[3] ?? '',
          lastNonBlank,
          docPath + ':' + String(i + 1)
        )
        isTs = options.isTs
        exclude = options.exclude
        standalone = options.standalone
        fenceLine = i + 1
        body = []
      } else if (line.trim() !== '') {
        if (SKIP_MARKERS.includes(lastNonBlank))
          throw new Error(docPath + ':' + String(i + 1) + ' misplaced doc-snippet: skip')
        lastNonBlank = line.trim()
      }
      continue
    }
    // inside a fence
    if (line.slice(0, fenceIndent + 3).trim() === '```' && line.trim() === '```') {
      if (isTs) {
        record(exclude, {
          docPath,
          fenceLine,
          standalone,
          code: body.join('\n'),
          genPath: '' // filled by caller
        })
      }
      inFence = false
      isTs = false
      lastNonBlank = '' // a fence resets the marker window
      continue
    }
    if (isTs) {
      // CommonMark strips up to the opening fence's indentation
      body.push(stripIndent(line, fenceIndent))
    }
  }
  if (isTs) throw new Error(docPath + ':' + String(fenceLine) + ' unclosed TypeScript fence')
  if (SKIP_MARKERS.includes(lastNonBlank)) throw new Error(docPath + ' dangling doc-snippet: skip')
  return snippets
}

function stripIndent(line: string, indent: number): string {
  let i = 0
  while (i < indent && i < line.length && line[i] === ' ') i++
  return line.slice(i)
}

// ---------------------------------------------------------------------------
// Generated-module scaffolding
// ---------------------------------------------------------------------------

/** import specifiers appearing in a snippet, e.g. `./db` or `@kysera/core` */
function collectImports(code: string): { specifier: string; names: string[] }[] {
  const out: { specifier: string; names: string[] }[] = []
  const src = ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest, false)
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const clause = ts.isImportDeclaration(node) ? node.importClause : undefined
      const names: string[] = clause?.name ? ['default'] : []
      const bindings = ts.isExportDeclaration(node) ? node.exportClause : clause?.namedBindings
      if (bindings && (ts.isNamedImports(bindings) || ts.isNamedExports(bindings))) {
        for (const el of bindings.elements) names.push((el.propertyName ?? el.name).text)
      }
      out.push({ specifier: node.moduleSpecifier.text, names })
    }
    ts.forEachChild(node, visit)
  }
  visit(src)
  return out
}

/** Build tsconfig `paths` from workspace package exports, dist → src. */
function buildKyseraPaths(): Record<string, string[]> {
  const paths: Record<string, string[]> = {
    // Check configuration and seed examples against the public CLI entry point.
    '@kysera/cli': [join(ROOT, 'apps/cli/src/api.ts')],
    // Resolve workspace-only dependencies through packages that use them.
    tedious: [join(ROOT, 'packages/core/node_modules/tedious')],
    tarn: [join(ROOT, 'packages/core/node_modules/tarn')],
    zod: [join(ROOT, 'packages/repository/node_modules/zod')],
    'zod/*': [join(ROOT, 'packages/repository/node_modules/zod/*')],
    vitest: [join(ROOT, 'packages/core/node_modules/vitest')],
    'vitest/*': [join(ROOT, 'packages/core/node_modules/vitest/*')]
  }
  const packagesDir = join(ROOT, 'packages')
  for (const dir of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue
    const pkgJsonPath = join(packagesDir, dir.name, 'package.json')
    if (!existsSync(pkgJsonPath)) continue
    const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as {
      name?: string
      exports?: Record<string, unknown>
    }
    if (!pkg.name || !pkg.exports) continue
    for (const [sub, target] of Object.entries(pkg.exports)) {
      const entry =
        typeof target === 'string'
          ? target
          : ((target as Record<string, string | undefined>)['import'] ??
            (target as Record<string, string | undefined>)['types'])
      if (typeof entry !== 'string') continue
      const srcFile = entry
        .replace(/^\.\/dist\//, 'src/')
        .replace(/\.d\.ts$/, '.ts')
        .replace(/\.js$/, '.ts')
      const abs = join(packagesDir, dir.name, srcFile)
      if (!existsSync(abs)) continue
      const key = sub === '.' ? pkg.name : `${pkg.name}/${sub.slice(2)}`
      paths[key] = [abs]
    }
  }
  return paths
}

// ---------------------------------------------------------------------------
// Fragment classifier for the optional snippet-hints level.
//
// A snippet is structurally a fragment — API-signature listing, exports
// listing, or prose excerpt — when it cannot stand alone as a program:
//   - it does not parse as TypeScript
//   - it contains top-level function/constructor declarations without bodies
//   - it contains bare `export { … }` lists (no module specifier, names never
//     declared locally)
//   - it redeclares the same top-level binding (docs showing alternatives)
// ---------------------------------------------------------------------------
function classifyFragment(code: string): string | null {
  const src = ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest, true)
  const parseDiags = (src as unknown as { parseDiagnostics: ts.Diagnostic[] }).parseDiagnostics
  if (parseDiags.length > 0) return 'does not parse (prose/fragment)'

  const topLevelNames = new Map<string, number>()
  let verdict: string | null = null

  const declareTop = (name: string): void => {
    topLevelNames.set(name, (topLevelNames.get(name) ?? 0) + 1)
  }

  // a `return` outside any function — an excerpt from inside a function body
  const hasBareReturn = (node: ts.Node): boolean => {
    if (ts.isReturnStatement(node)) return true
    if (ts.isFunctionLike(node)) return false
    let found = false
    node.forEachChild(child => {
      if (!found && hasBareReturn(child)) found = true
    })
    return found
  }

  function fragmentReason(stmt: ts.Statement): string | undefined {
    if (hasBareReturn(stmt)) return 'function-body excerpt (top-level return)'
    if (ts.isLabeledStatement(stmt)) return 'object-property excerpt (labeled statement)'
    if (ts.isFunctionDeclaration(stmt) && !stmt.body) return 'signature without implementation'
    if (
      ts.isClassDeclaration(stmt) &&
      stmt.members.some(
        member =>
          (ts.isMethodDeclaration(member) || ts.isConstructorDeclaration(member)) && !member.body
      )
    )
      return 'class member signature without implementation'
    if (ts.isExportDeclaration(stmt) && !stmt.moduleSpecifier && stmt.exportClause)
      return 'bare export list'
    return undefined
  }

  for (const stmt of src.statements) {
    verdict = fragmentReason(stmt) ?? verdict
    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) declareTop(decl.name.text)
      }
    }
    if (
      ((ts.isFunctionDeclaration(stmt) && stmt.body !== undefined) ||
        ts.isClassDeclaration(stmt)) &&
      stmt.name
    ) {
      declareTop(stmt.name.text)
    }
  }
  for (const [name, count] of topLevelNames) {
    if (count > 1) verdict = `redeclares '${name}' (alternatives listing)`
  }
  return verdict
}

// ---------------------------------------------------------------------------
// Map diagnostics back to the original Markdown lines. No examples run.
// ---------------------------------------------------------------------------
export function checkSnippets(
  mode: 'check' | 'map' | 'hints' = 'check',
  signal?: AbortSignal
): void {
  signal?.throwIfAborted()
  const mdFiles = listMarkdownFiles(DOCS_DIR)
  const censusByFile = new Map<string, FileCensus>()
  const excluded: Snippet[] = []
  const snippets: Snippet[] = []

  for (const abs of mdFiles) {
    signal?.throwIfAborted()
    const docPath = relative(ROOT, abs).split(sep).join('/')
    const census: FileCensus = { docPath, checked: 0, skipped: 0, failed: 0 }
    censusByFile.set(docPath, census)
    const found = extractSnippets(readFileSync(abs, 'utf8'), docPath, census, excluded)
    for (const snip of found) {
      const base = relative(DOCS_DIR, abs).split(sep).join('__').replace(/\.md$/, '')
      snip.genPath = join(snippetRoot, `${base}.s${String(snippets.length).padStart(4, '0')}.ts`)
      snippets.push(snip)
    }
  }

  if (mode === 'map') {
    for (const snip of snippets) report(`${snip.docPath}:${String(snip.fenceLine)}`)
    return
  }

  if (mode === 'hints') {
    let count = 0
    for (const snip of snippets) {
      const verdict = classifyFragment(snip.code)
      if (verdict) {
        report(`${snip.docPath}:${String(snip.fenceLine)}: ${verdict}`)
        count++
      }
    }
    report(`# ${String(count)} of ${String(snippets.length)} snippets classified as fragments`)
    explainExclusions(excluded, signal)
    return
  }

  if (!snippets.length) throw new Error('No TypeScript snippets to verify')
  verifyTranslatedSnippetParity(mdFiles, signal)
  const errors = checkSnippetTypes(snippets, censusByFile, signal)
  report(`  standalone     ${String(snippets.filter(s => s.standalone).length)}`)
  reportCensus(censusByFile)
  if (errors.length) throw new Error('Documentation snippet typecheck failed\n' + errors.join('\n'))
}

/**
 * Two programs keep contextual declarations out of self-contained examples.
 * Keep each fence in its own module even when it declares no imports or exports.
 */
export function checkSnippetTypes(
  snippets: Snippet[],
  censusByFile: Map<string, FileCensus>,
  signal?: AbortSignal
): string[] {
  const errors: string[] = []
  for (const standalone of [true, false]) {
    const group = snippets.filter(snippet => snippet.standalone === standalone)
    if (!group.length) continue
    signal?.throwIfAborted()
    const program = standalone ? compileStandalone(group, signal) : compileSnippets(group, signal)
    errors.push(...snippetErrors(group, ts.getPreEmitDiagnostics(program), censusByFile))
  }
  return errors
}

function compileStandalone(snippets: Snippet[], signal?: AbortSignal): ts.Program {
  const files = new Map(snippets.map(s => [s.genPath, s.code]))
  return exampleProgram(
    files,
    {
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      moduleDetection: ts.ModuleDetectionKind.Force,
      noUncheckedSideEffectImports: true,
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      lib: ['lib.esnext.d.ts'],
      types: ['node'],
      esModuleInterop: true,
      paths: buildKyseraPaths()
    },
    signal
  )
}

function explainExclusions(excluded: Snippet[], signal?: AbortSignal): void {
  const candidates = excluded.filter(s => !classifyFragment(s.code))
  report(
    `# ${String(excluded.length - candidates.length)} excluded fragments and ${String(candidates.length)} other exclusions`
  )
  if (!candidates.length) return
  candidates.forEach((item, i) => {
    item.genPath = join(snippetRoot, `excluded-${String(i)}.ts`)
  })
  const program = compileSnippets(candidates, signal)
  for (const item of candidates) {
    signal?.throwIfAborted()
    const source = program.getSourceFile(item.genPath)
    assert.ok(source)
    const issue =
      program.getSyntacticDiagnostics(source)[0] ?? program.getSemanticDiagnostics(source)[0]
    const status = issue
      ? `TS${String(issue.code)} ${ts.flattenDiagnosticMessageText(issue.messageText, ' ')}`
      : 'review skip'
    report(`${item.docPath}:${String(item.fenceLine)}: ${status}`)
  }
}

function compileSnippets(snippets: Snippet[], signal?: AbortSignal): ts.Program {
  const files = new Map<string, string>()
  const injectable = buildInjectionMap()
  const relativeStubs = new Map<string, Set<string>>()
  for (const snip of snippets) {
    signal?.throwIfAborted()
    const injected: string[] = []
    for (const [mod, names] of computeInjections(snip.code, injectable)) {
      injected.push(`import { ${[...names].sort().join(', ')} } from '${mod}'`)
    }
    files.set(snip.genPath, `${snip.code}\nexport {}\n${injected.join('\n')}\n`)
    for (const imp of collectImports(snip.code)) {
      if (imp.specifier.startsWith('.')) {
        // normalize ./db, ./db.js and ./db.ts to one stub module
        const key = imp.specifier.replace(/\.(js|ts)$/, '')
        const set = relativeStubs.get(key) ?? new Set<string>()
        for (const n of imp.names) set.add(n)
        relativeStubs.set(key, set)
      }
    }
  }

  addStubs(files, relativeStubs)
  const preludePath = join(snippetRoot, '_prelude.d.ts')
  files.set(preludePath, PRELUDE)

  const modulesPath = join(snippetRoot, '_modules.d.ts')
  files.set(
    modulesPath,
    AMBIENT_MODULES.map(m => `declare module '${m}'`).join('\n') +
      NPM_REEXPORTS +
      `
// express gets a minimally-typed shape (instead of an implicit-any module) so
// middleware callbacks receive contextual types and don't trip noImplicitAny.
declare module 'express' {
  type HandlerFn = (req: any, res: any, next: (err?: any) => any) => any
  interface App {
    use(handler: HandlerFn): App
    use(...handlers: any[]): App
    get(path: string, handler: (req: any, res: any, next?: any) => any): App
    get(path: string, ...handlers: any[]): App
    post(path: string, handler: (req: any, res: any, next?: any) => any): App
    post(path: string, ...handlers: any[]): App
    put(path: string, handler: (req: any, res: any, next?: any) => any): App
    put(path: string, ...handlers: any[]): App
    delete(path: string, handler: (req: any, res: any, next?: any) => any): App
    delete(path: string, ...handlers: any[]): App
    listen(port: number, cb?: () => void): any
  }
  function express(): App
  namespace express {
    function json(): HandlerFn
    function Router(): any
    type Application = App
    type Handler = HandlerFn
    type Request = any
    type Response = any
    type NextFunction = (err?: any) => any
  }
  export = express
}
`
    // NOTE: no trailing \`export {}\` — that would turn this .d.ts into a
    // module and shorthand \`declare module 'x'\` statements would stop
    // registering as ambient modules.
  )

  // -------------------------------------------------------------------------
  // Compile
  // -------------------------------------------------------------------------
  const options: ts.CompilerOptions = {
    strict: true,
    // Docs routinely show class shapes without constructors; requiring
    // definite assignment in illustrative classes adds noise, not safety.
    strictPropertyInitialization: false,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.esnext.d.ts'],
    types: ['node'],
    esModuleInterop: true,
    allowJs: false,
    // no baseUrl (deprecated in TS 6) — all paths entries are absolute
    paths: buildKyseraPaths()
  }

  return exampleProgram(files, options, signal)
}

function addStubs(files: Map<string, string>, relativeStubs: Map<string, Set<string>>): void {
  // Relative-import stub modules
  const IDENT = /^[A-Za-z_$][\w$]*$/
  for (const [specifier, names] of relativeStubs) {
    // write the stub where module resolution will actually look for it
    const stubPath = resolve(snippetRoot, `${specifier}.ts`)
    if (!stubPath.startsWith(virtualRoot + sep)) {
      report(`  WARNING: relative import escapes the examples directory, not stubbed: ${specifier}`)
      continue
    }
    const lines: string[] = ['/* auto-generated stub for doc snippets */']
    for (const name of names) {
      if (name === 'default') {
        lines.push('declare const _default: any', 'export default _default')
      } else if (IDENT.test(name)) {
        const type = KNOWN_EXPORT_TYPES[name] ?? 'any'
        lines.push(`export declare const ${name}: ${type}`)
        lines.push(`export type ${name} = any`)
      }
    }
    lines.push('export {}')
    files.set(stubPath, `${lines.join('\n')}\n`)
  }
}

function snippetErrors(
  snippets: Snippet[],
  diagnostics: readonly ts.Diagnostic[],
  censusByFile: Map<string, FileCensus>
): string[] {
  const genToSnippet = new Map(snippets.map(s => [s.genPath.split(sep).join('/'), s]))
  const errors: string[] = []
  let internalErrors = 0
  let sourceErrors = 0

  for (const diag of diagnostics) {
    const message = ts.flattenDiagnosticMessageText(diag.messageText, ' ')
    if (!diag.file) {
      errors.push(`(global) TS${String(diag.code)} ${message}`)
      continue
    }
    const fileName = resolve(diag.file.fileName).split(sep).join('/')
    const snip = genToSnippet.get(fileName)
    if (!snip) {
      if (resolve(diag.file.fileName).startsWith(virtualRoot + sep)) internalErrors++
      else sourceErrors++
      continue
    }
    const { line } = diag.file.getLineAndCharacterOfPosition(diag.start ?? 0)
    const mdLine = snip.fenceLine + line + 1
    errors.push(`${snip.docPath}:${String(mdLine)}: TS${String(diag.code)} ${message}`)
    const fileCensus = censusByFile.get(snip.docPath)
    if (fileCensus) fileCensus.failed++
  }

  if (sourceErrors > 0) {
    report(`  note: ${String(sourceErrors)} diagnostic(s) in non-snippet sources were ignored`)
  }
  if (internalErrors > 0) {
    errors.push(`${String(internalErrors)} diagnostic(s) in generated scaffolding`)
  }

  return errors
}

function reportCensus(censusByFile: Map<string, FileCensus>): void {
  // Census by section (top-level dir under website/docs, root files → "root")
  const sections = new Map<string, { checked: number; skipped: number; failed: number }>()
  for (const census of censusByFile.values()) {
    const rel = census.docPath.replace(/^website\/docs\//, '')
    const section = rel.includes('/') ? (rel.split('/')[0] ?? 'root') : 'root'
    const agg = sections.get(section) ?? { checked: 0, skipped: 0, failed: 0 }
    agg.checked += census.checked
    agg.skipped += census.skipped
    agg.failed += census.failed
    sections.set(section, agg)
  }

  report('Doc snippet typecheck census')
  report('----------------------------')
  let tChecked = 0
  let tSkipped = 0
  let tFailed = 0
  for (const [section, agg] of [...sections.entries()].sort()) {
    report(
      `  ${section.padEnd(14)} checked ${String(agg.checked).padStart(4)}  skipped ${String(
        agg.skipped
      ).padStart(3)}  failed ${String(agg.failed).padStart(3)}`
    )
    tChecked += agg.checked
    tSkipped += agg.skipped
    tFailed += agg.failed
  }
  report('----------------------------')
  report(
    `  total          checked ${String(tChecked)}  skipped ${String(tSkipped)}  failed ${String(tFailed)}`
  )
}

export function sitemap(routes: string[]): string {
  const entries = [...routes]
    .map(route => publicRoutePath(route))
    .sort()
    .map(route => {
      if (!/^\/[\w./-]*$/.test(route) || new URL(route, 'https://kysera.dev').pathname !== route)
        throw new Error('Invalid sitemap path ' + route)
      return '  <url><loc>https://kysera.dev' + route + '</loc></url>'
    })
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    ''
  ].join('\n')
}

interface Route {
  id: string
  route: string
  source: string
  anchors: string[]
}

type SidebarEntry = { type: 'doc'; id: string } | { type: 'category'; items: SidebarEntry[] }

function readContract(): Route[] {
  const contract: unknown = JSON.parse(
    readFileSync(join(website, 'src/data/route-contract.json'), 'utf8')
  )
  if (!Array.isArray(contract) || !contract.length)
    throw new Error('Invalid website route contract')
  return contract as Route[]
}

/** Only the explicit sitemap level may update this tracked file. */
export function writeSitemap(): void {
  const enRoutes = ['/', '/search', ...readContract().map(item => item.route)]
  const allRoutes = SUPPORTED_LOCALES.flatMap(locale =>
    enRoutes.map(route => localizeRoute(route, locale))
  )
  writeFileSync(join(website, 'static/sitemap.xml'), sitemap(allRoutes))
}

function htmlAttributes(tag: string): Record<string, string> {
  const result: Record<string, string> = Object.create(null) as Record<string, string>
  for (const [, name, value, single] of tag.matchAll(
    /\s([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  )) {
    if (name) result[name.toLowerCase()] = value ?? single ?? ''
  }
  return result
}

function isNotFoundRoute(route: string): boolean {
  return route === '/404' || route.endsWith('/404')
}

function localeOfRoute(route: string): string {
  const first = route.split('/', 2)[1] ?? ''
  return TRANSLATED_LOCALE_SET.has(first) ? first : 'en'
}

function baseOfRoute(route: string, locale: string): string {
  if (locale === 'en') return route
  return route.slice(locale.length + 1) || '/'
}

function scanDirectoryCollisions(
  output: string,
  dir: string,
  failures: string[],
  signal?: AbortSignal
): void {
  const entries = readdirSync(dir, { withFileTypes: true })
  const subdirs = new Set(entries.filter(e => e.isDirectory()).map(e => e.name))
  for (const item of entries) {
    signal?.throwIfAborted()
    const file = join(dir, item.name)
    if (item.isDirectory()) {
      scanDirectoryCollisions(output, file, failures, signal)
      continue
    }
    if (!item.name.endsWith('.html')) continue
    const stem = item.name.slice(0, -5)
    if (subdirs.has(stem) && !existsSync(join(dir, stem, 'index.html'))) {
      failures.push(
        `Pages directory collision: ${relative(output, file)} collides with ${relative(output, join(dir, stem))}/`
      )
    }
  }
}

function checkAlternateLink(
  route: string,
  base: string,
  origin: string,
  hreflang: string,
  href: string | undefined,
  seen: Set<string>,
  failures: string[]
): void {
  if (seen.has(hreflang)) failures.push(`${route}: duplicate hreflang ${hreflang}`)
  seen.add(hreflang)
  const target = hreflang === 'x-default' ? 'en' : hreflang
  if (!(SUPPORTED_LOCALES as readonly string[]).includes(target)) {
    failures.push(`${route}: unexpected hreflang ${hreflang}`)
    return
  }
  const expected = origin + publicRoutePath(localizeRoute(base, target))
  if (href !== expected) {
    failures.push(`${route}: hreflang ${hreflang} must point to ${expected}, got ${href ?? 'none'}`)
  }
}

function checkHeadLinks(
  route: string,
  base: string,
  origin: string,
  head: string,
  failures: string[]
): void {
  const seen = new Set<string>()
  let canonical = 0

  for (const [tag] of head.matchAll(/<link\b[^>]*>/gi)) {
    const { rel, hreflang, href } = htmlAttributes(tag)
    const relations = rel?.toLowerCase().split(/\s+/) ?? []
    if (relations.includes('canonical')) {
      canonical++
      const expectedCanonical = origin + publicRoutePath(route)
      if (href !== expectedCanonical) {
        failures.push(`${route}: incorrect canonical URL ${href ?? 'none'} (expected ${expectedCanonical})`)
      }
    }
    if (relations.includes('alternate') && hreflang !== undefined) {
      checkAlternateLink(route, base, origin, hreflang, href, seen, failures)
    }
  }
  if (canonical !== 1) failures.push(`${route}: expected one canonical URL, got ${String(canonical)}`)
  for (const alt of [...SUPPORTED_LOCALES, 'x-default']) {
    if (!seen.has(alt)) failures.push(`${route}: missing hreflang ${alt}`)
  }
}

function routeDiskPath(route: string): string {
  if (route === '/') return 'index.html'
  return isNotFoundRoute(route) ? `${route.slice(1)}.html` : `${route.slice(1)}/index.html`
}

function checkPageMetadata(
  output: string,
  origin: string,
  route: string,
  locale: string,
  failures: string[]
): void {
  const base = baseOfRoute(route, locale)
  const html = readFileSync(join(output, routeDiskPath(route)), 'utf8')
  const lang = htmlAttributes(/<html\b[^>]*>/i.exec(html)?.[0] ?? '')['lang']
  if (lang !== locale) failures.push(`${route}: html lang must be ${locale}, got ${lang ?? 'none'}`)

  const head = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? ''
  const description = /<meta name="description" content="([^"]*)"/.exec(head)?.[1]
  if (!description?.trim()) failures.push(`${route}: missing page description`)

  if (isNotFoundRoute(route) && !/<meta name="robots" content="noindex"\s*\/?>/.test(head)) {
    failures.push(`${route}: missing robots noindex meta tag`)
  }
  checkHeadLinks(route, base, origin, head, failures)
}

function checkPagefindIndexes(
  output: string,
  localeCounts: Record<string, number>,
  failures: string[]
): void {
  const pagefindDir = join(output, 'pagefind')
  const entry = JSON.parse(readFileSync(join(pagefindDir, 'pagefind-entry.json'), 'utf8')) as {
    languages?: Record<string, { page_count?: number }>
  }
  const pfFiles = readdirSync(pagefindDir)
  for (const [locale, count] of Object.entries(localeCounts)) {
    const [tag] = Intl.getCanonicalLocales(locale)
    const names = pfFiles.filter(name => name.toLowerCase().startsWith('lumen-titles.' + locale + '.'))
    if (names.length !== 1 || !tag || !names[0]?.startsWith('lumen-titles.' + tag + '.')) {
      failures.push(`Expected one canonical title index for ${locale}, got ${String(names.length)}`)
    } else {
      const bytes = readFileSync(join(pagefindDir, names[0]))
      const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16)
      if (names[0] !== `lumen-titles.${tag}.${hash}.json`) {
        failures.push(`Incorrect title index hash for ${locale}`)
      }
    }
    const indexed = entry.languages?.[locale]?.page_count
    if (indexed !== count) {
      failures.push(`Pagefind ${locale}: expected ${String(count)} indexed pages, got ${String(indexed ?? 'none')}`)
    }
  }
  for (const language of Object.keys(entry.languages ?? {})) {
    if (!(SUPPORTED_LOCALES as readonly string[]).includes(language)) {
      failures.push(`Unexpected Pagefind language: ${language}`)
    }
  }
}

function checkDirectoryCollisionsAndMetadata(
  output: string,
  origin: string,
  routes: string[],
  signal?: AbortSignal
): Record<string, number> {
  const localeCounts: Record<string, number> = Object.fromEntries(
    SUPPORTED_LOCALES.map(locale => [locale, 0])
  )
  const failures: string[] = []
  scanDirectoryCollisions(output, output, failures, signal)

  for (const route of routes) {
    signal?.throwIfAborted()
    const locale = localeOfRoute(route)
    localeCounts[locale] = (localeCounts[locale] ?? 0) + 1
    checkPageMetadata(output, origin, route, locale, failures)
  }

  checkPagefindIndexes(output, localeCounts, failures)
  if (failures.length) {
    throw new Error('Multilingual route verification failed\n' + failures.slice(0, 60).join('\n'))
  }
  return localeCounts
}

function checkLocaleSidebars(
  sidebars: Record<string, SidebarEntry[] | undefined>,
  baseline: Route[]
): void {
  for (const locale of SUPPORTED_LOCALES) {
    const key = locale === 'en' ? 'docs' : `${locale}-docs`
    const entries = sidebars[key]
    assert.ok(entries, `Missing sidebar in sidebars.json: ${key}`)
    const docs = new Set<string>()
    const visit = (items: SidebarEntry[]): void => {
      for (const item of items) {
        if (item.type === 'category') visit(item.items)
        if (item.type !== 'doc') continue
        assert.ok(!docs.has(item.id), `Repeated document in sidebar ${key}: ${item.id}`)
        docs.add(item.id)
      }
    }
    visit(entries)
    for (const { id, source, route } of baseline) {
      const expectedId = locale === 'en' ? id : `${locale}/${id}`
      assert.ok(docs.delete(expectedId), `Missing sidebar entry in ${key}: ${expectedId}`)
      if (locale === 'en') {
        assert.equal(source, 'docs/' + id + '.md')
        assert.equal(route, '/docs/' + id)
      }
    }
    assert.equal(docs.size, 0, `Extra sidebar entries in ${key}: ${[...docs].join(', ')}`)
  }
}

export function checkRoutes(signal?: AbortSignal): void {
  const output = resolve(website, process.env['LUMEN_OUT_DIR'] ?? 'dist')
  const baseline = readContract()
  const sidebars = JSON.parse(readFileSync(join(website, 'src/data/sidebars.json'), 'utf8')) as Record<
    string,
    SidebarEntry[] | undefined
  >
  checkLocaleSidebars(sidebars, baseline)

  const fullBaseline = SUPPORTED_LOCALES.flatMap(locale => [
    ...baseline.map(item => ({ route: localizeRoute(item.route, locale), anchors: item.anchors })),
    { route: localizeRoute('/', locale), anchors: [] },
    { route: localizeRoute('/search', locale), anchors: ['search-kysera-documentation'] },
    { route: localizeRoute('/404', locale), anchors: ['page-not-found'] }
  ])

  const { routes, anchors, links } = verifyStaticSite({
    output,
    origin: 'https://kysera.dev',
    baseline: fullBaseline,
    requiredFiles: [
      '/pagefind/pagefind.js',
      '/llms.txt',
      '/CNAME',
      '/sitemap.xml',
      '/robots.txt',
      '/404.html',
      ...TRANSLATED_LOCALES.flatMap(loc => [`/${loc}/index.html`, `/${loc}/404.html`])
    ],
    ...(signal && { signal })
  })
  const localeCounts = checkDirectoryCollisionsAndMetadata(output, 'https://kysera.dev', routes, signal)
  assert.equal(readFileSync(join(output, 'CNAME'), 'utf8').trim(), 'kysera.dev')
  assert.equal(
    readFileSync(join(output, 'sitemap.xml'), 'utf8'),
    sitemap(routes.filter(route => !isNotFoundRoute(route))),
    'Sitemap differs from rendered routes. Run pnpm exec xec verify --level sitemap and rebuild.'
  )
  const perLocaleSummary = Object.entries(localeCounts)
    .map(([loc, count]) => `${String(count)} ${loc.toUpperCase()}`)
    .join(' / ')
  report(
    '%d pages (%s), %d baseline routes, %d anchors, %d local links and assets checked',
    routes.length,
    perLocaleSummary,
    fullBaseline.length,
    anchors,
    links
  )
}
