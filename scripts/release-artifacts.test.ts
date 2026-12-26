import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, chmod, rm, cp, realpath } from 'node:fs/promises'
import { writeFileSync, readFileSync, statSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { command } from './release-safety.js'
import { createManagedRegistry } from './release-managed.js'
import { type ReleaseArtifact, npmRegistry, stageReleaseArtifact, registryArtifactMatches, verifyArtifact, archiveIntegrity, publishReleaseArtifact, acquireReleaseLock } from './release-artifacts.js'

test('stages exact publishable archives, reuses them on resume and rejects later modification', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kysera-artifacts-'))
  try {
    command(root, 'git', ['init'])
    command(root, 'git', ['-c', 'user.name=Release test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-m', 'fixture'])
    const pkg = { name: '@kysera/fixture', path: join(root, 'source') }
    const packed = join(pkg.path, 'package')
    await mkdir(join(packed, 'dist'), { recursive: true })
    await writeFile(join(packed, 'package.json'), JSON.stringify({ name: pkg.name, version: '1.0.0', main: './dist/index.js', dependencies: { '@kysera/core': '1.0.0' } }))
    await writeFile(join(packed, 'dist/index.js'), 'export const version = 1')
    let packs = 0
    const run: typeof command = (cwd, bin, args) => {
      if (bin !== 'pnpm') return command(cwd, bin, args)
      packs++
      assert.ok(args.includes('--config.ignore-scripts=true'))
      return command(pkg.path, 'tar', ['-czf', join(args.at(-1)!, 'fixture.tgz'), 'package'])
    }
    const first = await stageReleaseArtifact(root, pkg, '1.0.0', run)
    assert.equal(first.integrity, archiveIntegrity(await readFile(first.file)))
    await writeFile(join(packed, 'dist/index.js'), 'different build bytes')
    assert.deepEqual(await stageReleaseArtifact(root, pkg, '1.0.0', run), first)
    assert.equal(packs, 1)
    // A restored CI cache must retain the original archive without retaining its old checkout path.
    const restoredRoot = join(root, 'restored-checkout')
    await cp(join(root, '.release-artifacts'), join(restoredRoot, '.release-artifacts'), { recursive: true })
    const restoredRun: typeof command = (cwd, bin, args) => {
      if (bin === 'git' && args[0] === 'rev-parse') return first.commit
      if (bin === 'pnpm') throw new Error('A restored archive must not be repacked')
      return run(cwd, bin, args)
    }
    const restored = await stageReleaseArtifact(restoredRoot, pkg, '1.0.0', restoredRun)
    assert.notEqual(restored.file, first.file)
    assert.equal(restored.integrity, first.integrity)
    assert.deepEqual(await readFile(restored.file), await readFile(first.file))
    assert.equal(registryArtifactMatches(root, first, () => JSON.stringify({ name: first.name, version: '1.0.0', dist: { integrity: first.integrity } })), true)
    assert.throws(() => registryArtifactMatches(root, first, () => JSON.stringify({ name: first.name, version: '1.0.0', dist: { integrity: archiveIntegrity(Buffer.from('different package')) } })), /differs/)
    const missing = () => { throw Object.assign(new Error('not found'), { stdout: JSON.stringify({ error: { code: 'E404' } }) }) }
    assert.equal(registryArtifactMatches(root, first, missing), false)
    const unindexed = () => { throw Object.assign(new Error('not indexed'), { stdout: '{"error":{"code":"ETARGET"}}' }) }
    assert.throws(() => registryArtifactMatches(root, first, unindexed), /Cannot verify/)
    await assert.rejects(stageReleaseArtifact(root, pkg, '1.1.0', run, true), /Missing sealed release record/)
    assert.equal(packs, 1)
    const unavailable = () => { throw new Error('network unavailable') }
    assert.throws(() => registryArtifactMatches(root, first, unavailable), /Cannot verify/)
    await chmod(first.file, 0o600); await writeFile(first.file, 'modified')
    await assert.rejects(verifyArtifact(first), /modified/)
    await assert.rejects(stageReleaseArtifact(root, pkg, '1.0.0', run), /modified/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('rejects a missing compiled entry and a local dependency before any publication', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kysera-artifact-invalid-'))
  try {
    const pkg = { name: '@kysera/fixture', path: root }
    const run: typeof command = (_cwd, bin, args) => {
      if (bin === 'git') return 'a'.repeat(40)
      if (bin === 'pnpm') { command(root, 'touch', [join(args.at(-1)!, 'fixture.tgz')]); return '' }
      if (args[0] === '-xOf') return JSON.stringify({ name: pkg.name, version: '1.0.0', main: './dist/index.js' })
      return 'package/package.json'
    }
    await assert.rejects(stageReleaseArtifact(root, pkg, '1.0.0', run), /missing exported entry/)
    const local: typeof command = (cwd, bin, args) => args[0] === '-xOf'
      ? JSON.stringify({ name: pkg.name, version: '1.0.0', dependencies: { local: 'workspace:*' } })
      : run(cwd, bin, args)
    await assert.rejects(stageReleaseArtifact(root, pkg, '1.0.0', local), /unpublished local dependencies/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('serializes release writers and leaves dry-run paths outside the lock', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kysera-release-lock-'))
  try {
    const release = await acquireReleaseLock(root)
    await assert.rejects(acquireReleaseLock(root), /Release is locked/)
    await release()
    await (await acquireReleaseLock(root))()
  } finally { await rm(root, { recursive: true, force: true }) }
})

for (const outcome of ['accepted', 'reserved', 'otp']) {
  test(`resumes a ${outcome} upload and verifies the downloadable archive before its channel`, async () => {
    const root = await mkdtemp(join(tmpdir(), 'kysera-publication-'))
    try {
      const bytes = Buffer.from('sealed archive'), file = join(root, 'fixture.tgz')
      await writeFile(file, bytes)
      const artifact = { schema: 1 as const, commit: 'a'.repeat(40), name: '@kysera/fixture', version: '1.0.0', file, integrity: archiveIntegrity(bytes) }
      const observed = { writes: 0, downloads: 0 }
      let metadata = false, tarball = false, indexed = false, channel = '0.9.0'
      let downloadError: string | undefined
      const npmError = (code: string) => Object.assign(new Error(code), { stdout: JSON.stringify({ error: { code } }) })
      const run: typeof command = (_cwd, bin, args, env) => {
        assert.equal(bin, 'npm')
        if (args[0] === 'publish') {
          observed.writes++
          if (outcome === 'otp' && !env?.['npm_config_otp']) throw npmError('EOTP')
          if (outcome === 'otp') assert.ok(!args.includes(env?.['npm_config_otp'] ?? ''))
          if (outcome === 'reserved') throw npmError('E409')
          return ''
        }
        if (args.includes('dist-tags')) return JSON.stringify({ latest: channel })
        if (args[0] === 'pack') {
          if (downloadError) throw npmError(downloadError)
          if (!indexed) throw npmError('ETARGET')
          if (!tarball) throw npmError('E404')
          const directory = args[args.indexOf('--pack-destination') + 1]!
          assert.equal(args[args.indexOf('--cache') + 1], join(directory, 'cache'))
          observed.downloads++
          writeFileSync(join(directory, 'fixture.tgz'), bytes)
          return JSON.stringify([{ filename: 'fixture.tgz' }])
        }
        if (!metadata) throw npmError('E404')
        return JSON.stringify({ name: artifact.name, version: artifact.version, dist: { integrity: artifact.integrity } })
      }
      const options = { run, confirmationTimeoutMs: 0, otp: async () => '123456' }
      await assert.rejects(publishReleaseArtifact(root, artifact, options), /version metadata/)
      const attempts = observed.writes
      assert.equal(attempts, outcome === 'otp' ? 2 : 1)
      await assert.rejects(publishReleaseArtifact(root, artifact, options), /version metadata/)
      metadata = true
      await assert.rejects(publishReleaseArtifact(root, artifact, options), /npm version index/)
      assert.equal(observed.writes, attempts)
      downloadError = 'E403'
      await assert.rejects(publishReleaseArtifact(root, artifact, options), /E403/)
      downloadError = undefined
      indexed = true
      await assert.rejects(publishReleaseArtifact(root, artifact, options), /downloadable tarball/)
      tarball = true
      await assert.rejects(publishReleaseArtifact(root, artifact, options), /latest channel/)
      channel = '1.0.1'
      await publishReleaseArtifact(root, artifact, options)
      assert.equal(observed.writes, attempts)
      assert.equal(observed.downloads, 2)
    } finally { await rm(root, { recursive: true, force: true }) }
  })
}

async function managedFixture() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'kysera-managed-test-')))
  const version = '0.10.4'
  const commit = 'a'.repeat(40)
  const directory = join(root, '.release-artifacts', version, commit)
  const source = join(root, 'package')
  await mkdir(directory, { recursive: true })
  await mkdir(source)
  async function pack(base: string, override: Record<string, unknown> = {}): Promise<ReleaseArtifact> {
    const name = '@kysera/' + base
    const file = join(directory, base + '.tgz')
    const manifest = { name, version, publishConfig: { access: 'restricted', registry: npmRegistry }, ...override }
    await writeFile(join(source, 'package.json'), JSON.stringify(manifest))
    command(root, '/usr/bin/tar', ['-czf', file, 'package/package.json'])
    return { schema: 1, commit, file, name, version, integrity: archiveIntegrity(await readFile(file)) }
  }
  return { root, version, pack, close: () => rm(root, { force: true, recursive: true }) }
}

test('managed release isolates anonymous reads and the only credentialed command for a sealed batch', async () => {
  const f = await managedFixture()
  try {
    const packages = [await f.pack('core'), await f.pack('cli')]
    const token = 'test-only-session-without-network'
    const dirs = new Set<string>()
    const published = new Set<string>()
    let sessions = 0
    const managed = await createManagedRegistry(f.root, f.version, packages, {
      cli: '/fixture/npm-cli.js',
      async acquire() { sessions++; return token },
      run(cwd, bin, args, env) {
        assert.equal(bin, process.execPath)
        assert.equal(args[0], '/fixture/npm-cli.js')
        assert.ok(!JSON.stringify([args, env]).includes(token))
        assert.ok(!dirs.has(cwd))
        dirs.add(cwd)
        assert.equal(statSync(cwd).mode & 0o777, 0o700)
        assert.equal(env?.['HOME'], cwd)
        assert.equal(env?.['NODE_OPTIONS'], undefined)
        assert.equal(env?.['npm_config_ignore_scripts'], 'true')
        const config = join(cwd, 'registry.ini')
        assert.equal(env?.['NPM_CONFIG_USERCONFIG'], config)
        assert.equal(env?.['npm_config_userconfig'], config)
        assert.deepEqual(args.slice(-3), ['--registry', npmRegistry, '--@kysera:registry=' + npmRegistry])
        if (args[1] === 'publish') {
          assert.deepEqual(args.slice(1, -3), ['publish', join(cwd, 'sealed.tgz'), '--json', '--access',
            'restricted', '--ignore-scripts', '--tag', 'latest'])
          assert.equal(statSync(config).mode & 0o777, 0o600)
          assert.equal(readFileSync(config, 'utf8'), 'registry=' + npmRegistry + '\n//registry.omnitron.dev/:_authToken=' + token + '\n')
          const digest = archiveIntegrity(readFileSync(join(cwd, 'sealed.tgz')))
          const pkg = packages.find(item => item.integrity === digest)
          assert.ok(pkg && !published.has(pkg.name))
          published.add(pkg.name)
          return ''
        }
        assert.ok(!existsSync(config))
        const pkg = packages.find(item => args[2]?.startsWith(item.name + '@'))
        assert.ok(pkg)
        if (!published.has(pkg.name))
          throw Object.assign(new Error('absent'), { stdout: '{"error":{"code":"E404"}}' })
        if (args[1] === 'pack') {
          assert.equal(args[3], '--ignore-scripts')
          const destination = args[args.indexOf('--pack-destination') + 1]
          assert.ok(destination)
          writeFileSync(join(destination, 'checked.tgz'), readFileSync(pkg.file))
          return '[{"filename":"checked.tgz"}]'
        }
        assert.equal(args[1], 'view')
        if (args[3] === 'dist-tags') return JSON.stringify({ latest: pkg.version })
        return JSON.stringify({ name: pkg.name, version: pkg.version, dist: { integrity: pkg.integrity } })
      }
    })
    for (const pkg of packages) assert.equal(registryArtifactMatches(f.root, pkg, managed.run), false)
    assert.equal(sessions, 0)
    for (const pkg of packages) {
      await publishReleaseArtifact(f.root, pkg, { managed, confirmationTimeoutMs: 0 })
      await publishReleaseArtifact(f.root, pkg, { managed, confirmationTimeoutMs: 0 })
    }
    assert.equal(sessions, 1)
    assert.equal(published.size, 2)
    for (const dir of dirs) assert.ok(!existsSync(dir))
  } finally { await f.close() }
})

test('managed release rejects altered archives and arbitrary targets before requesting access', async () => {
  const f = await managedFixture()
  try {
    let sessions = 0
    const driver = {
      cli: '/fixture/npm-cli.js',
      async acquire() { sessions++; return 'fixture-not-for-production' },
      run() { throw new Error('unexpected command') }
    }
    const pkg = await f.pack('core')
    const prepare = (batch: ReleaseArtifact[]) => createManagedRegistry(f.root, f.version, batch, driver)
    for (const invalid of [
      [], [pkg, pkg], [{ ...pkg, name: '@other/core' }], [{ ...pkg, file: join(f.root, 'other.tgz') }],
      [{ ...pkg, version: '0.10.5' }], [await f.pack('cli', { name: '@other/cli' })],
      [await f.pack('repository', { publishConfig: { access: 'restricted', registry: 'https://example.invalid/' } })],
      [await f.pack('executor', { publishConfig: { access: 'restricted', registry: npmRegistry, tag: 'other' } })]
    ]) await assert.rejects(prepare(invalid))
    const managed = await prepare([pkg])
    for (const args of [
      ['publish', pkg.file], ['view', pkg.name, '--registry', 'https://example.invalid/'],
      ['view', pkg.name + '@' + f.version, '--registry', 'https://example.invalid/', '--registry', npmRegistry, '--@kysera:registry=' + npmRegistry]
    ]) assert.throws(() => managed.run(f.root, 'npm', args), /Unexpected registry read/)
    await assert.rejects(managed.upload({ ...pkg, commit: 'b'.repeat(40) }), /Unbound/)
    await writeFile(pkg.file, 'changed')
    await assert.rejects(managed.upload(pkg), /Modified/)
    assert.equal(sessions, 0)
  } finally { await f.close() }
})

test('managed release rechecks bytes after login and discards diagnostic output and private config on failure', async () => {
  const f = await managedFixture()
  try {
    const token = 'test-only-session-without-network'
    const pkg = await f.pack('core')
    let uploadDirectory: string | undefined
    for (const fault of ['account', 'npm', 'tamper']) {
      const managed = await createManagedRegistry(f.root, f.version, [pkg], {
        cli: '/fixture/npm-cli.js',
        async acquire() {
          if (fault === 'account') throw new Error('private detail ' + token)
          if (fault === 'tamper') await writeFile(pkg.file, 'changed during login')
          return token
        },
        run(cwd) {
          uploadDirectory = cwd
          throw Object.assign(new Error(token), { stdout: token, stderr: token })
        }
      })
      await assert.rejects(managed.upload(pkg), error => {
        assert.ok(error instanceof Error)
        assert.equal(error.message, fault === 'account' ? 'Managed publisher session unavailable'
          : fault === 'tamper' ? 'Modified release archive' : 'Managed registry publication failed')
        assert.equal(error.cause, undefined)
        assert.ok(!JSON.stringify(error).includes(token))
        return true
      })
      if (fault === 'npm') {
        assert.ok(uploadDirectory && !existsSync(uploadDirectory))
        uploadDirectory = undefined
      } else assert.equal(uploadDirectory, undefined)
    }
  } finally { await f.close() }
})

test('managed release rejects read failures before requesting a publisher or prompting for OTP', async () => {
  const f = await managedFixture()
  try {
    const pkg = await f.pack('core')
    let sessions = 0
    let prompts = 0
    const managed = await createManagedRegistry(f.root, f.version, [pkg], {
      cli: '/fixture/npm-cli.js',
      async acquire() { sessions++; return 'fixture-not-for-production' },
      run(_cwd, _bin, args) {
        assert.equal(args[1], 'view')
        throw Object.assign(new Error('authentication required'), { stdout: '{"error":{"code":"E401"}}' })
      }
    })
    await assert.rejects(publishReleaseArtifact(f.root, pkg, {
      managed, otp: async () => { prompts++; return '123456' }, confirmationTimeoutMs: 0
    }), /publication was not attempted/)
    assert.equal(sessions, 0)
    assert.equal(prompts, 0)
    assert.equal(existsSync(pkg.file + '.publication.json'), false)
  } finally { await f.close() }
})
