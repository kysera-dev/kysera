import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, readdir, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { archiveIntegrity } from './release-artifacts.js'
import {
  command,
  pushReleaseRefs,
  assertReleaseHead,
  releaseNotes,
  releaseTag,
  isRegistryNotFound
} from './release-safety.js'
import { parseArgs, sortByDependencyOrder, findBaseTag, readCommitsSince, readExistingChangelog } from './release.js'

async function fixture(): Promise<{ root: string; remote: string; close: () => Promise<void> }> {
  const directory = await mkdtemp(join(tmpdir(), 'kysera-release-test-'))
  const root = join(directory, 'work'),
    remote = join(directory, 'remote.git')
  await mkdir(root)
  command(root, 'git', ['init', '-b', 'main'])
  command(root, 'git', ['config', 'user.email', 'test@example.invalid'])
  command(root, 'git', ['config', 'user.name', 'Release test'])
  command(root, 'git', ['config', 'commit.gpgsign', 'false'])
  command(root, 'git', ['config', 'tag.gpgsign', 'false'])
  command(root, 'git', ['init', '--bare', remote])
  command(root, 'git', ['remote', 'add', 'origin', remote])
  command(root, 'git', ['commit', '--allow-empty', '-m', 'initial'])
  command(root, 'git', ['push', 'origin', 'HEAD:refs/heads/main'])
  return { root, remote, close: () => rm(directory, { recursive: true, force: true }) }
}

test('pushes exactly the release tag, ignores divergent old tags and supports a repeat', async () => {
  const f = await fixture()
  try {
    command(f.root, 'git', ['tag', '-a', 'v0.3.0', '-m', 'original'])
    command(f.root, 'git', ['push', 'origin', 'refs/tags/v0.3.0'])
    const old = command(f.remote, 'git', ['rev-parse', 'refs/tags/v0.3.0'])
    command(f.root, 'git', ['tag', '-f', '-a', 'v0.3.0', '-m', 'local rewritten history'])
    command(f.root, 'git', ['commit', '--allow-empty', '-m', 'release'])
    command(f.root, 'git', ['tag', '-a', 'v0.10.1', '-m', 'release'])
    command(f.root, 'git', ['tag', '-a', 'unrelated', '-m', 'unrelated'])
    command(f.root, 'git', ['config', 'push.followTags', 'true'])
    pushReleaseRefs(f.root, '0.10.1')
    pushReleaseRefs(f.root, '0.10.1')
    assert.equal(command(f.remote, 'git', ['rev-parse', 'refs/tags/v0.3.0']), old)
    assert.equal(command(f.remote, 'git', ['tag', '--list', 'unrelated']), '')
    assert.equal(
      command(f.remote, 'git', ['rev-parse', 'refs/tags/v0.10.1^{commit}']),
      command(f.root, 'git', ['rev-parse', 'HEAD'])
    )
  } finally {
    await f.close()
  }
})

test('rejects a current-tag conflict without advancing the remote branch', async () => {
  const f = await fixture()
  try {
    command(f.root, 'git', ['tag', '-a', 'v0.10.1', '-m', 'published'])
    command(f.root, 'git', ['push', 'origin', 'refs/tags/v0.10.1'])
    const before = command(f.remote, 'git', ['rev-parse', 'refs/heads/main'])
    command(f.root, 'git', ['commit', '--allow-empty', '-m', 'different code'])
    command(f.root, 'git', ['tag', '-f', '-a', 'v0.10.1', '-m', 'different'])
    assert.throws(() => pushReleaseRefs(f.root, '0.10.1'), /differ/)
    assert.equal(command(f.remote, 'git', ['rev-parse', 'refs/heads/main']), before)
  } finally {
    await f.close()
  }
})

test('rejects resuming npm from code newer than the existing release tag', async () => {
  const f = await fixture()
  try {
    command(f.root, 'git', ['tag', 'v0.10.1'])
    command(f.root, 'git', ['commit', '--allow-empty', '-m', 'later changes'])
    assert.throws(() => assertReleaseHead(f.root, '0.10.1'), /does not point to HEAD/)
  } finally {
    await f.close()
  }
})

