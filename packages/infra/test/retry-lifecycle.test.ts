import Database from 'better-sqlite3'
import { CommittedTransactionError, Kysely, SqliteDialect } from 'kysely'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { withRetry, withTransactionRetry } from '../src/resilience/index.js'

const busy = Object.assign(new Error('retry'), { code: 'SQLITE_BUSY' })

describe('retry lifecycle', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it.each([
    { maxAttempts: Number.NaN },
    { maxAttempts: Infinity },
    { maxAttempts: 1.5 },
    { delayMs: -1 },
    { maxDelayMs: Number.NaN },
    { maxDelayMs: 2 ** 31 },
    { jitterFactor: Infinity },
    { jitterFactor: -1 }
  ])('rejects invalid bounds %o before starting work', async options => {
    const start = vi.fn().mockResolvedValue('done')
    const pending = withRetry(start, options)
    await expect(pending).rejects.toBeInstanceOf(RangeError)
    await expect(pending).rejects.toThrow(Object.keys(options)[0])
    expect(start).not.toHaveBeenCalled()
  })

  it('caps jitter and detaches the abort listener on ordinary wake-up', async () => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const { signal } = new AbortController()
    const add = vi.spyOn(signal, 'addEventListener')
    const remove = vi.spyOn(signal, 'removeEventListener')
    const run = vi.fn().mockRejectedValueOnce(busy).mockResolvedValue('ok')
    const pending = withRetry(run, { signal, delayMs: 100, maxDelayMs: 100 })
    await vi.advanceTimersByTimeAsync(100)
    expect(run).toHaveBeenCalledTimes(2)
    expect(await pending).toBe('ok')
    expect(add).toHaveBeenCalledTimes(1)
    expect(remove).toHaveBeenCalledWith('abort', add.mock.calls[0]![1])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cancels a pending retry only after rollback and never replays the transaction', async () => {
    vi.useFakeTimers()
    const sqlite = new Database(':memory:')
    sqlite.exec('CREATE TABLE entries (amount INTEGER NOT NULL)')
    const db = new Kysely<{ entries: { amount: number } }>({
      dialect: new SqliteDialect({ database: sqlite })
    })
    const controller = new AbortController()
    const error = new Error('cancelled')
    let attempts = 0
    try {
      const result = withTransactionRetry(
        db,
        async trx => {
          attempts++
          await trx.insertInto('entries').values({ amount: attempts }).execute()
          throw busy
        },
        { signal: controller.signal, delayMs: 1000 }
      ).catch((err: unknown) => err)
      await vi.advanceTimersByTimeAsync(0)
      expect(sqlite.inTransaction).toBe(false)
      expect(vi.getTimerCount()).toBe(1)
      controller.abort(error)
      expect(vi.getTimerCount()).toBe(0)
      await vi.advanceTimersByTimeAsync(2000)
      expect(await result).toBe(error)
      expect(attempts).toBe(1)
      expect(await db.selectFrom('entries').selectAll().execute()).toEqual([])
    } finally {
      await db.destroy()
    }
  })

  it('checks cancellation both before the first attempt and immediately after onRetry', async () => {
    vi.useFakeTimers()
    const error = new Error('cancelled')
    const run = vi.fn().mockRejectedValueOnce(busy).mockResolvedValue('ok')
    const before = withRetry(run, { signal: AbortSignal.abort(error) }).catch((err: unknown) => err)
    await vi.runAllTimersAsync()
    expect(await before).toBe(error)
    expect(run).not.toHaveBeenCalled()

    const controller = new AbortController()
    const after = withRetry(run, {
      signal: controller.signal,
      onRetry: () => controller.abort(error)
    }).catch((err: unknown) => err)
    await vi.advanceTimersByTimeAsync(0)
    expect(vi.getTimerCount()).toBe(0)
    expect(await after).toBe(error)
    expect(run).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('awaits a failed async retry observer before issuing another attempt', async () => {
    vi.useFakeTimers()
    const failure = new Error('journal rejected')
    let fail!: (error: Error) => void
    const journal = new Promise<void>((_, reject) => { fail = reject })
    // Keep the fixture safe if the observer promise is accidentally ignored.
    void journal.catch(() => {})
    const run = vi.fn().mockRejectedValueOnce(busy).mockResolvedValue('unexpected retry')
    const onRetry = vi.fn(() => journal)
    const result = withRetry(run, { onRetry, delayMs: 0 }).catch((err: unknown) => err)
    await vi.advanceTimersByTimeAsync(1)
    fail(failure)
    await vi.runAllTimersAsync()
    expect(await result).toBe(failure)
    expect(run).toHaveBeenCalledTimes(1)
    expect(onRetry).toHaveBeenCalledWith(1, busy)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps synchronous observers returning a count compatible', async () => {
    vi.useFakeTimers()
    const attempts: number[] = []
    const run = vi.fn().mockRejectedValueOnce(busy).mockResolvedValue('done')
    const pending = withRetry(run, { delayMs: 0, onRetry: attempt => attempts.push(attempt) })
    await vi.runAllTimersAsync()
    expect(await pending).toBe('done')
    expect(attempts).toEqual([1])
  })

  it('honors the completed write outcome even on concurrent abort', async () => {
    const first = new AbortController()
    const second = new AbortController()
    const committed = new CommittedTransactionError({ cause: busy })
    await expect(
      withRetry(
        async () => {
          first.abort()
          return 'receipt'
        },
        { signal: first.signal }
      )
    ).resolves.toBe('receipt')
    await expect(
      withRetry(
        async () => {
          second.abort()
          throw committed
        },
        { signal: second.signal, shouldRetry: () => true }
      )
    ).rejects.toBe(committed)
  })
})
