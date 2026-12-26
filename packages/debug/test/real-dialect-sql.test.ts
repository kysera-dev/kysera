/**
 * withDebug must log SQL compiled by the wrapped database's OWN dialect
 * compiler (previously it always used DefaultQueryCompiler, so logged SQL
 * could differ from what the driver actually received).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { Kysely, sql, SqliteDialect, type Generated } from 'kysely'
import Database from 'better-sqlite3'
import { withDebug } from '../src/index.js'
import { silentLogger } from '@kysera/core'

interface DB {
  users: { id: Generated<bigint>; name: string }
}

describe('withDebug against a real dialect', () => {
  let db: Kysely<DB>

  beforeEach(async () => {
    db = new Kysely<DB>({
      dialect: new SqliteDialect({ database: new Database(':memory:').defaultSafeIntegers() })
    })
    await db.schema
      .createTable('users')
      .addColumn('id', 'integer', c => c.primaryKey().autoIncrement())
      .addColumn('name', 'text')
      .execute()
  })

  afterEach(async () => {
    await db.destroy()
  })

  it('records dialect-correct SQL and parameters in metrics', async () => {
    const debugDb = withDebug(db, { logQuery: false, logger: silentLogger })

    await debugDb.insertInto('users').values({ name: 'alice' }).execute()
    await debugDb.selectFrom('users').selectAll().where('name', '=', 'alice').execute()

    const metrics = debugDb.getMetrics()
    const select = metrics.find(m => m.sql.startsWith('select'))
    expect(select).toBeDefined()
    // SQLite compiler: double-quoted identifiers + positional ? placeholders
    expect(select!.sql).toBe('select * from "users" where "name" = ?')
    expect(select!.params).toEqual(['alice'])
    expect(select!.duration).toBeGreaterThanOrEqual(0)
  })

  it('logs exact bigint values without rejecting a committed insert or coercing metrics', async () => {
    const messages: string[] = []
    const debugDb = withDebug(db, {
      logParams: true,
      logger: { ...silentLogger, debug: message => messages.push(message) }
    })
    const user = { id: 9007199254740993n, name: 'alice' }
    const result = await debugDb.insertInto('users').values(user).executeTakeFirst()

    expect(result.insertId).toBe(user.id)
    expect(result.numInsertedOrUpdatedRows).toBe(1n)
    expect(await db.selectFrom('users').selectAll().execute()).toEqual([user])
    expect(debugDb.getMetrics()[0]?.params).toEqual([user.id, user.name])
    expect(messages[0]).toContain('[Params] ["9007199254740993","alice"]')

    // A real driver error must still reach the caller.
    await expect(debugDb.insertInto('users').values(user).execute()).rejects.toThrow(
      'UNIQUE constraint failed'
    )
    expect(debugDb.getMetrics()).toHaveLength(1)
  })

  it('keeps parameters private unless both query and parameter logging are enabled', async () => {
    const messages: string[] = []
    const logger = { ...silentLogger, debug: (message: string) => messages.push(message) }
    const user = { id: 3n, name: 'private value' }

    await withDebug(db, { logger }).insertInto('users').values(user).execute()
    expect(messages[0]).toContain('[SQL]')
    expect(messages.join('')).not.toContain('[Params]')
    expect(messages.join('')).not.toContain(user.name)

    messages.length = 0
    await withDebug(db, { logger, logQuery: false, logParams: true })
      .selectFrom('users')
      .selectAll()
      .where('id', '=', user.id)
      .execute()
    expect(messages).toEqual([])
  })

  it('omits failed parameter serialization without exposing the value or the error', async () => {
    const messages: string[] = []
    const debugDb = withDebug(db, {
      logParams: true,
      logger: { ...silentLogger, debug: message => messages.push(message) }
    })
    const bytes = Buffer.from('private bytes')
    bytes.toJSON = () => {
      throw new Error('private error')
    }

    const result = await sql<{ size: bigint }>`select length(${bytes}) as size`.execute(debugDb)
    expect(result.rows).toEqual([{ size: BigInt(bytes.length) }])
    expect(messages[0]).toContain('[Params] <unserializable>')
    expect(messages.join('')).not.toContain('private')
    expect(debugDb.getMetrics()[0]?.params?.[0]).toBe(bytes)
  })

  it('isolates failed log sinks and slow-query observers from successful writes', async () => {
    const observations: string[] = []
    const debugDb = withDebug(db, {
      slowQueryThreshold: 0,
      logger: {
        ...silentLogger,
        debug() {
          throw new Error('log sink unavailable')
        }
      },
      onSlowQuery: async query => {
        observations.push(query)
        throw new Error('observer unavailable')
      }
    })

    const user = { id: 4n, name: 'bob' }
    await debugDb.insertInto('users').values(user).execute()
    expect(observations).toEqual([debugDb.getMetrics()[0]?.sql])
    expect(await db.selectFrom('users').selectAll().execute()).toEqual([user])
  })

  it('measures duration for real query execution', async () => {
    const slowCalls: Array<{ sql: string; duration: number }> = []
    const debugDb = withDebug(db, {
      logQuery: false,
      logger: silentLogger,
      slowQueryThreshold: 0.0001,
      onSlowQuery: (sql, duration) => slowCalls.push({ sql, duration })
    })

    await debugDb.selectFrom('users').selectAll().execute()
    expect(slowCalls.length).toBeGreaterThanOrEqual(1)
    expect(slowCalls[0]?.sql).toBe('select * from "users"')
  })
})
