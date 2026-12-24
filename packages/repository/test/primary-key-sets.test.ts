import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Kysely, SqliteDialect } from 'kysely'
import Database from 'better-sqlite3'
import {
  createORM,
  createSimpleRepository,
  createTableOperations,
  type CompositeKeyValue
} from '../src/index.js'

interface DB {
  items: { id: number }
  memberships: { tenant: string; member: number }
}

describe('primary key sets on a real SQLite transaction', () => {
  let db: Kysely<DB>
  let statements: { sql: string; parameters: readonly unknown[] }[]

  beforeEach(() => {
    const connection = new Database(':memory:')
    connection.exec(`
      create table items (id integer primary key);
      insert into items values (0), (1), (2);
      create table memberships (tenant text, member integer, primary key(tenant, member));
      insert into memberships values ('one', 1), ('one', 2), ('two', 1);
    `)
    statements = []
    db = new Kysely<DB>({
      dialect: new SqliteDialect({ database: connection }),
      log(event) {
        if (event.level === 'query') statements.push(event.query)
      }
    })
  })

  afterEach(async () => {
    await db.destroy()
  })

  function memberships() {
    return createSimpleRepository<DB, 'memberships', DB['memberships'], CompositeKeyValue>(
      db,
      'memberships',
      row => row,
      { primaryKey: ['tenant', 'member'] }
    )
  }

  it('binds a scalar once across many repeats and equivalent object keys', async () => {
    const items = createSimpleRepository<DB, 'items', DB['items'], number | { id: number }>(
      db,
      'items',
      row => row
    )
    const ids = [...Array<number>(35000).fill(1), { id: 1 }, 0, { id: 0 }]
    expect(await items.findByIds(ids)).toHaveLength(2)
    expect(await items.bulkDelete(ids)).toBe(2)
    expect(statements.map(s => s.parameters)).toEqual([
      [1, 0],
      [1, 0]
    ])
    expect(await items.findAll()).toEqual([{ id: 2 }])
  })

  it('binds each complete tuple once regardless of property order without crossing pairs', async () => {
    const repo = memberships()
    const keys = [
      { tenant: 'two', member: 1 },
      { member: 1, tenant: 'two' },
      { tenant: 'one', member: 2 }
    ] as const
    expect(await repo.findByIds(keys)).toHaveLength(2)
    expect(await repo.bulkDelete(keys)).toBe(2)
    expect(statements.map(s => s.parameters.length)).toEqual([4, 4])
    expect(await repo.findAll()).toEqual([{ tenant: 'one', member: 1 }])
  })

  it('reads and deletes 1010 distinct tuples with one statement each and honours rollback', async () => {
    const keys = Array.from({ length: 1010 }, (_, member) => ({ tenant: 'one', member }))
    await expect(
      db.transaction().execute(async trx => {
        const repo = memberships().withTransaction(trx)
        await trx.insertInto('memberships').values({ tenant: 'one', member: 1009 }).execute()
        expect(await repo.findByIds(keys)).toHaveLength(3)
        expect(await repo.bulkDelete(keys)).toBe(3)
        expect(
          statements.filter(s => /^(select|delete)/i.test(s.sql)).map(s => s.parameters.length)
        ).toEqual([2020, 2020])
        throw new Error('undo changes')
      })
    ).rejects.toThrow('undo changes')
    expect(await memberships().findAll()).toHaveLength(3)
  })

  it('keeps different scalar types and rejects invalid keys before binding', async () => {
    const items = createSimpleRepository<
      DB,
      'items',
      DB['items'],
      number | string | { item: number }
    >(db, 'items', row => row)
    await expect(items.findByIds([1, { item: 2 }])).rejects.toThrow(/primary key/i)
    await expect(items.bulkDelete([1, Number.NaN])).rejects.toThrow(/primary key/i)
    expect(statements).toEqual([])
    await items.findByIds([1, '1', 1, '1'] as const)
    expect(statements.map(s => s.parameters)).toEqual([[1, '1']])
  })

  it('preserves configured keys across mutation and transaction rebinding', async () => {
    const columns = ['tenant', 'member']
    const repo = createSimpleRepository<DB, 'memberships', DB['memberships'], CompositeKeyValue>(
      db,
      'memberships',
      row => row,
      { primaryKey: columns }
    )
    const ops = createTableOperations(db, 'memberships', { columns, type: 'string' })
    columns.pop()
    const partial = { tenant: 'one' }
    await expect(repo.findById(partial)).rejects.toThrow(/primary key/i)
    await expect(ops.deleteByIds([partial])).rejects.toThrow(/primary key/i)
    await db.transaction().execute(async trx => {
      const bound = repo.withTransaction(trx)
      await expect(bound.bulkDelete([partial])).rejects.toThrow(/primary key/i)
      expect(await bound.bulkDelete([{ tenant: 'one', member: 1 }])).toBe(1)
    })
    expect(await repo.findAll()).toEqual(
      expect.arrayContaining([
        { tenant: 'one', member: 2 },
        { tenant: 'two', member: 1 }
      ])
    )
  })

  it('keeps the original shape and extensions when rebinding through the ORM', async () => {
    const columns = ['tenant', 'member']
    const orm = await createORM(db, [
      { name: 'extension', version: '1', extendRepository: repo => ({ ...repo, extended: true }) }
    ])
    const repo = orm.createRepository(executor =>
      createSimpleRepository<DB, 'memberships', DB['memberships'], CompositeKeyValue>(
        executor,
        'memberships',
        row => row,
        { primaryKey: columns }
      )
    )
    columns.pop()
    await db.transaction().execute(async trx => {
      const bound = repo.withTransaction(trx)
      expect(bound).toHaveProperty('extended', true)
      await expect(bound.bulkDelete([{ tenant: 'one' }])).rejects.toThrow(/primary key/i)
      expect(await bound.findByIds([{ tenant: 'one', member: 2 }])).toEqual([
        { tenant: 'one', member: 2 }
      ])
    })
    expect(await repo.findAll()).toHaveLength(3)
  })

  it('uses the same scalar shape for a single-column array on all operations', async () => {
    const items = createSimpleRepository(db, 'items', row => row, { primaryKey: ['id'] })
    expect(await items.findById(0)).toEqual({ id: 0 })
    expect(await items.findByIds([0])).toEqual([{ id: 0 }])
    expect(await items.delete(0)).toBe(true)
    expect(await items.bulkDelete([0])).toBe(0)
  })

  it('rejects missing and extraneous parts before running any query', async () => {
    const repo = memberships()
    const complete = { tenant: 'one', member: 1 }
    for (const bad of [{}, { tenant: 'one' }, { ...complete, other: 1 }]) {
      await expect(repo.findById(bad)).rejects.toThrow(/primary key/i)
      await expect(repo.delete(bad)).rejects.toThrow(/primary key/i)
      await expect(repo.findByIds([complete, bad])).rejects.toThrow(/primary key/i)
      await expect(repo.bulkDelete([complete, bad])).rejects.toThrow(/primary key/i)
    }
    expect(await repo.findByIds([])).toEqual([])
    expect(await repo.bulkDelete([])).toBe(0)
    expect(statements).toEqual([])
  })
})
