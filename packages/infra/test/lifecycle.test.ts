import { afterEach, describe, expect, it, vi } from 'vitest'
import { silentLogger } from '@kysera/core'
import type { Kysely } from 'kysely'
import { HealthMonitor } from '../src/health/monitor.js'
import { createShutdownController } from '../src/shutdown.js'

function probe(execute: () => Promise<unknown>) {
  return { selectNoFrom: () => ({ execute }) } as unknown as Kysely<never>
}

describe('HealthMonitor lifecycle', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('discards the old result across stop/start without overlapping probes', async () => {
    vi.useFakeTimers()
    const execute = vi.fn(async () => {
      await new Promise(resolve => setTimeout(resolve, 20))
      return [{ ping: 1 }]
    })
    const monitor = new HealthMonitor(probe(execute), { intervalMs: 50, logger: silentLogger })
    const old = vi.fn()
    const current = vi.fn()
    monitor.start(old)
    monitor.stop()
    monitor.start(current)
    await vi.advanceTimersByTimeAsync(25)
    expect(execute).toHaveBeenCalledTimes(1)
    expect(old).not.toHaveBeenCalled()
    expect(monitor.getLastCheck()).toBeUndefined()
    await vi.advanceTimersByTimeAsync(50)
    expect(current).toHaveBeenCalledTimes(1)
    expect(monitor.getLastCheck()?.status).toBe('healthy')
    monitor.destroy()
  })

  it('returns each manual result without letting an older check replace a newer one', async () => {
    let finish!: () => void
    const pending = new Promise<void>(resolve => { finish = resolve })
    const execute = vi.fn().mockReturnValueOnce(pending).mockRejectedValueOnce(new Error('new'))
    const monitor = new HealthMonitor(probe(execute), { logger: silentLogger })
    const first = monitor.checkNow()
    const second = await monitor.checkNow()
    finish()
    expect((await first).errors).toBeUndefined()
    expect(second.errors).toEqual(['new'])
    expect(monitor.getLastCheck()).toBe(second)
  })

  it('ignores a late manual check from a previous generation', async () => {
    vi.useFakeTimers()
    let finish!: () => void
    const pending = new Promise<void>(resolve => { finish = resolve })
    const execute = vi.fn().mockResolvedValueOnce([]).mockReturnValueOnce(pending)
      .mockRejectedValueOnce(new Error('restarted'))
    const monitor = new HealthMonitor(probe(execute), { logger: silentLogger })
    monitor.start()
    await vi.advanceTimersByTimeAsync(0)
    const manual = monitor.checkNow()
    monitor.stop()
    monitor.start()
    await vi.advanceTimersByTimeAsync(0)
    finish()
    expect((await manual).errors).toBeUndefined()
    expect(monitor.getLastCheck()?.errors).toEqual(['restarted'])
    monitor.stop()
  })

  it('drops outdated periodic notifications after a newer manual check', async () => {
    vi.useFakeTimers()
    let finish!: () => void
    const pending = new Promise<void>(resolve => { finish = resolve })
    const execute = vi.fn().mockReturnValueOnce(pending).mockRejectedValueOnce(new Error('new'))
    const listener = vi.fn()
    const monitor = new HealthMonitor(probe(execute), { logger: silentLogger })
    monitor.start(listener)
    const current = await monitor.checkNow()
    finish()
    await vi.advanceTimersByTimeAsync(0)
    expect(monitor.getLastCheck()).toBe(current)
    expect(listener).not.toHaveBeenCalled()
    monitor.stop()
  })

  it('invalidates pending manual publication on stop even without an interval', async () => {
    const monitor = new HealthMonitor(probe(async () => []), { logger: silentLogger })
    const check = monitor.checkNow()
    monitor.stop()
    expect((await check).errors).toBeUndefined()
    expect(monitor.getLastCheck()).toBeUndefined()
  })

  it('preserves database health when a listener throws or rejects', async () => {
    vi.useFakeTimers()
    const error = vi.fn()
    const listener = vi.fn().mockImplementationOnce(() => {
      throw new Error('listener failed')
    })

    const monitor = new HealthMonitor(
      probe(async () => []),
      {
        intervalMs: 100,
        logger: { ...silentLogger, error }
      }
    )
    monitor.start(listener)
    await vi.advanceTimersByTimeAsync(0)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(monitor.getLastCheck()?.status).toBe('healthy')
    listener.mockRejectedValueOnce(new Error('async listener failed'))
    await vi.advanceTimersByTimeAsync(100)
    expect(listener).toHaveBeenCalledTimes(2)
    expect(monitor.getLastCheck()?.status).toBe('healthy')
    expect(error).toHaveBeenCalledTimes(2)
    monitor.stop()
  })
})

describe('shutdown controller lifecycle', () => {
  it('shares a single shutdown failure with overlapping manual callers', async () => {
    const error = new Error('close failed')
    const destroy = vi.fn().mockRejectedValue(error)
    const controller = createShutdownController({ destroy } as unknown as Kysely<never>, {
      logger: silentLogger
    })
    const results = await Promise.allSettled([controller.execute(), controller.execute()])
    expect(destroy).toHaveBeenCalledTimes(1)
    expect(results).toEqual([
      { status: 'rejected', reason: error },
      { status: 'rejected', reason: error }
    ])
  })

  it('shares one operation between repeated registration, a signal and manual shutdown', async () => {
    const handlers: Array<() => void> = []
    const on = vi.spyOn(process, 'on').mockImplementation(((_signal: string, fn: () => void) => {
      handlers.push(fn)
      return process
    }) as never)
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never)
    try {
      const destroy = vi.fn().mockResolvedValue(undefined)
      const controller = createShutdownController({ destroy } as unknown as Kysely<never>, {
        signals: ['SIGTERM'],
        logger: silentLogger
      })
      controller.registerSignals()
      controller.registerSignals()
      for (const handler of handlers) handler()
      const shuttingDown = controller.isShuttingDown()
      await controller.execute()
      expect(handlers).toHaveLength(1)
      expect(shuttingDown).toBe(true)
      expect(destroy).toHaveBeenCalledTimes(1)
      expect(exit).toHaveBeenCalledExactlyOnceWith(0)
    } finally {
      on.mockRestore()
      exit.mockRestore()
    }
  })
})
