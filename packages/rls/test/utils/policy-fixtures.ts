import { silentLogger, type KyseraLogger } from '@kysera/core'
import { vi } from 'vitest'

/** Policy callbacks receive unknown rows and mutation data. */
export function field(value: unknown, key: string): unknown {
  if (value === null || typeof value !== 'object') return undefined
  return Reflect.get(value, key)
}

export function createLogger() {
  return {
    ...silentLogger,
    info: vi.fn<KyseraLogger['info']>(),
    warn: vi.fn<KyseraLogger['warn']>(),
    error: vi.fn<KyseraLogger['error']>(),
    debug: vi.fn<KyseraLogger['debug']>()
  } satisfies KyseraLogger
}