test('a rejected branch push cannot partially publish a new release tag', async () => {
  const f = await fixture()
  try {
    const old = command(f.root, 'git', ['rev-parse', 'HEAD'])
    command(f.root, 'git', ['commit', '--allow-empty', '-m', 'remote work'])
    command(f.root, 'git', ['push', 'origin', 'HEAD:refs/heads/main'])
    command(f.root, 'git', ['switch', '-c', 'release-fixture', old])
    command(f.root, 'git', ['commit', '--allow-empty', '-m', 'divergent release'])
    command(f.root, 'git', ['tag', 'v0.10.1'])
    command(f.root, 'git', ['branch', '-D', 'main'])
    command(f.root, 'git', ['branch', '-m', 'main'])
    assert.throws(() => pushReleaseRefs(f.root, '0.10.1'), /Command failed/)
    assert.equal(command(f.remote, 'git', ['tag', '--list', 'v0.10.1']), '')
  } finally {
    await f.close()
  }
})

test('only registry E404 means a version can be published', () => {
  assert.equal(
    isRegistryNotFound(
      Object.assign(new Error('missing'), { stdout: JSON.stringify({ error: { code: 'E404' } }) })
    ),
    true
  )
  for (const code of ['E401', 'E403', 'ETIMEDOUT', 'EAI_AGAIN']) {
    assert.equal(
      isRegistryNotFound(
        Object.assign(new Error(code), { stdout: JSON.stringify({ error: { code } }) })
      ),
      false
    )
  }
  assert.equal(isRegistryNotFound(new Error('network unavailable')), false)
})

test('rejects ambiguous arguments and noncanonical versions', () => {
  for (const args of [
    ['--version'],
    ['--version='],
    ['--yes'],
    ['--github-only'],
    ['--resume-from', '.'],
    ['--version=1.0.0', '--resume-from'],
    ['--version=1.0.0', '--resume-from', '.', '--force'],
    ['--version=1.0.0', '--resume-from', '.', '--resume-from', '.'],
    ['--typo'],
    ['--version=1.0.0=oops'],
    ['--version=1.0.0', '--version=2.0.0']
  ])
    assert.throws(() => parseArgs(args))
  assert.deepEqual(parseArgs(['--github-only', '--version', '0.10.1']).version, '0.10.1')
  assert.throws(() => releaseTag('v0.10.1'))
  assert.equal(releaseTag('1.0.0-rc.1'), 'v1.0.0-rc.1')
})

test('GitHub notes contain only the chosen immutable version', () => {
  const notes =
    '# Changelog\n\n## [0.10.2] - later\nnew\n\n## [0.10.1] - date\nfixed\n\n## [0.10.0] - older\nold\n'
  assert.equal(releaseNotes(notes, '0.10.1'), '## [0.10.1] - date\nfixed\n')
  assert.throws(() => releaseNotes(notes, '0.9.0'), /Missing changelog/)
})

