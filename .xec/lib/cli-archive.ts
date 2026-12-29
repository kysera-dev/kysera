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
export const verifyPackageArchive: NonNullable<PrepareReleaseOptions['verifyArtifact']> = async ({
  workspace,
  artifact,
  manifest,
  files,
  run,
  signal
}) => {
  signal?.throwIfAborted()
  // Composite typechecks can write incremental state inside an otherwise valid dist tree.
  for (const path of files) {
    assert.ok(!path.endsWith('.tsbuildinfo'), `${artifact.name}: unexpected build metadata ${path}`)
  }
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
    // Xec has validated the manifest and package-relative paths. Only the
    // verbose listing supplies member types. Refuse links before extraction.
    assert.ok(
      [...files].every(
        name => !name.split('/').some(part => !part || part === '.' || part === 'node_modules')
      ),
      'Invalid package path'
    )
    const listing = (await invoke('tar', ['-tvzf', './candidate.tgz'])).split(/\r?\n/)
    assert.ok(
      listing.filter(line => line.startsWith('-')).length === files.size &&
        listing.every(line => /^[-d]/.test(line) && !line.includes(' package/node_modules/')),
      'Invalid archive entry type'
    )
    const completions = [...files].filter(path => path.startsWith('scripts/')).sort()
    assert.deepEqual(
      completions,
      ['README.md', 'kysera.bash', 'kysera.fish', 'kysera.zsh'].map(
        file => 'scripts/completions/' + file
      ),
      'Unexpected CLI completion files'
    )
    await invoke('tar', ['-xzf', './candidate.tgz'])
    const scope = join(consumer, 'node_modules', '@kysera')
    const cli = join(scope, 'cli')
    await mkdir(scope, { recursive: true })
    await rename(join(consumer, 'package'), cli)
    assert.deepEqual(JSON.parse(await readFile(join(cli, 'package.json'), 'utf8')), manifest)
    assert.equal(manifest['name'], artifact.name)
    assert.equal(manifest['version'], artifact.version)
    const commands = manifest['bin']
    assert.ok(
      commands &&
        typeof commands === 'object' &&
        'kysera' in commands &&
        typeof commands.kysera === 'string',
      'Invalid CLI executable'
    )
    const bin = resolve(cli, commands.kysera)
    assert.ok(
      bin.startsWith(cli + sep) &&
        files.has(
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
    await invoke(process.execPath, [
      join(workspace, 'node_modules/@typescript/native/bin/tsc'),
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
