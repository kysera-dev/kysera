/**
 * Run from a consumer with @kysera/debug, @kysera/infra, Kysely and pg installed.
 * Set DATABASE_URL to the PostgreSQL database to check. No application tables
 * or writes are required.
 */
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { withDebug } from '@kysera/debug'
import { createMetricsPool, getMetrics } from '@kysera/infra'

async function main(): Promise<void> {
  const connectionString = process.env['DATABASE_URL']
  if (!connectionString) throw new Error('Set DATABASE_URL to a PostgreSQL database')

  const pool = new Pool({ connectionString, max: 4 })
  const db = new Kysely<Record<string, never>>({ dialect: new PostgresDialect({ pool }) })
  try {
    const slowQueryThreshold = 100
    const monitored = withDebug(db, {
      logQuery: false,
      logParams: false,
      slowQueryThreshold,
      maxMetrics: 100
    })
    const metricsPool = createMetricsPool(pool)

    await monitored.selectNoFrom(eb => eb.val(1).as('ping')).executeTakeFirstOrThrow()

    // Read the retained sample synchronously. No additional SQL is issued.
    const snapshot = getMetrics(monitored, { pool: metricsPool, slowQueryThreshold })
    if (!snapshot.queries) throw new Error('The health query was not recorded')
    console.log({
      observedAt: snapshot.timestamp,
      samples: snapshot.queries.total,
      averageMs: snapshot.queries.avgDuration,
      slowQueries: snapshot.queries.slowCount,
      activeConnections: snapshot.connections?.active,
      idleConnections: snapshot.connections?.idle
    })
    monitored.clearMetrics()
  } finally {
    await db.destroy()
  }
}

main().catch(() => {
  console.error('Could not collect metrics. Check DATABASE_URL and database availability.')
  process.exitCode = 1
})
