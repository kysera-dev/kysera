import assert from 'node:assert/strict'
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  symlink,
  writeFile
} from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { verifyReleaseArtifact, type PrepareReleaseOptions } from '@xec-sh/ops/release'

const checkImport = `
  import assert from 'node:assert/strict'
  const events = ['uncaughtException', 'unhandledRejection']
  const listeners = events.map(event => process.listenerCount(event))
  const { defineConfig } = await import('@kysera/cli')
  const config = { database: { dialect: 'sqlite', database: ':memory:' } }
  assert.equal(defineConfig(config), config)
  assert.deepEqual(events.map(event => process.listenerCount(event)), listeners)
  console.log('public API verified')
`

const consumerTypes = `
  import { defineConfig, type KyseraConfigInput, type SeedContext } from '@kysera/cli'
  export const config = defineConfig({ database: { dialect: 'sqlite', database: ':memory:' } } satisfies KyseraConfigInput)
  export const isDryRun = (seed: SeedContext) => seed.dryRun
  // @ts-expect-error Invalid dialects must fail at the consuming project's boundary.
  defineConfig({ database: { dialect: 'invalid-dialect' } })
`

/** Exercise the public entry points of the actual candidate, never a workspace build in their place. */
export const verifyCliArchive: NonNullable<PrepareReleaseOptions['verifyArtifact']> = async ({
  workspace,
  artifact,
  run,
  signal
}) => {
  signal?.throwIfAborted()
  if (artifact.name !== '@kysera/cli') return
  const consumer = await mkdtemp(join(tmpdir(), 'kysera-packed-cli-'))
  const invoke = async (exe: string, args: string[]): Promise<string> => {
    signal?.throwIfAborted()
    return await run(consumer, exe, args, {
      ...(signal && { signal }),
      timeoutMs: 120_000,
      envMode: 'replace',
      env: {
        HOME: consumer,
        TMPDIR: consumer,
        PATH: process.env['PATH'] ?? '',
        NO_UPDATE_NOTIFIER: '1'
      }
    })
  }
  try {
    const file = join(consumer, 'candidate.tgz')
    await copyFile(artifact.file, file)
    await verifyReleaseArtifact({ ...artifact, file })
    const entries = (await invoke('tar', ['-tzf', './candidate.tgz'])).split(/\r?\n/)
    assert.ok(
      entries.every(
        name =>
          name.startsWith('package/') &&
          !name.includes('\\') &&
          !name.split('/').includes('..') &&
          !name.startsWith('package/node_modules/')
      ),
      'Invalid package path'
    )
    const listing = (await invoke('tar', ['-tvzf', './candidate.tgz'])).split(/\r?\n/)
    assert.ok(
      listing.length === entries.length && listing.every(line => /^[-d]/.test(line)),
      'Invalid archive entry type'
    )
    const completions = entries
      .filter(path => path.startsWith('package/scripts/') && !path.endsWith('/'))
      .sort()
    assert.deepEqual(
      completions,
      ['README.md', 'kysera.bash', 'kysera.fish', 'kysera.zsh'].map(
        file => 'package/scripts/completions/' + file
      ),
      'Unexpected CLI completion files'
    )
    await invoke('tar', ['-xzf', './candidate.tgz'])
    const scope = join(consumer, 'node_modules', '@kysera')
    const cli = join(scope, 'cli')
    await mkdir(scope, { recursive: true })
    await rename(join(consumer, 'package'), cli)
    const manifest = JSON.parse(await readFile(join(cli, 'package.json'), 'utf8')) as {
      name: string
      version: string
      bin: { kysera: string }
    }
    assert.equal(manifest.name, artifact.name)
    assert.equal(manifest.version, artifact.version)
    const bin = resolve(cli, manifest.bin.kysera)
    assert.ok(
      bin.startsWith(cli + sep) &&
        entries.includes(
          'package/' +
            bin
              .slice(cli.length + 1)
              .split(sep)
              .join('/')
        ),
      'Invalid CLI executable'
    )
    // Sibling packages are not yet published. Resolve only the candidate's frozen dependencies.
    await symlink(join(workspace, 'apps/cli/node_modules'), join(cli, 'node_modules'), 'junction')
    assert.equal(await invoke(process.execPath, [bin, '--version']), artifact.version)
    assert.equal(
      await invoke(process.execPath, ['--input-type=module', '--eval', checkImport]),
      'public API verified'
    )
    await writeFile(join(consumer, 'consumer.mts'), consumerTypes)
    await writeFile(
      join(consumer, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          module: 'NodeNext',
          target: 'ES2022',
          strict: true,
          noEmit: true,
          types: []
        },
        files: ['consumer.mts']
      })
    )
    const require = createRequire(join(workspace, 'package.json'))
    await invoke(process.execPath, [
      require.resolve('typescript/bin/tsc'),
      '-p',
      join(consumer, 'tsconfig.json')
    ])
    process.stdout.write(
      `Verified packed @kysera/cli@${artifact.version}: executable, public import and declarations\n`
    )
  } finally {
    await rm(consumer, { recursive: true, force: true })
  }
}
