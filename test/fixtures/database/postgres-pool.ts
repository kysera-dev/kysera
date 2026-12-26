import { randomUUID } from 'node:crypto'
import { Pool, type PoolConfig } from 'pg'
import type { PostgresPool } from 'kysely'

/**
 * A lock serializes suites but does not remove constraints left by a previous run.
 * Give every connection in this Kysely pool the same private search path, with
 * no fallback to public. Only clean up a schema we successfully created.
 */
export function postgresFixturePool(config: PoolConfig): () => Promise<PostgresPool> {
  return async () => {
    const schema = 'kysera_test_' + randomUUID().replaceAll('-', '')
    const pool = new Pool({ ...config, options: `-c search_path=${schema}` })
    let created = false
    const end = async (): Promise<void> => {
      try {
        if (created) await pool.query(`DROP SCHEMA "${schema}" CASCADE`)
      } finally {
        await pool.end()
      }
    }

    try {
      await pool.query(`CREATE SCHEMA "${schema}"`)
      created = true
      const { rows } = await pool.query<{ path: string[] }>(
        'SELECT current_schemas(false)::text[] AS path'
      )
      const path = rows[0]?.path
      if (path?.length !== 1 || path[0] !== schema) {
        throw new Error('The test pool did not select its isolated PostgreSQL schema')
      }
      return { options: pool.options, connect: () => pool.connect(), end }
    } catch (error) {
      await end()
      throw error
    }
  }
}
