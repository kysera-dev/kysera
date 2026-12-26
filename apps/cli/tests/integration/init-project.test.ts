import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it, vi } from 'vitest'
import { initCommand } from '../../src/commands/init/index.js'
import { createCommand } from '../../src/commands/migrate/create.js'
import { clearConfigCache, loadConfig } from '../../src/config/loader.js'
import { findConfigFile } from '../../src/config/resolver.js'

vi.unmock('@xec-sh/kit')

const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc')
const modules = resolve(import.meta.dirname, '../../../../node_modules')

it.each(['sqlite', 'postgres', 'mysql'])('compiles the generated %s starter', async dialect => {
  const cwd = mkdtempSync(join(tmpdir(), 'kysera-init-'))
  try {
    await initCommand().parseAsync([
      'node',
      'kysera',
      cwd,
      '--database',
      dialect,
      '--no-git',
      '--no-install'
    ])
    // Reuse the workspace's locked drivers, types and compiler. No registry or server needed.
    symlinkSync(modules, join(cwd, 'node_modules'), 'junction')
    const build = spawnSync(process.execPath, [tsc, '-p', '.'], { cwd, encoding: 'utf8' })
    expect(build.status, build.stdout + build.stderr).toBe(0)
    if (dialect !== 'sqlite') return

    const options = { cwd, env: { ...process.env, DB_FILE: ':memory:' }, encoding: 'utf8' as const }
    expect(execFileSync(process.execPath, ['dist/index.js'], options)).toContain(
      'Database connected successfully'
    )

    await verifySeedRollback(cwd, 'ts')

    // Reuse the same module instance so the starter sees a genuinely closed connection.
    const afterShutdown = `
      const { db, checkConnection } = await import('./dist/database.js')
      await checkConnection()
      await db.destroy()
      await import('./dist/index.js')
    `
    const closed = spawnSync(
      process.execPath,
      ['--input-type=module', '-e', afterShutdown],
      options
    )
    expect(closed.status).toBe(1)
    expect(closed.stdout).not.toContain('Database connected successfully')
    expect(closed.stderr).toContain('Application error:')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

it.each([
  ['basic', 'sqlite'],
  ['api', 'postgres'],
  ['graphql', 'mysql'],
  ['monorepo', 'sqlite']
])('generates runnable JavaScript for %s with %s', async (template, dialect) => {
  const cwd = mkdtempSync(join(tmpdir(), 'kysera-init-js-'))
  try {
    await initCommand().parseAsync([
      'node',
      'kysera',
      cwd,
      '--no-typescript',
      '--template',
      template,
      '--database',
      dialect,
      '--no-git',
      '--no-install'
    ])
    expect(existsSync(join(cwd, 'tsconfig.json'))).toBe(false)
    const configPath = join(cwd, 'kysera.config.js')
    expect(findConfigFile(cwd)).toBe(configPath)
    const config = await loadConfig(configPath)
    expect(config.database?.dialect).toBe(dialect)
    expect(config.plugins?.softDelete?.enabled).toBe(true)
    expect(config.migrations?.pattern).toBe('{timestamp}_{name}.js')

    for (const file of ['kysera.config.js', 'eslint.config.js', 'src/index.js', 'src/database.js']) {
      execFileSync(process.execPath, ['--check', file], { cwd })
    }
    if (dialect !== 'sqlite') return

    symlinkSync(modules, join(cwd, 'node_modules'), 'junction')
    const options = { cwd, env: { ...process.env, DB_FILE: ':memory:' }, encoding: 'utf8' as const }
    expect(execFileSync(process.execPath, ['src/index.js'], options)).toContain(
      'Database connected successfully'
    )

    const migrations = join(cwd, 'migrations')
    await createCommand().parseAsync([
      'node',
      'kysera',
      '--no-ts',
      'create_posts',
      '--template',
      'create-table',
      '--dir',
      migrations
    ])
    const files = readdirSync(migrations)
    expect(files).toHaveLength(1)
    expect(files[0]).toMatch(/_create_posts\.js$/)
    const apply = `
      import assert from 'node:assert/strict'
      import { db } from './src/database.js'
      import { up, down } from './migrations/${files[0]}'
      try {
        await up(db)
        assert.equal((await db.introspection.getTables())[0].name, 'posts')
        await down(db)
        assert.deepEqual(await db.introspection.getTables(), [])
      } finally {
        await db.destroy()
      }
    `
    execFileSync(process.execPath, ['--input-type=module', '-e', apply], options)
    if (template === 'basic') await verifySeedRollback(cwd, 'js')
  } finally {
    clearConfigCache()
    rmSync(cwd, { recursive: true, force: true })
  }
})

/** An unfinished rollback must not remove rows that predate this seed. */
async function verifySeedRollback(cwd: string, language: 'ts' | 'js') {
  const directory = join(cwd, 'migrations')
  await createCommand().parseAsync([
    'node',
    'kysera',
    'seed_users',
    '--template',
    'seed-data',
    '--table',
    'users',
    '--dir',
    directory,
    ...(language === 'js' ? ['--no-ts'] : [])
  ])
  const file = readdirSync(directory).find(name => name.endsWith(`_seed_users.${language}`))
  expect(file).toBeDefined()
  const verify = `
    import assert from 'node:assert/strict'
    import { db } from './${language === 'ts' ? 'dist' : 'src'}/database.js'
    import { down } from './migrations/${file}'
    try {
      await db.schema.createTable('users').addColumn('id', 'integer').execute()
      await db.insertInto('users').values([{ id: 1 }, { id: 2 }]).execute()
      await assert.rejects(down(db), /seed rollback/i)
      const rows = await db.selectFrom('users').selectAll().orderBy('id').execute()
      assert.deepEqual(rows, [{ id: 1 }, { id: 2 }])
    } finally {
      await db.destroy()
    }
  `
  execFileSync(process.execPath, ['--input-type=module', '-e', verify], {
    cwd,
    env: { ...process.env, DB_FILE: ':memory:' }
  })
}
