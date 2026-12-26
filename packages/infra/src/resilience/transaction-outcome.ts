// Kysely's isCommittedTransactionError checks for this cross-package marker.
// Referencing its symbol keeps the resilience entry point usable with older
// 0.29 peers that do not export the helper and avoids loading a SQL dialect.
const committed = Symbol.for('kysely.CommittedTransactionError')

// Bound both depth and fan-out, even for getters that synthesize new errors.
const maxErrors = 32

/** A committed driver outcome takes precedence over every retryable wrapper. */
export function retryBlocked(error: unknown): boolean {
  const pending = [error]
  try {
    for (const current of pending) {
      if (current === null || typeof current !== 'object') continue
      if (committed in current) return true
      if ('cause' in current) pending.push(current.cause)
      if (pending.length > maxErrors) return true
      if ('errors' in current) {
        const errors = current.errors
        if (!Array.isArray(errors)) continue
        const count = errors.length
        if (count > maxErrors - pending.length) return true
        for (let j = 0; j < count; j++) pending.push(errors[j])
      }
    }
    return false
  } catch {
    // An unreadable outcome is unsafe to replay.
    return true
  }
}