test('dependency cycles fail before release mutation', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'kysera-order-test-'))
  try {
    const packages = []
    for (const [name, other] of [
      ['a', 'b'],
      ['b', 'a']
    ] as const) {
      const path = join(directory, name)
      await mkdir(path)
      await writeFile(
        join(path, 'package.json'),
        JSON.stringify({ dependencies: { ['@kysera/' + other]: 'workspace:*' } })
      )
      packages.push({ name: '@kysera/' + name, version: '1.0.0', path, private: false })
    }
    await assert.rejects(sortByDependencyOrder(packages), /dependency cycle/)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('resumes after the remote release branch advances without rewinding it', async () => {
  const f = await fixture()
  try {
    command(f.root, 'git', ['tag', 'v0.10.1'])
    pushReleaseRefs(f.root, '0.10.1')
    command(f.root, 'git', ['switch', '-c', 'later'])
    command(f.root, 'git', ['commit', '--allow-empty', '-m', 'later work'])
    command(f.root, 'git', ['push', 'origin', 'HEAD:refs/heads/main'])
    const later = command(f.remote, 'git', ['rev-parse', 'refs/heads/main'])
    command(f.root, 'git', ['switch', 'main'])
    pushReleaseRefs(f.root, '0.10.1')
    assert.equal(command(f.remote, 'git', ['rev-parse', 'refs/heads/main']), later)
  } finally {
    await f.close()
  }
})

/** Keep real child processes and exit codes, even on a noexec fixture volume.
 * Only the fixture CLI loads this adapter. Never fall through to a real registry. */
async function fixtureCommand(root: string, program: 'npm' | 'pnpm', code: string): Promise<string> {
  const mockFile = join(root, '.git', program + (program === 'npm' ? '.cjs' : '.mjs'))
  const preload = join(root, '.git', 'test-commands.mjs')
  await writeFile(mockFile, code)
  await writeFile(preload, `
    import { mock } from 'node:test'
    import child from 'node:child_process'
    import { syncBuiltinESMExports } from 'node:module'

    for (const method of ['execFileSync', 'spawn']) {
      const run = child[method]
      mock.method(child, method, (file, args, options) => {
        if (file === ${JSON.stringify(program)}) {
          return run(process.execPath, [${JSON.stringify(mockFile)}, ...args], options)
        }
        if (['npm', 'pnpm'].includes(file)) throw Error('Unexpected package manager ' + file)
        return run(file, args, options)
      })
    }
    syncBuiltinESMExports()
  `)
  return pathToFileURL(preload).href
}

async function installReleaseFixture(root: string): Promise<void> {
  await mkdir(join(root, 'scripts'))
  for (const file of ['release.ts', 'release-options.ts', 'release-safety.ts', 'release-artifacts.ts']) {
    await writeFile(join(root, 'scripts', file), await readFile(new URL(file, import.meta.url)))
  }
  await symlink(
    new URL('../node_modules', import.meta.url).pathname,
    join(root, 'node_modules')
  )
  await writeFile(join(root, '.gitignore'), 'node_modules\n.release-artifacts/\n')
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name: 'release-fixture', version: '0.10.1', private: true, type: 'module' })
  )
  command(root, 'git', ['add', '.'])
  command(root, 'git', ['commit', '-m', 'release fixture'])
}

test('real dry-run entry point leaves files, tags and remote refs unchanged', async () => {
  const f = await fixture()
  try {
    await installReleaseFixture(f.root)
    const before = command(f.root, 'git', ['rev-parse', 'HEAD'])
    const remote = command(f.remote, 'git', ['rev-parse', 'refs/heads/main'])
    const output = command(f.root, process.execPath, [
      '--import',
      'tsx',
      'scripts/release.ts',
      '--version',
      '0.10.2',
      '--dry-run',
      '--yes'
    ])
    assert.match(output, /Dry run completed/)
    assert.equal(command(f.root, 'git', ['status', '--porcelain']), '')
    assert.equal(command(f.root, 'git', ['rev-parse', 'HEAD']), before)
    assert.equal(command(f.root, 'git', ['tag', '--list', 'v0.10.2']), '')
    assert.equal(command(f.remote, 'git', ['rev-parse', 'refs/heads/main']), remote)
  } finally {
    await f.close()
  }
})

