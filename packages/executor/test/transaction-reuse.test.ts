import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Kysely, SqliteDialect, type SelectQueryBuilder } from 'kysely'
import Database from 'better-sqlite3'
import {
  createExecutorSync,
  getPlugins,
  withPluginMetadata,
  wrapTransaction,
  type Plugin
} from '../src/index.js'

interface DB {
  items: { id: number }
}

describe('transaction reuse across DAL and repository bindings', () => {
  let db: Kysely<DB>

  beforeEach(() => {
    const connection = new Database(':memory:')
    connection.exec('create table items (id integer primary key)')
    db = new Kysely<DB>({ dialect: new SqliteDialect({ database: connection }) })
  })

  afterEach(async () => {
    await db.destroy()
  })

  it('retains the transaction and its metadata through repeated binding, including rollback', async () => {
    const calls: string[] = []
    const observer: Plugin = {
      name: 'observer',
      version: '1',
      interceptQuery(query, context) {
        calls.push(context.operation + '-' + String(context.metadata['request']))
        return query
      }
    }
    const executor = createExecutorSync(db, [observer])
    const scoped = withPluginMetadata(executor, { request: 7 })
    const operation = scoped.transaction().execute(async trx => {
      const first = wrapTransaction(trx, getPlugins(executor))
      const second = wrapTransaction(first, [...getPlugins(executor)])
      await second.insertInto('items').values({ id: 1 }).execute()
      const rows = await second.selectFrom('items').selectAll().where('id', 'in', [1, 2]).execute()
      expect(rows).toEqual([{ id: 1 }])
      expect(calls).toEqual(['insert-7', 'select-7'])
      expect(second).toBe(trx)
      throw new Error('cancel insert')
    })

    await expect(operation).rejects.toThrow('cancel insert')
    expect(await db.selectFrom('items').selectAll().execute()).toEqual([])
  })

  it('installs an explicitly requested chain on a marker-only transaction', async () => {
    const calls: string[] = []
    const observer: Plugin = {
      name: 'observer',
      version: '1',
      interceptQuery(query, context) {
        calls.push(context.operation)
        return query
      }
    }
    const executor = createExecutorSync(db, [observer], { enabled: false })
    await executor.transaction().execute(async trx => {
      await trx.selectFrom('items').selectAll().execute()
      expect(calls).toEqual([])
      const bound = wrapTransaction(trx, [observer])
      await bound.selectFrom('items').selectAll().execute()
      expect(calls).toEqual(['select'])
    })
  })

  it('snapshots the active chain when the caller later adds a filter', async () => {
    await db
      .insertInto('items')
      .values([{ id: 1 }, { id: 2 }])
      .execute()
    const plugins: Plugin[] = [{ name: 'initial', version: '1' }]
    await db.transaction().execute(async trx => {
      const initial = wrapTransaction(trx, plugins)
      plugins.push({
        name: 'first-item',
        version: '1',
        interceptQuery<QB>(query: QB, context: { operation: string }): QB {
          if (context.operation !== 'select') return query
          const select = query as unknown as SelectQueryBuilder<DB, 'items', DB['items']>
          return select.where('id', '=', 1) as QB
        }
      })
      for (const chain of [plugins, [...plugins]]) {
        const bound = wrapTransaction(initial, chain)
        expect(await bound.selectFrom('items').selectAll().execute()).toEqual([{ id: 1 }])
      }
      expect(getPlugins(initial)).toHaveLength(1)
      expect(Object.isFrozen(getPlugins(initial))).toBe(true)
    })
  })

  it('keeps distinct plugin instances with the same name active', async () => {
    const calls: string[] = []
    const observer = (label: string): Plugin => ({
      name: 'observer',
      version: '1',
      interceptQuery(query) {
        calls.push(label)
        return query
      }
    })
    const executor = createExecutorSync(db, [observer('source')])
    await executor.transaction().execute(async trx => {
      const bound = wrapTransaction(trx, [observer('repository')])
      await bound.selectFrom('items').selectAll().execute()
    })

    expect(calls).toEqual(['source', 'repository'])
  })
})
