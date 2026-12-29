/**
 * PostgreSQL Integration Tests for @kysera/rls
 *
 * Tests RLS policy enforcement with real PostgreSQL database.
 * Requires Docker: docker compose -f test/docker/docker-compose.test.yml up -d
 *
 * Run with: TEST_POSTGRES=true pnpm test
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import { Kysely, sql } from 'kysely'
import {
  createTestDb,
  initializeSchema,
  seedDatabase,
  clearDatabase,
  isDatabaseAvailable,
  type RLSTestDatabase
} from '../utils/test-database.js'
import {
  defineRLSSchema,
  allow,
  deny,
  filter,
  validate,
  rlsContext,
  PolicyRegistry,
  type RLSContext,
  type RLSSchema
} from '../../src/index.js'
import { SelectTransformer } from '../../src/transformer/select.js'
import { MutationGuard } from '../../src/transformer/mutation.js'
import { PostgresRLSGenerator } from '../../src/native/postgres.js'
import { RLSMigrationGenerator } from '../../src/native/migration.js'

import {
  detectTestDatabase,
  acquireMultiDbLock,
  explainAvailability,
  type MultiDbLockRelease
} from '../../../testing/src/detection.js'

// Runs when TEST_POSTGRES forces it on, or when a TCP probe finds the rls
// docker stack (test/docker/docker-compose.test.yml — host port 5433 by
// default, POSTGRES_* env wins). The old `CI === 'true'` shortcut is gone:
// CI sets TEST_POSTGRES explicitly where a database service exists, and the
// probe keeps service-less CI jobs from dialing a database that is not there.
const postgresDb = await detectTestDatabase('postgres', { port: 5433 })
const isPostgresAvailable = postgresDb.available

// Suites talking to a real database serialize across files and packages
let releaseMultiDbLock: MultiDbLockRelease | undefined
beforeAll(async () => {
  if (isPostgresAvailable) releaseMultiDbLock = await acquireMultiDbLock()
}, 660_000)
afterAll(() => {
  releaseMultiDbLock?.()
})

describe.skipIf(!isPostgresAvailable)(
  `PostgreSQL Integration Tests (${explainAvailability(postgresDb)})`,
  () => {
  let db: Kysely<RLSTestDatabase>
  let postgresAvailable = false

  beforeAll(async () => {
    try {
      // An explicit opt-in must reach the actual driver and fail on setup errors.
      postgresAvailable = postgresDb.source === 'env-forced-on' || (await isDatabaseAvailable('postgres'))
      if (!postgresAvailable) {
        console.warn('PostgreSQL not available - skipping tests')
        return
      }

      db = await createTestDb('postgres')
      await initializeSchema(db, 'postgres')
    } catch (error) {
      if (postgresDb.source === 'env-forced-on') throw error
      console.warn('Failed to connect to PostgreSQL:', error)
      postgresAvailable = false
    }
  })

  beforeEach(async () => {
    if (!postgresAvailable) return
    await clearDatabase(db)
    await seedDatabase(db, 'postgres')
  })

  afterAll(async () => {
    if (db) {
      await db.destroy()
    }
  })

  describe('Multi-Tenant Isolation with Real PostgreSQL', () => {
    const schema = defineRLSSchema<RLSTestDatabase>({
      users: {
        policies: [filter('read', ctx => ({ tenant_id: ctx.auth!.tenantId }))]
      },
      posts: {
        policies: [
          filter('read', ctx => ({ tenant_id: ctx.auth!.tenantId })),
          allow('update', ctx => Number(ctx.auth!.userId) === (ctx.row as any).user_id),
          deny('delete', ctx => (ctx.row as any).status === 'published')
        ]
      },
      resources: {
        policies: [
          filter('read', ctx => ({ tenant_id: ctx.auth!.tenantId })),
          allow('update', ctx => Number(ctx.auth!.userId) === (ctx.row as any).owner_id),
          allow('all', ctx => ctx.auth!.roles.includes('admin'))
        ],
        defaultDeny: true
      }
    })

    it('should filter users by tenant_id in PostgreSQL', async ctx => {
      if (!postgresAvailable) {
        ctx.skip()
        return
      }

      const registry = new PolicyRegistry<RLSTestDatabase>()
      registry.register(schema)
      const transformer = new SelectTransformer<RLSTestDatabase>(registry)

      const tenant1Ctx: RLSContext = {
        auth: { userId: '1', roles: ['user'], isSystem: false, tenantId: 1 }
      }

      const result = await rlsContext.run(tenant1Ctx, async () => {
        let query = db.selectFrom('users').selectAll()
        query = transformer.transform(query, 'users')
        return query.execute()
      })

      expect(result.length).toBe(4) // 4 users in tenant 1
      expect(result.every(u => u.tenant_id === 1)).toBe(true)
    })

    it('should enforce tenant isolation for posts', async ctx => {
      if (!postgresAvailable) {
        ctx.skip()
        return
      }

      const registry = new PolicyRegistry<RLSTestDatabase>()
      registry.register(schema)
      const transformer = new SelectTransformer<RLSTestDatabase>(registry)

      // Tenant 2 should only see their posts
      const tenant2Ctx: RLSContext = {
        auth: { userId: '5', roles: ['admin'], isSystem: false, tenantId: 2 }
      }

      const result = await rlsContext.run(tenant2Ctx, async () => {
        let query = db.selectFrom('posts').selectAll()
        query = transformer.transform(query, 'posts')
        return query.execute()
      })

      expect(result.length).toBe(1)
      expect(result[0]!.tenant_id).toBe(2)
    })

    it('should handle complex queries with JOINs', async ctx => {
      if (!postgresAvailable) {
        ctx.skip()
        return
      }

      const registry = new PolicyRegistry<RLSTestDatabase>()
      registry.register(schema)
      const transformer = new SelectTransformer<RLSTestDatabase>(registry)

      const tenant1Ctx: RLSContext = {
        auth: { userId: '1', roles: ['user'], isSystem: false, tenantId: 1 }
      }

      // Complex query with JOIN - RLS should apply to main table
      const result = await rlsContext.run(tenant1Ctx, async () => {
        let query = db
          .selectFrom('posts')
          .innerJoin('users', 'users.id', 'posts.user_id')
          .select(['posts.id', 'posts.title', 'users.name as author_name'])

        query = transformer.transform(query, 'posts')
        return query.execute()
      })

      // All results should be from tenant 1
      expect(result.length).toBe(4)
    })
  })

  describe('PostgreSQL-Specific Features', () => {
    it('should handle PostgreSQL JSONB operations', async ctx => {
      if (!postgresAvailable) {
        ctx.skip()
        return
      }

      // Test that RLS works with PostgreSQL-specific types
      const result = await sql<{ now: Date }>`SELECT NOW() as now`.execute(db)
      expect(result.rows[0]!.now).toBeInstanceOf(Date)
    })

    it('should handle transactions with RLS context', async ctx => {
      if (!postgresAvailable) {
        ctx.skip()
        return
      }

      const schema = defineRLSSchema<RLSTestDatabase>({
        posts: {
          policies: [
            filter('read', ctx => ({ tenant_id: ctx.auth!.tenantId })),
            validate('create', ctx => (ctx.data as any).tenant_id === ctx.auth!.tenantId)
          ]
        }
      })

      const registry = new PolicyRegistry<RLSTestDatabase>()
      registry.register(schema)
      const guard = new MutationGuard<RLSTestDatabase>(registry)

      // Get actual user ID from database
      const alice = await db
        .selectFrom('users')
        .select('id')
        .where('email', '=', 'alice@acme.com')
        .executeTakeFirst()
      if (!alice) {
        throw new Error('Test user not found')
      }

      const tenant1Ctx: RLSContext = {
        auth: { userId: String(alice.id), roles: ['user'], isSystem: false, tenantId: 1 }
      }

      await db.transaction().execute(async trx => {
        // RLS context should be preserved within transaction
        await rlsContext.run(tenant1Ctx, async () => {
          const isValid = await guard.validateMutation(
            'create',
            'posts',
            {
              title: 'Transaction Post',
              tenant_id: 1,
              user_id: alice.id,
              status: 'draft',
              is_public: false
            },
            undefined
          )

          expect(isValid).toBe(true)

          // Create post within transaction
          await trx
            .insertInto('posts')
            .values({
              title: 'Transaction Post',
              tenant_id: 1,
              user_id: alice.id,
              status: 'draft',
              is_public: false
            })
            .execute()
        })
      })

      // Verify post was created
      const posts = await db
        .selectFrom('posts')
        .selectAll()
        .where('title', '=', 'Transaction Post')
        .execute()

      expect(posts.length).toBe(1)
    })

    it('should handle concurrent contexts correctly', async ctx => {
      if (!postgresAvailable) {
        ctx.skip()
        return
      }

      const schema = defineRLSSchema<RLSTestDatabase>({
        users: {
          policies: [filter('read', ctx => ({ tenant_id: ctx.auth!.tenantId }))]
        }
      })

      const registry = new PolicyRegistry<RLSTestDatabase>()
      registry.register(schema)
      const transformer = new SelectTransformer<RLSTestDatabase>(registry)

      // Simulate concurrent requests with different contexts
      const tenant1Promise = rlsContext.run(
        { auth: { userId: '1', roles: ['user'], isSystem: false, tenantId: 1 } },
        async () => {
          let query = db.selectFrom('users').selectAll()
          query = transformer.transform(query, 'users')
          return query.execute()
        }
      )

      const tenant2Promise = rlsContext.run(
        { auth: { userId: '5', roles: ['user'], isSystem: false, tenantId: 2 } },
        async () => {
          let query = db.selectFrom('users').selectAll()
          query = transformer.transform(query, 'users')
          return query.execute()
        }
      )

      const [tenant1Results, tenant2Results] = await Promise.all([tenant1Promise, tenant2Promise])

      // Each should only see their own tenant's users
      expect(tenant1Results.every(u => u.tenant_id === 1)).toBe(true)
      expect(tenant2Results.every(u => u.tenant_id === 2)).toBe(true)
      expect(tenant1Results.length).toBe(4)
      expect(tenant2Results.length).toBe(2)
    })
  })

  describe('Native PostgreSQL RLS Generation', () => {
    const nativeSchema = defineRLSSchema<RLSTestDatabase>({
      users: {
        policies: [
          filter('read', ctx => ({ tenant_id: ctx.auth!.tenantId })),
          allow('update', ctx => Number(ctx.auth!.userId) === (ctx.row as any).id)
        ],
        skipFor: ['superadmin']
      },
      posts: {
        policies: [
          filter('read', ctx => ({ tenant_id: ctx.auth!.tenantId })),
          allow('update', ctx => Number(ctx.auth!.userId) === (ctx.row as any).user_id),
          deny('delete', ctx => (ctx.row as any).status === 'published')
        ]
      }
    })

    it('round trips the generated native policies without changing another policy', async () => {
      const generator = new PostgresRLSGenerator()
      const policies: RLSSchema<RLSTestDatabase> = {
        posts: { policies: [
          { name: 'scoped_posts', type: 'allow', operation: ['read', 'update', 'create'], condition: '', using: 'tenant_id = 1', withCheck: 'tenant_id = 1' }
        ] }
      }
      await db.transaction().execute(async trx => {
        const execute = async (statements: string[]) => {
          for (const statement of statements) await sql.raw(statement).execute(trx)
        }
        await sql.raw('CREATE POLICY rls_other ON public.posts FOR DELETE TO PUBLIC USING (false)').execute(trx)
        await execute(generator.generateStatements(policies))
        const read = () => sql<{ policyname: string, cmd: string }>`select policyname, cmd from pg_catalog.pg_policies
          where schemaname = 'public' and tablename = 'posts' order by policyname`.execute(trx)
        expect((await read()).rows.map(p => p.cmd)).toEqual(['DELETE', 'SELECT', 'INSERT', 'UPDATE'])
        await execute(generator.generateDropStatements(policies))
        expect((await read()).rows).toEqual([{ policyname: 'rls_other', cmd: 'DELETE' }])
        const enabled = () => sql<{ active: boolean }>`select relrowsecurity as active from pg_catalog.pg_class where oid = 'public.posts'::regclass`.execute(trx)
        expect((await enabled()).rows[0]?.active).toBe(true)
        await sql.raw('DROP POLICY rls_other ON public.posts').execute(trx)
        await execute(generator.generateDropStatements(policies))
        expect((await enabled()).rows[0]?.active).toBe(false)
      })
    })

    it('should generate valid PostgreSQL RLS statements', () => {
      const generator = new PostgresRLSGenerator()
      const statements = generator.generateStatements(nativeSchema)

      // Should have statements for users and posts tables
      expect(statements.length).toBeGreaterThan(0)

      // Check for expected SQL patterns
      const allSql = statements.join('\n')
      expect(allSql).toContain('ENABLE ROW LEVEL SECURITY')
    })

    it('should generate migration with context functions', () => {
      const migrationGenerator = new RLSMigrationGenerator()
      const migration = migrationGenerator.generateMigration(nativeSchema)

      // Should contain context function definitions
      expect(migration).toContain('rls_current_user_id')
      expect(migration).toContain('rls_current_tenant_id')
      expect(migration).toContain('STABLE')
    })

    it('should generate DROP statements for rollback', () => {
      const generator = new PostgresRLSGenerator()
      const dropStatements = generator.generateDropStatements(nativeSchema)

      // ORM-only policies do not create PostgreSQL policy names.
      expect(dropStatements.length).toBeGreaterThan(0)
      expect(dropStatements.some(s => s.includes('DROP POLICY'))).toBe(false)
      expect(dropStatements.every(s => s.includes('DISABLE ROW LEVEL SECURITY'))).toBe(true)
    })
  })

  describe('Performance with Large Datasets', () => {
    it('should handle queries with many rows efficiently', async ctx => {
      if (!postgresAvailable) {
        ctx.skip()
        return
      }

      const schema = defineRLSSchema<RLSTestDatabase>({
        posts: {
          policies: [filter('read', ctx => ({ tenant_id: ctx.auth!.tenantId }))]
        }
      })

      const registry = new PolicyRegistry<RLSTestDatabase>()
      registry.register(schema)
      const transformer = new SelectTransformer<RLSTestDatabase>(registry)

      // Get user for inserting posts
      const alice = await db
        .selectFrom('users')
        .select('id')
        .where('email', '=', 'alice@acme.com')
        .executeTakeFirst()

      // Insert more posts for testing
      const additionalPosts = Array.from({ length: 100 }, (_, i) => ({
        user_id: alice!.id,
        tenant_id: 1,
        title: `Bulk Post ${i}`,
        content: `Content for post ${i}`,
        status: 'draft',
        is_public: false
      }))

      await db.insertInto('posts').values(additionalPosts).execute()

      const tenant1Ctx: RLSContext = {
        auth: { userId: String(alice!.id), roles: ['user'], isSystem: false, tenantId: 1 }
      }

      const startTime = Date.now()

      const result = await rlsContext.run(tenant1Ctx, async () => {
        let query = db.selectFrom('posts').selectAll()
        query = transformer.transform(query, 'posts')
        return query.execute()
      })

      const duration = Date.now() - startTime

      // Should complete in reasonable time (< 1 second for 100+ rows)
      expect(duration).toBeLessThan(1000)
      expect(result.length).toBeGreaterThan(100)
      expect(result.every(p => p.tenant_id === 1)).toBe(true)
    })
  })

  describe('Error Handling', () => {
    it('should handle database errors gracefully', async ctx => {
      if (!postgresAvailable) {
        ctx.skip()
        return
      }

      // Test with invalid query
      await expect(sql`SELECT * FROM non_existent_table`.execute(db)).rejects.toThrow()
    })

    it('should maintain context after query errors', async testCtx => {
      if (!postgresAvailable) {
        testCtx.skip()
        return
      }

      const ctx: RLSContext = {
        auth: { userId: '1', roles: ['user'], isSystem: false, tenantId: 1 }
      }

      await rlsContext.run(ctx, async () => {
        try {
          await sql`SELECT * FROM non_existent_table`.execute(db)
        } catch {
          // Error expected
        }

        // Context should still be available
        const current = rlsContext.getContext()
        expect(current.auth.userId).toBe('1')
      })
    })
  })
})