test('a separate publisher requires the entire sealed batch and resumes the exact pushed tag', async () => {
  const f = await fixture()
  try {
    const version = '1.0.0', tag = 'v' + version
    const names = ['one', 'two']
    await writeFile(join(f.root, '.gitignore'), '.release-artifacts/\n')
    for (const name of names) {
      const pkg = join(f.root, 'packages', name)
      await mkdir(pkg, { recursive: true })
      await writeFile(join(pkg, 'package.json'), JSON.stringify({ name: '@kysera/' + name, version }))
    }
    command(f.root, 'git', ['add', '.'])
    command(f.root, 'git', ['commit', '-m', 'sealed release'])
    command(f.root, 'git', ['tag', '-a', tag, '-m', tag])
    pushReleaseRefs(f.root, version)
    const commit = command(f.root, 'git', ['rev-parse', 'HEAD'])
    const tagObject = command(f.remote, 'git', ['rev-parse', tag])
    const dir = join(f.root, '.release-artifacts', version, commit)
    await mkdir(dir, { recursive: true })
    const preload = await fixtureCommand(f.root, 'npm', `
const fs = require('node:fs'), path = require('node:path');
const [action, spec, ...args] = process.argv.slice(2);
const registry = 'https://registry.omnitron.dev/';
if (args[args.indexOf('--registry') + 1] !== registry || !args.includes('--@kysera:registry=' + registry)) process.exit(93);
const name = spec.split('/')[1].split('@')[0];
const dir = process.env.FIXTURE_ARTIFACTS;
const record = JSON.parse(fs.readFileSync(path.join(dir, name + '.json')));
if (action === 'view') {
  console.log(JSON.stringify(args.includes('dist-tags') ? { latest: record.version } :
    { name: record.name, version: record.version, dist: { integrity: record.integrity } }));
} else if (action === 'pack') {
  fs.copyFileSync(path.join(dir, record.file), path.join(args[args.indexOf('--pack-destination')+1], record.file));
  console.log(JSON.stringify([{ filename: record.file }]));
} else { process.exit(95); }
`)
    const args = ['--import', preload, '--import', 'tsx', 'scripts/release.ts', '--resume-from', f.root, '--version', version, '--yes', '--apply']
    const env = { ...process.env, FIXTURE_ARTIFACTS: dir }
    for (const name of names) {
      assert.throws(() => command(process.cwd(), process.execPath, args, env), /Missing sealed release record/)
      const file = name + '.tgz', bytes = Buffer.from(name)
      await writeFile(join(dir, file), bytes)
      await writeFile(join(dir, name + '.json'), JSON.stringify({ schema: 1, name: '@kysera/' + name,
        version, commit, file, integrity: archiveIntegrity(bytes) }))
    }
    assert.match(command(process.cwd(), process.execPath, [...args.slice(0, -1), '--dry-run'], env), /Verified 2 sealed archives/)
    assert.match(command(process.cwd(), process.execPath, args, env), /@kysera\/two@1.0.0: published and verified/)
    assert.equal(command(f.root, 'git', ['status', '--porcelain']), '')
    assert.equal(command(f.root, 'git', ['rev-parse', 'HEAD']), commit)
    assert.equal(command(f.remote, 'git', ['rev-parse', tag]), tagObject)
    await writeFile(join(dir, 'two.tgz'), 'changed')
    assert.throws(() => command(process.cwd(), process.execPath, args, env), /Release archive was modified/)
  } finally { await f.close() }
})


test('changelog errors are failures, not empty release notes', async () => {
  const f = await fixture()
  try {
    assert.throws(() => findBaseTag('0.11.0', tmpdir()), /Command failed/)
    assert.throws(() => readCommitsSince('v-does-not-exist', f.root), /Command failed/)
    await assert.rejects(readExistingChangelog(f.root), /EISDIR/)
    assert.equal(await readExistingChangelog(join(f.root, 'missing-changelog')), '')
    command(f.root, 'git', ['tag', 'v0.10.0'])
    command(f.root, 'git', ['commit', '--allow-empty', '-m', 'fix(core): readable error'])
    assert.equal(findBaseTag('0.11.0', f.root), 'v0.10.0')
    assert.equal(readCommitsSince('v0.10.0', f.root)[0]?.subject, 'readable error')
  } finally { await f.close() }
})

test('keeps the untagged candidate after a failed gate and releases that exact commit on retry', async () => {
  const f = await fixture()
  try {
    await installReleaseFixture(f.root)
    const preload = await fixtureCommand(f.root, 'pnpm', `
const args = process.argv.slice(2)
if (args[0] === 'run' && args[1] === 'test') {
  if (!args.includes('--concurrency=2') || process.env.VITEST_MAX_WORKERS !== '2') process.exit(93)
  if (process.env.FIXTURE_FAIL === 'yes') { console.error('original executor assertion'); process.exit(1) }
} else if (args[0] === 'run' && args[1] === 'audit:deps') {
  // Keep the fixture offline.
} else if (!['build', 'install'].includes(args[0])) process.exit(94)
`)
    const env = { ...process.env }
    const args = ['--import', preload, '--import', 'tsx', 'scripts/release.ts', '--version', '0.10.2', '--yes', '--skip-publish', '--apply']
    const remoteBefore = command(f.remote, 'git', ['rev-parse', 'refs/heads/main'])
    assert.throws(() => command(f.root, process.execPath, args, { ...env, FIXTURE_FAIL: 'yes' }), /Full test output/)
    assert.equal(command(f.root, 'git', ['status', '--porcelain']), '')
    assert.equal(command(f.root, 'git', ['tag', '--list', 'v0.10.2']), '')
    assert.equal(command(f.remote, 'git', ['rev-parse', 'refs/heads/main']), remoteBefore)
    const directory = join(f.root, '.release-artifacts', '0.10.2', 'validation')
    const logs = await readdir(directory)
    assert.equal(logs.length, 1)
    assert.match(await readFile(join(directory, logs[0]!), 'utf8'), /original executor assertion/)
    const candidate = command(f.root, 'git', ['rev-parse', 'HEAD'])
    command(f.root, process.execPath, args, env)
    assert.equal(command(f.root, 'git', ['rev-parse', 'HEAD']), candidate)
    assert.equal(command(f.remote, 'git', ['rev-parse', 'refs/tags/v0.10.2^{commit}']), candidate)
  } finally { await f.close() }
})

