import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import {
  artifactIntegrity,
  inspectPackedPackage,
  releaseCommand,
  type ReleaseCommand
} from '@xec-sh/ops/release'
import { verifyPackageArchive } from '../lib/cli-archive.ts'

const workspace = resolve(import.meta.dirname, '../..')
const identity = { name: '@kysera/cli', version: '1.2.3' }

test('CLI acceptance ignores other packages and rejects cancellation before invoking a command', async () => {
  const artifact = { ...identity, file: 'absent', integrity: '' }
  const run: ReleaseCommand = () => {
    throw new Error('Unexpected command')
  }
  const context = { workspace, artifact, manifest: identity, files: new Set<string>(), run }
  await verifyPackageArchive({ ...context, artifact: { ...artifact, name: '@kysera/core' } })
  await assert.rejects(verifyPackageArchive({ ...context, signal: AbortSignal.abort() }), /abort/i)
})

test('package acceptance rejects incremental build state in every archive before CLI checks', async () => {
  const run: ReleaseCommand = () => {
    throw new Error('Unexpected command')
  }
  for (const [name, path] of [
    ['@kysera/core', 'dist/packages/core/tsconfig.tsbuildinfo'],
    ['@kysera/cli', 'dist/tsconfig.tsbuildinfo']
  ] as const) {
    const manifest = { ...identity, name }
    const artifact = { ...manifest, file: 'absent', integrity: '' }
    const files = new Set(['dist/index.d.ts', path])
    await assert.rejects(verifyPackageArchive({ workspace, artifact, manifest, files, run }), {
      message: `${name}: unexpected build metadata ${path}`
    })
  }
})

test('Xec checks the packed executable, import listeners and declarations in an isolated consumer', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cli-acceptance-test-'))
  const pkg = join(root, 'package')
  const file = join(root, 'pkg.tgz')
  let consumer = ''
  const run: ReleaseCommand = async (cwd, command, args, options) => {
    consumer = cwd
    assert.notEqual(cwd, workspace)
    if (command === 'tar')
      assert.ok(
        args[0] === '-tvzf' || args[0] === '-xzf',
        'Do not repeat the Xec archive inspection'
      )
    assert.equal(options?.envMode, 'replace')
    assert.equal(options?.env?.['HOME'], cwd)
    assert.equal(options?.env?.['NPM_TOKEN'], undefined)
    return await releaseCommand(cwd, command, args, options)
  }
  async function verify(bin = './cli.js', command = 'kysera'): Promise<void> {
    await writeFile(
      join(pkg, 'package.json'),
      JSON.stringify({
        ...identity,
        type: 'module',
        bin: { [command]: bin },
        exports: { '.': { types: './api.d.ts', import: './api.js' } }
      })
    )
    await releaseCommand(root, 'tar', ['-czf', 'pkg.tgz', 'package'])
    const artifact = { ...identity, file, integrity: artifactIntegrity(await readFile(file)) }
    const inspected = await inspectPackedPackage(workspace, file, artifact)
    await verifyPackageArchive({ workspace, artifact, run, ...inspected })
  }
  try {
    const completions = join(pkg, 'scripts/completions')
    await mkdir(completions, { recursive: true })
    for (const name of ['README.md', 'kysera.bash', 'kysera.fish', 'kysera.zsh']) {
      await writeFile(join(completions, name), '# Kysera CLI completions')
    }
    await writeFile(join(pkg, 'cli.js'), "console.log('1.2.3')")
    await writeFile(join(pkg, 'api.js'), 'export const defineConfig = input => input')
    await writeFile(
      join(pkg, 'api.d.ts'),
      `
      export type KyseraConfigInput = { database: { dialect: 'sqlite', database: string } }
      export type SeedContext = { dryRun: boolean }
      export declare function defineConfig(input: KyseraConfigInput): KyseraConfigInput
    `
    )
    await verify()
    await assert.rejects(stat(consumer), { code: 'ENOENT' })
    const generator = join(completions, 'generate.mjs')
    await writeFile(generator, '// Source-only generator')
    await assert.rejects(verify(), /Unexpected CLI completion files/)
    await rm(generator)
    const fish = join(completions, 'kysera.fish')
    await rm(fish)
    await assert.rejects(verify(), /Unexpected CLI completion files/)
    await writeFile(fish, '# Kysera CLI completions')
    await assert.rejects(verify('../other.js'), /no exported entry/)
    await assert.rejects(verify('./cli.js', 'other'), /Invalid CLI executable/)
    const link = join(pkg, 'alias')
    await symlink('cli.js', link)
    await assert.rejects(verify(), /Invalid archive entry type/)
    await rm(link)
    const injected = join(pkg, 'node_modules')
    await mkdir(injected)
    await writeFile(join(injected, 'unreviewed.js'), 'export {}')
    await assert.rejects(verify(), /Invalid package path/)
    await rm(injected, { recursive: true })
    await assert.rejects(
      verifyPackageArchive({
        workspace,
        run,
        ...(await inspectPackedPackage(workspace, file, identity)),
        artifact: { ...identity, file, integrity: 'bad-digest' }
      }),
      /archive changed/
    )
    await writeFile(join(pkg, 'cli.js'), "console.log('0.0.0')")
    await assert.rejects(verify(), /0\.0\.0/)
    await assert.rejects(stat(consumer), { code: 'ENOENT' })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
