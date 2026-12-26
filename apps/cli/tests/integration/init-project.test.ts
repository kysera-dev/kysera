import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it, vi } from 'vitest'
import { initCommand } from '../../src/commands/init/index.js'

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