test('refuses to tag or push an unpackable candidate even when npm publishing is disabled', async () => {
  const f = await fixture()
  try {
    await installReleaseFixture(f.root)
    const pkg = join(f.root, 'packages', 'broken')
    await mkdir(pkg, { recursive: true })
    await writeFile(join(pkg, 'package.json'), JSON.stringify({ name: '@kysera/broken', version: '0.10.1', main: './missing.js' }))
    command(f.root, 'git', ['add', 'packages'])
    command(f.root, 'git', ['commit', '-m', 'fixture with an invalid public export'])
    const preload = await fixtureCommand(f.root, 'pnpm', `
import fs from 'node:fs'
import path from 'node:path'
import cp from 'node:child_process'
const args=process.argv.slice(2)
if (args.includes('pack')) {
  const dest=args[args.indexOf('--pack-destination')+1]
  fs.mkdirSync(path.join(dest,'package'))
  fs.copyFileSync('package.json',path.join(dest,'package/package.json'))
  cp.execFileSync('tar',['-czf',path.join(dest,'broken.tgz'),'-C',dest,'package'])
} else if (!['install','build'].includes(args[0]) && !(args[0] === 'run' && ['test','audit:deps'].includes(args[1]))) process.exit(95)
`)
    const remote = command(f.remote, 'git', ['rev-parse', 'refs/heads/main'])
    const args = ['--import', preload, '--import', 'tsx', 'scripts/release.ts', '--version', '0.10.2', '--skip-publish', '--yes', '--apply']
    assert.throws(() => command(f.root, process.execPath, args, { ...process.env }), /missing exported entry/)
    assert.equal(command(f.root, 'git', ['status', '--porcelain']), '')
    assert.equal(command(f.root, 'git', ['tag', '--list', 'v0.10.2']), '')
    assert.equal(command(f.remote, 'git', ['rev-parse', 'refs/heads/main']), remote)
  } finally { await f.close() }
})

test('private publication is explicit and cannot skip acceptance or write GitHub', () => {
  const local = ['--registry-only', '--version', '0.10.3']
  assert.equal(parseArgs(local).registryOnly, true)
  assert.equal(parseArgs([...local, '--resume-from', '.']).resumeFrom, '.')
  assert.throws(() => parseArgs(['--registry-only']))
  for (const unsafe of ['--force', '--skip-tests', '--skip-build', '--github-release', '--github-only', '--provenance'])
    assert.throws(() => parseArgs([...local, unsafe]))
})

test('managed release is opt-in for a sealed stable tag in the current checkout only', () => {
  const version = ['--version', '0.10.4']
  const resume = ['--registry-only', '--resume-from', '.']
  const managed = [...version, ...resume, '--managed-registry']
  assert.equal(parseArgs([...version, ...resume]).managedRegistry, false)
  assert.equal(parseArgs(managed).dryRun, true)
  assert.equal(parseArgs([...managed, '--apply']).managedRegistry, true)
  for (const invalid of [
    [...version, '--registry-only'], [...version, '--resume-from', '.'],
    [...version, '--registry-only', '--resume-from', '../other'],
    [...version, ...resume, '--skip-publish'], [...version, ...resume, '--github-release'],
    ['--version', '0.10.4-rc.1', ...resume], [...version, ...resume, '--registry', 'https://example.invalid/'],
    managed
  ]) assert.throws(() => parseArgs([...invalid, '--managed-registry']))
})
