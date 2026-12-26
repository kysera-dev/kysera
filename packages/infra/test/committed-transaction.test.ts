import Database from 'better-sqlite3'
import {
  CommittedTransactionError,
  isAbortedTransactionError,
  Kysely,
  markAsCommittedTransactionErrorOrThrow,
  SqliteDialect,
  SqliteDriver,
  sql,
  type DatabaseConnection,
  type Transaction
} from 'kysely'
import { describe, expect, it } from 'vitest'
import {
  isSerializationError,
  isTransientError,
  withRetry,
  withTransactionRetry
} from '../src/resilience/index.js'

interface Ledger {
  entries: { amount: number }
}

describe('committed transactions', () => {
  it('preserves the driver outcome even under a retryable outer error', () => {
    const busy = Object.assign(new Error('busy'), { code: 'SQLITE_BUSY' })
    const committed = new CommittedTransactionError({ cause: busy })
    const outer = Object.assign(new Error('wrapped', { cause: committed }), {
      code: '40001'
    })

    expect(isSerializationError(busy)).toBe(true)
    expect(isSerializationError(committed)).toBe(false)
    expect(isSerializationError(outer)).toBe(false)
    expect(isTransientError(outer)).toBe(false)
  })

  it('applies the same guard to a failure grouped with cleanup errors', async () => {
    const committed = new CommittedTransactionError()
    const nested = new AggregateError([
      new Error('cleanup'),
      new Error('driver', { cause: committed })
    ])
    const error = Object.assign(new AggregateError([nested]), {
      code: '40001'
    })
    let attempts = 0
    const run = async (): Promise<never> => {
      attempts++
      throw error
    }

    await expect(
      withRetry(run, { maxAttempts: 2, delayMs: 0, shouldRetry: () => true })
    ).rejects.toBe(error)
    expect(attempts).toBe(1)
    expect(isSerializationError(error)).toBe(false)
    expect(isTransientError(error)).toBe(false)
    expect(isSerializationError(Object.assign(new AggregateError([]), { code: '40001' }))).toBe(
      true
    )
  })

  it('does not replay a write with an unreadable or cyclic outcome', () => {
    const cyclic = new Error('wrapped')
    cyclic.cause = cyclic
    const unreadable = Object.defineProperty(new Error('wrapper'), 'cause', {
      get() {
        throw new Error('unavailable')
      }
    })
    for (const error of [cyclic, unreadable]) {
      Object.assign(error, { code: '40001' })
      expect(isSerializationError(error)).toBe(false)
      expect(isTransientError(error)).toBe(false)
    }
  })

  it('keeps the SQLite constraint error if the statement rolled back the transaction', async () => {
    const native = new Database(':memory:')
    native.exec('CREATE TABLE entries (amount INTEGER NOT NULL UNIQUE)')
    const db = new Kysely<Ledger>({ dialect: new SqliteDialect({ database: native }) })
    let attempts = 0
    try {
      const result = withTransactionRetry(db, async trx => {
        attempts++
        await trx.insertInto('entries').values({ amount: 100 }).execute()
        await sql`INSERT OR ROLLBACK INTO entries (amount) VALUES (100)`.execute(trx)
      })
      await expect(result).rejects.toMatchObject({ code: 'SQLITE_CONSTRAINT_UNIQUE' })
      await expect(result.catch(isAbortedTransactionError)).resolves.toBe(true)
      expect(attempts).toBe(1)
      expect(await db.selectFrom('entries').selectAll().execute()).toEqual([])
    } finally {
      await db.destroy()
    }
  })

  it.each(['transaction', 'generic'] as const)(
    'never repeats a SQLite write after the commit, even with a custom %s retry predicate',
    async kind => {
      const native = new Database(':memory:')
      native.exec('CREATE TABLE entries (amount INTEGER NOT NULL)')
      const failure = Object.assign(new Error('post-commit failure'), { code: '40001' })
      // Only the error after the actual COMMIT is injected. Kysely handles
      // transaction state, rollback decisions and connection release itself.
      class PostCommitDriver extends SqliteDriver {
        override async commitTransaction(connection: DatabaseConnection): Promise<void> {
          await super.commitTransaction(connection)
          markAsCommittedTransactionErrorOrThrow(failure)
          throw failure
        }
      }
      class PostCommitDialect extends SqliteDialect {
        override createDriver(): SqliteDriver {
          return new PostCommitDriver({ database: native })
        }
      }
      const db = new Kysely<Ledger>({ dialect: new PostCommitDialect({ database: native }) })
      const write = (trx: Transaction<Ledger>) =>
        trx.insertInto('entries').values({ amount: 100 }).execute()
      const options = { delayMs: 0, maxAttempts: 2, shouldRetry: () => true }
      try {
        const result =
          kind === 'transaction'
            ? withTransactionRetry(db, write, options)
            : withRetry(() => db.transaction().execute(write), options)
        await expect(result).rejects.toBe(failure)
        expect(await db.selectFrom('entries').selectAll().execute()).toEqual([{ amount: 100 }])
      } finally {
        await db.destroy()
      }
    }
  )
})
