import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { devNull, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { initCommand } from '../../src/commands/init/index.js'

vi.unmock('@xec-sh/kit')

let root: string
const registry = 'https://registry.omnitron.dev/'
const init = (target: string, ...args: string[]) =>
  initCommand().parseAsync(['node', 'kysera', target, '--no-install', ...args])

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kysera-registry-init-'))
  for (const key of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_WORK_TREE']) {
    vi.stubEnv(key, undefined)
  }
  vi.stubEnv('GIT_CONFIG_GLOBAL', devNull)
  vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1')
  vi.stubEnv('GIT_AUTHOR_NAME', 'Kysera Test')
  vi.stubEnv('GIT_COMMITTER_NAME', 'Kysera Test')
  vi.stubEnv('GIT_AUTHOR_EMAIL', 'test@example.invalid')
  vi.stubEnv('GIT_COMMITTER_EMAIL', 'test@example.invalid')
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true })
})

it.each(['npm', 'pnpm', 'bun', 'yarn'])('writes only the project proxy for %s', async pm => {
  const target = join(root, 'app')
  const settings = join(root, '.npmrc')
  const original =
    '@private-example:registry=https://example.invalid/\n//example.invalid/:_authToken=test-only\n'
  writeFileSync(settings, original)
  vi.stubEnv('NPM_CONFIG_USERCONFIG', settings)
  await init(target, '--no-git', '--package-manager', pm)
  expect(readFileSync(settings, 'utf8')).toBe(original)
  expect(readFileSync(join(target, '.npmrc'), 'utf8')).toBe(`registry=${registry}\n`)
  const workspace = join(target, 'pnpm-workspace.yaml')
  const yarn = join(target, '.yarnrc.yml')
  expect(existsSync(workspace)).toBe(pm === 'pnpm')
  expect(existsSync(yarn)).toBe(pm === 'yarn')
  if (pm === 'pnpm') {
    expect(readFileSync(workspace, 'utf8')).toBe(
      `packages: ["."]\nregistries:\n  ${registry}:\n    scopes: ["@"]\n`
    )
  }
  if (pm === 'yarn') expect(readFileSync(yarn, 'utf8')).toBe(`npmRegistryServer: "${registry}"\n`)
  expect(existsSync(join(target, 'node_modules'))).toBe(false)
})

it.each([
  '.npmrc',
  '.yarnrc.yml',
  'pnpm-workspace.yaml',
  'bunfig.toml',
  'pnpm-lock.yaml',
  'README.md'
])('refuses init . without any writes on a conflict with %s', async file => {
  vi.spyOn(process, 'cwd').mockReturnValue(root)
  writeFileSync(join(root, file), 'existing content')
  await expect(init('.', '--no-git', '--package-manager', 'pnpm')).rejects.toMatchObject({
    code: file === 'README.md' ? 'FILE_EXISTS' : 'REGISTRY_CONFLICT'
  })
  expect(readdirSync(root)).toEqual([file])
  expect(readFileSync(join(root, file), 'utf8')).toBe('existing content')
})

it('does not follow a symlink in the target tree', async () => {
  const elsewhere = join(root, 'other')
  mkdirSync(elsewhere)
  symlinkSync(elsewhere, join(root, 'src'), 'junction')
  vi.spyOn(process, 'cwd').mockReturnValue(root)
  await expect(init('.', '--no-git')).rejects.toMatchObject({ code: 'DIRECTORY_EXISTS' })
  expect(readdirSync(elsewhere)).toEqual([])
  expect(existsSync(join(root, '.npmrc'))).toBe(false)
})

it.each(['empty child', 'existing notes'])(
  'keeps the parent Git index unchanged for %s',
  async state => {
    const git = (cwd: string, ...args: string[]) =>
      execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    git(root, 'init', '--quiet')
    writeFileSync(join(root, 'parent.txt'), 'parent')
    git(root, 'add', '--', 'parent.txt')
    const staged = git(root, 'ls-files', '--stage')
    const target = join(root, 'starter')
    mkdirSync(target)
    if (state === 'existing notes') {
      writeFileSync(join(target, 'notes.local'), 'keep private')
      vi.spyOn(process, 'cwd').mockReturnValue(target)
    }
    await init(state === 'existing notes' ? '.' : target, '--package-manager', 'npm')
    const committed = git(target, 'ls-tree', '-r', '--name-only', 'HEAD').split('\n')
    expect(committed).toContain('.npmrc')
    expect(committed).not.toContain('notes.local')
    if (state === 'existing notes') {
      expect(readFileSync(join(target, 'notes.local'), 'utf8')).toBe('keep private')
    }
    expect(git(root, 'ls-files', '--stage')).toBe(staged)
    expect(git(root, 'rev-list', '--all', '--count')).toBe('0')
  }
)

it('refuses an existing repository or an inherited Git target before generating any files', async () => {
  vi.spyOn(process, 'cwd').mockReturnValue(root)
  vi.stubEnv('GIT_DIR', join(root, '.git'))
  await expect(init('.')).rejects.toMatchObject({ code: 'GIT_TARGET_CONFLICT' })
  expect(readdirSync(root)).toEqual([])
  vi.stubEnv('GIT_DIR', undefined)
  mkdirSync(join(root, '.git'))
  await expect(init('.')).rejects.toMatchObject({ code: 'GIT_TARGET_CONFLICT' })
  expect(readdirSync(root)).toEqual(['.git'])
})
