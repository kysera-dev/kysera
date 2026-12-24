/**
 * detectDialect against a REAL Kysely dialect instance (not fabricated mocks).
 *
 * The existing dialect-detection.test.ts builds mock compile() outputs by
 * hand, so a regression in real quoting behavior would never be caught.
 * SQLite is the only driver available in-process; postgres/mysql are covered
 * by the multi-db suites.
 */
import { describe, it, expect, afterAll } from 'vitest'
import { createExecutorSync } from '@kysera/executor'
import { Kysely, SqliteDialect } from 'kysely'
import Database from 'better-sqlite3'
import { detectDialect } from '../src/dialect-detection.js'

describe('detectDialect with real dialects', () => {
  type DB = { t: { id: number } }
  const db = new Kysely<DB>({
    dialect: new SqliteDialect({ database: new Database(':memory:') })
  })

  afterAll(async () => {
    await db.destroy()
  })

  it('detects sqlite from a real SqliteDialect instance', () => {
    expect(detectDialect(db)).toBe('sqlite')
  })

  it('does not dispatch a compile-only probe to application query interceptors', async () => {
    const tables: string[] = []
    const executor = createExecutorSync(db, [
      {
        name: 'observer',
        version: '1',
        interceptQuery(query, context) {
          tables.push(context.table)
          return query
        }
      }
    ])

    expect(detectDialect<DB>(executor)).toBe('sqlite')
    await executor.transaction().execute(async trx => {
      expect(detectDialect<DB>(trx)).toBe('sqlite')
      trx.selectFrom('t').selectAll().compile()
    })
    expect(tables).toEqual(['t'])
  })

  it('detects sqlite from a real transaction', async () => {
    await db.transaction().execute(async trx => {
      expect(detectDialect<DB>(trx)).toBe('sqlite')
    })
  })
})
