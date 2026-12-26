#!/usr/bin/env tsx

/**
 * Unified release script for Kysera monorepo
 *
 * This script handles:
 * - Version synchronization across all packages
 * - Changelog generation — aggregates ALL commits since the last release tag,
 *   grouped by conventional-commit type/scope, with breaking-change detection
 *   (`type!:` marker and `BREAKING CHANGE:` footers) and dedupe against
 *   entries already present in CHANGELOG.md
 * - Building and testing
 * - Publishing to npm (idempotent: already-published versions are skipped;
 *   prereleases go to the `next` dist-tag)
 * - Git tagging and GitHub releases (commit + tag happen BEFORE publish so a
 *   failed publish never leaves npm ahead of git)
 *
 * Invoked by xec release. Both entry points preview by default.
 * All candidate builds, tests, archive checks and release locks stay here.
 */

import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { glob } from 'glob'
import { prism, confirm, password } from '@xec-sh/kit'
import { parseArgs, type ReleaseOptions } from './release-options.js'
export { parseArgs } from './release-options.js'
import semver from 'semver'
import {
  command,
  releaseTag,
  assertReleaseHead,
  runReleaseTests,
  verifyRemoteTag,
  pushReleaseRefs,
  createGithubRelease,
  localReleaseCommit
} from './release-safety.js'
import { stageReleaseArtifact, registryArtifactMatches, publishReleaseArtifact, hasPublicationReceipt, acquireReleaseLock, type ManagedRegistry, type ReleaseArtifact } from './release-artifacts.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const REPO_URL = 'https://github.com/kysera-dev/kysera'
const CHANGELOG_PATH = path.join(ROOT_DIR, 'CHANGELOG.md')

const CHANGELOG_HEADER = `# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
`

interface Package {
  name: string
  version: string
  path: string
  private: boolean
}

/**
 * Extract a printable message from an unknown thrown value
 */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function pnpm(...args: string[]): void {
  execFileSync('pnpm', args, { cwd: ROOT_DIR, stdio: 'inherit', shell: false })
}

/**
 * Get all packages in the monorepo
 */
async function getAllPackages(root = ROOT_DIR): Promise<Package[]> {
  const packages: Package[] = []

  // Get package.json files only from workspace directories
  // Use explicit patterns to avoid finding packages outside workspace
  const packagePaths = await glob('{packages,apps,examples}/*/package.json', {
    cwd: root,
    ignore: ['**/node_modules/**', '**/dist/**', '**/build/**', '**/.test-*/**', '**/test-*/**']
  })

  for (const pkgPath of packagePaths) {
    const fullPath = path.join(root, pkgPath)
    const packageDir = path.dirname(fullPath)

    try {
      const content = await fs.readFile(fullPath, 'utf-8')
      const pkg = JSON.parse(content) as {
        name?: string
        version?: string
        private?: boolean
      }

      // Skip packages without a name
      if (!pkg.name) {
        continue
      }

      // Skip root package.json
      if (packageDir === root) {
        continue
      }

      // Only include packages that belong to @kysera scope or examples
      if (!pkg.name.startsWith('@kysera/') && !packageDir.includes('/examples/')) {
        continue
      }

      packages.push({
        name: pkg.name,
        version: pkg.version ?? '0.0.0',
        path: packageDir,
        private: pkg.private ?? false
      })
    } catch (error) {
      throw new Error(`Cannot read workspace manifest ${pkgPath}`, { cause: error })
    }
  }

  return packages
}

/**
 * List all packages with their relative paths
 */
async function listPackages(): Promise<void> {
  const packages = await getAllPackages()

  console.log(prism.bold(prism.cyan('\n📦 Kysera Monorepo Packages\n')))

  const publishable = packages.filter(pkg => !pkg.private)
  const private_pkgs = packages.filter(pkg => pkg.private)

  if (publishable.length > 0) {
    console.log(prism.bold(prism.green(`Publishable packages (${publishable.length}):\n`)))
    for (const pkg of publishable) {
      const relativePath = path.relative(ROOT_DIR, pkg.path)
      console.log(`  ${prism.cyan(pkg.name.padEnd(30))} ${prism.gray(relativePath)}`)
    }
  }

  if (private_pkgs.length > 0) {
    console.log(prism.bold(prism.yellow(`\nPrivate packages (${private_pkgs.length}):\n`)))
    for (const pkg of private_pkgs) {
      const relativePath = path.relative(ROOT_DIR, pkg.path)
      console.log(`  ${prism.yellow(pkg.name.padEnd(30))} ${prism.gray(relativePath)}`)
    }
  }

  console.log(prism.gray(`\nTotal: ${packages.length} packages\n`))
}

/**
 * Get current version from root package.json
 */
async function getCurrentVersion(): Promise<string> {
  const rootPkg = JSON.parse(await fs.readFile(path.join(ROOT_DIR, 'package.json'), 'utf-8')) as {
    version: string
  }
  return rootPkg.version
}

/**
 * Update version in package.json
 */
async function updatePackageVersion(packagePath: string, version: string): Promise<void> {
  const pkgJsonPath = path.join(packagePath, 'package.json')
  const content = await fs.readFile(pkgJsonPath, 'utf-8')
  const pkg = JSON.parse(content) as Record<string, unknown> & {
    version?: string
  }

  pkg.version = version

  // Update workspace dependencies to use the new version
  const depFields = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']
  for (const field of depFields) {
    const deps = pkg[field] as Record<string, string> | undefined
    if (deps) {
      for (const [depName, depVersion] of Object.entries(deps)) {
        if (depName.startsWith('@kysera/') && depVersion.startsWith('workspace:')) {
          // Keep workspace protocol (pnpm rewrites it at pack time)
          continue
        } else if (depName.startsWith('@kysera/')) {
          // Update to new version
          deps[depName] = `^${version}`
        }
      }
    }
  }

  await fs.writeFile(pkgJsonPath, JSON.stringify(pkg, null, 2) + '\n')
}

/**
 * Check git status
 */
function checkGitStatus(options: ReleaseOptions): void {
  const status = command(ROOT_DIR, 'git', ['status', '--porcelain'])

  if (status && !options.dryRun) {
    console.error(prism.red('❌ Working directory is not clean:'))
    console.error(status)
    throw new Error('Please commit or stash your changes')
  }

  const branch = command(ROOT_DIR, 'git', ['branch', '--show-current'])
  if (branch !== 'main' && branch !== 'master') {
    throw new Error(`Must be on main branch (currently on ${branch})`)
  }
}

// ============================================================================
// Changelog generation
// ============================================================================

interface ParsedCommit {
  hash: string
  /** Full original subject line (used for dedupe against CHANGELOG.md) */
  rawSubject: string
  /** Conventional type, normalized ('other' when non-conventional/unknown) */
  type: string
  scope: string | null
  subject: string
  breaking: boolean
  /** First line of a `BREAKING CHANGE:` body footer, if present */
  breakingNote: string | null
}

const CONVENTIONAL_COMMIT_RE = /^(\w+)(?:\(([^)]*)\))?(!)?:\s*(.+)$/
const KNOWN_TYPES = new Set([
  'feat',
  'fix',
  'perf',
  'refactor',
  'docs',
  'test',
  'build',
  'ci',
  'chore',
  'style',
  'revert'
])

const COMMIT_SECTIONS: readonly { types: readonly string[]; title: string }[] = [
  { types: ['feat'], title: '### ✨ Features' },
  { types: ['fix'], title: '### 🐛 Bug Fixes' },
  { types: ['perf'], title: '### ⚡ Performance' },
  { types: ['refactor'], title: '### ♻️ Refactoring' },
  { types: ['docs'], title: '### 📚 Documentation' },
  { types: ['test'], title: '### 🧪 Tests' },
  { types: ['build', 'ci', 'chore', 'style', 'revert'], title: '### 🔧 Maintenance' },
  { types: ['other'], title: '### 📝 Other Changes' }
]

/**
 * Find the tag the changelog should aggregate from.
 *
 * Uses the HIGHEST semver `v*` tag rather than `git describe` — describe
 * walks topology from HEAD and silently picks whatever tag is nearest,
 * which breaks when a tag was ever placed on the wrong commit.
 * When releasing a stable version, prerelease tags are ignored so the
 * final notes cover the whole rc/beta period.
 */
export function findBaseTag(newVersion: string, root = ROOT_DIR): string | null {
  const tagOutput = command(root, 'git', ['tag', '--merged', 'HEAD', '--list', 'v*'])

  const releasingStable = semver.prerelease(newVersion) === null
  const candidates = tagOutput
    .split('\n')
    .map(tag => ({ tag: tag.trim(), version: semver.clean(tag.trim()) }))
    .filter((entry): entry is { tag: string; version: string } => entry.version !== null)
    .filter(entry => semver.lt(entry.version, newVersion))
    .filter(entry => !releasingStable || semver.prerelease(entry.version) === null)
    .sort((a, b) => semver.rcompare(a.version, b.version))

  return candidates[0]?.tag ?? null
}

/**
 * Read and parse all commits in `baseTag..HEAD` (full history when null).
 * Merge commits and `chore(release)` commits are excluded.
 */
export function readCommitsSince(baseTag: string | null, root = ROOT_DIR): ParsedCommit[] {
  const range = baseTag ? `${baseTag}..HEAD` : 'HEAD'
  const raw = command(root, 'git', ['log', range, '--format=%H%x1f%s%x1f%b%x1e'])

  const commits: ParsedCommit[] = []

  for (const record of raw.split('\x1e')) {
    const [hashField, subjectField, bodyField = ''] = record.split('\x1f')
    const hash = hashField?.trim() ?? ''
    const rawSubject = subjectField?.trim() ?? ''
    if (!hash || !rawSubject) continue
    if (rawSubject.startsWith('Merge ')) continue
    if (rawSubject.startsWith('chore(release)')) continue

    const match = CONVENTIONAL_COMMIT_RE.exec(rawSubject)
    let type = 'other'
    let scope: string | null = null
    let subject = rawSubject
    if (match) {
      const parsedType = (match[1] ?? '').toLowerCase()
      if (KNOWN_TYPES.has(parsedType)) {
        type = parsedType
      }
      // Empty-after-trim intentionally collapses to the fallback
      const trimmedScope = match[2]?.trim() ?? ''
      scope = trimmedScope === '' ? null : trimmedScope
      const trimmedSubject = match[4]?.trim() ?? ''
      subject = trimmedSubject === '' ? rawSubject : trimmedSubject
    }

    const bodyBreak = /^BREAKING[ -]CHANGES?:?[ \t]*(.*)$/m.exec(bodyField)
    const trimmedNote = bodyBreak?.[1]?.trim() ?? ''
    const breakingNote = trimmedNote === '' ? null : trimmedNote

    commits.push({
      hash,
      rawSubject,
      type,
      scope,
      subject,
      breaking: Boolean(match?.[3]) || bodyBreak !== null,
      breakingNote
    })
  }

  return commits
}

/**
 * Publishable packages that changed since the base tag
 */
export function collectAffectedPackages(baseTag: string | null, packages: Package[], root = ROOT_DIR): string[] {
  if (!baseTag) return packages.filter(pkg => !pkg.private).map(pkg => pkg.name.replace('@kysera/', '')).sort()
  const changed = command(root, 'git', ['diff', '--name-only', `${baseTag}..HEAD`])

  const files = changed.split('\n').filter(Boolean)
  const affected = new Set<string>()
  for (const pkg of packages) {
    if (pkg.private) continue
    const rel = path.relative(root, pkg.path) + '/'
    if (files.some(file => file.startsWith(rel))) {
      affected.add(pkg.name.replace('@kysera/', ''))
    }
  }

  return [...affected].sort()
}

function formatCommitLine(commit: ParsedCommit): string {
  const scopePrefix = commit.scope ? `**${commit.scope}:** ` : ''
  return `- ${scopePrefix}${commit.subject} (${commit.hash.slice(0, 7)})`
}

/** Cluster same-scope entries together; unscoped entries go last */
function sortByScope(commits: ParsedCommit[]): ParsedCommit[] {
  return [...commits].sort((a, b) => {
    if (a.scope === b.scope) return 0
    if (a.scope === null) return 1
    if (b.scope === null) return -1
    return a.scope.localeCompare(b.scope)
  })
}

export async function readExistingChangelog(file = CHANGELOG_PATH): Promise<string> {
  try {
    return await fs.readFile(file, 'utf-8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return ''
    throw error
  }
}

/**
 * Generate the changelog entry for a release: every commit since the last
 * release tag, deduplicated against commit hashes already present in
 * CHANGELOG.md (protects against misplaced historical tags re-surfacing
 * already-released commits).
 */
async function generateChangelog(version: string, packages: Package[]): Promise<string> {
  const date = new Date().toISOString().split('T')[0]
  const baseTag = findBaseTag(version)
  const existing = await readExistingChangelog()

  const commits = readCommitsSince(baseTag).filter(commit => !existing.includes(`(${commit.hash.slice(0, 7)})`))

  let changelog = `## [${version}] - ${date}\n\n`

  const headerParts: string[] = []
  const affected = collectAffectedPackages(baseTag, packages)
  if (affected.length > 0) {
    headerParts.push(`Packages: ${affected.join(', ')}`)
  }
  if (baseTag) {
    headerParts.push(`[${baseTag}...v${version}](${REPO_URL}/compare/${baseTag}...v${version})`)
  }
  if (headerParts.length > 0) {
    changelog += `_${headerParts.join(' · ')}_\n\n`
  }

  const breaking = commits.filter(commit => commit.breaking)
  if (breaking.length > 0) {
    changelog += '### ⚠️ BREAKING CHANGES\n\n'
    for (const commit of sortByScope(breaking)) {
      changelog += `${formatCommitLine(commit)}\n`
      if (commit.breakingNote) {
        changelog += `  - ${commit.breakingNote}\n`
      }
    }
    changelog += '\n'
  }

  for (const section of COMMIT_SECTIONS) {
    const items = commits.filter(commit => section.types.includes(commit.type))
    if (items.length === 0) continue

    changelog += `${section.title}\n\n`
    for (const commit of sortByScope(items)) {
      changelog += `${formatCommitLine(commit)}\n`
    }
    changelog += '\n'
  }

  if (commits.length === 0) {
    changelog += '- No user-facing changes recorded.\n'
  }

  return changelog.trimEnd() + '\n'
}

/**
 * Insert a generated entry at the top of CHANGELOG.md
 */
async function updateChangelog(entry: string): Promise<void> {
  let existingContent = await readExistingChangelog()
  if (!existingContent) {
    existingContent = CHANGELOG_HEADER
  }

  const lines = existingContent.split('\n')
  const insertIndex = lines.findIndex(line => line.startsWith('## ['))

  if (insertIndex > 0) {
    lines.splice(insertIndex, 0, entry)
  } else {
    lines.push(entry)
  }

  await fs.writeFile(CHANGELOG_PATH, lines.join('\n'))
}

/**
 * Build all packages
 */
function buildPackages(): void {
  console.log(prism.cyan('🔨 Building packages...'))
  pnpm('build')
  console.log(prism.green('✅ Build completed'))
}

/**
 * Order packages so dependencies publish before dependents — a mid-run
 * failure then never leaves a package on npm whose @kysera deps are absent.
 * (glob() directory order is not guaranteed; a live run once tried
 * @kysera/cli first.)
 */
export async function sortByDependencyOrder(packages: Package[]): Promise<Package[]> {
  const names = new Set(packages.map(pkg => pkg.name))
  const depsByName = new Map<string, Set<string>>()

  for (const pkg of packages) {
    const manifest = JSON.parse(
      await fs.readFile(path.join(pkg.path, 'package.json'), 'utf-8')
    ) as {
      dependencies?: Record<string, string>
      peerDependencies?: Record<string, string>
      optionalDependencies?: Record<string, string>
    }
    const all = {
      ...manifest.dependencies,
      ...manifest.peerDependencies,
      ...manifest.optionalDependencies
    }
    depsByName.set(pkg.name, new Set(Object.keys(all).filter(dep => names.has(dep))))
  }

  const ordered: Package[] = []
  const placed = new Set<string>()
  const remaining = [...packages].sort((a, b) => a.name.localeCompare(b.name))

  while (remaining.length > 0) {
    const readyIndex = remaining.findIndex(pkg =>
      [...(depsByName.get(pkg.name) ?? [])].every(dep => placed.has(dep))
    )
    if (readyIndex < 0)
      throw new Error(
        `Cannot release a dependency cycle: ${remaining.map(pkg => pkg.name).join(', ')}`
      )
    const [next] = remaining.splice(readyIndex, 1)
    if (next) {
      ordered.push(next)
      placed.add(next.name)
    }
  }

  return ordered
}

/**
 * Publish packages to npm
 */
async function prepareArtifacts(packages: Package[], version: string): Promise<ReleaseArtifact[]> {
  const artifacts: ReleaseArtifact[] = []
  for (const pkg of await sortByDependencyOrder(packages.filter(pkg => !pkg.private)))
    artifacts.push(await stageReleaseArtifact(ROOT_DIR, pkg, version))
  const cli = artifacts.find(artifact => artifact.name === '@kysera/cli')
  if (cli) console.log(command(ROOT_DIR, 'node', ['--import', 'tsx', path.join(ROOT_DIR, 'scripts/check-cli-archive.ts'), cli.file, version]))
  if (command(ROOT_DIR, 'git', ['status', '--porcelain']))
    throw new Error('Packing changed the release tree; publication was not attempted')
  return artifacts
}

async function publishPackages(
  artifacts: ReleaseArtifact[], version: string, root = ROOT_DIR, managed?: ManagedRegistry
): Promise<void> {
  for (const artifact of artifacts) {
    await publishReleaseArtifact(root, artifact, {
      ...(managed && { managed }),
      progress: console.log,
      otp: async () => {
        if (!process.stdin.isTTY) throw new Error('npm requires a one-time password. Resume from an interactive terminal.')
        const value = await password({ message: 'npm one-time password' })
        if (typeof value !== 'string') throw new Error('Publication cancelled. Resume the same version.')
        return value
      }
    })
    console.log(prism.green(`  ${artifact.name}@${version}: published and verified`))
  }
}

/** Use the publisher in this checkout with the sealed bytes from an already pushed release. */
async function resumePublication(checkout: string, version: string, options: ReleaseOptions): Promise<void> {
  const root = await fs.realpath(checkout)
  if (options.managedRegistry && root !== await fs.realpath(ROOT_DIR))
    throw new Error('Managed publication requires this exact tagged checkout')
  if (await fs.realpath(command(root, 'git', ['rev-parse', '--show-toplevel'])) !== root)
    throw new Error('--resume-from requires the root of the release checkout')
  const unlock = options.dryRun ? undefined : await acquireReleaseLock(root)
  try {
    if (command(root, 'git', ['status', '--porcelain'])) throw new Error('The release checkout must be clean')
    assertReleaseHead(root, version)
    if (!localReleaseCommit(root, version)) throw new Error('Missing local release tag')
    verifyRemoteTag(root, version, !options.registryOnly)
    const packages = (await getAllPackages(root)).filter(pkg => !pkg.private)
    if (packages.length === 0 || packages.some(pkg => pkg.version !== version))
      throw new Error(`Expected public packages at version ${version} in the tagged checkout`)
    const artifacts: ReleaseArtifact[] = []
    for (const pkg of await sortByDependencyOrder(packages))
      artifacts.push(await stageReleaseArtifact(root, pkg, version, command, true))
    const managed = options.managedRegistry
      ? await (await import('./release-managed.js')).createManagedRegistry(root, version, artifacts)
      : undefined
    for (const artifact of artifacts) {
      const pending = await hasPublicationReceipt(artifact)
      const visible = registryArtifactMatches(root, artifact, managed?.run)
      const state = visible ? 'matching npm metadata' : pending ? 'upload recorded, awaiting npm' : 'ready to publish'
      console.log(`${artifact.name}@${version}: ${state}`)
    }
    console.log(`Verified ${artifacts.length} sealed archives for v${version} at ${command(root, 'git', ['rev-parse', 'HEAD'])}`)
    if (options.dryRun) return
    if (!options.yes && await confirm({ message: `Resume publication of v${version} using these archives?` }) !== true) return
    await publishPackages(artifacts, version, root, managed)
    if (options.githubRelease) console.log(await createGithubRelease(root, version, 'kysera-dev/kysera'))
  } finally { await unlock?.() }
}

/** Checkpoint the proposed manifests so a failed validation resumes from a clean commit. */
function checkpointCandidate(version: string, releaseFiles: string[]): string {
  assertReleaseHead(ROOT_DIR, version)
  const changed = [
    ...command(ROOT_DIR, 'git', ['diff', '--name-only', '-z']).split('\0'),
    ...command(ROOT_DIR, 'git', ['ls-files', '--others', '--exclude-standard', '-z']).split('\0')
  ].filter(Boolean)
  if (changed.some(file => !releaseFiles.includes(file)) || command(ROOT_DIR, 'git', ['diff', '--cached', '--name-only']))
    throw new Error('Unexpected working tree changes while preparing the release')
  if (changed.length) {
    if (localReleaseCommit(ROOT_DIR, version)) throw new Error('A tagged release changed during preparation')
    command(ROOT_DIR, 'git', ['add', '--', ...changed])
    command(ROOT_DIR, 'git', ['commit', '-m', `chore(release): v${version}`, '--', ...changed])
  }
  return command(ROOT_DIR, 'git', ['rev-parse', 'HEAD'])
}

function tagValidatedCandidate(version: string, commit: string): void {
  if (command(ROOT_DIR, 'git', ['rev-parse', 'HEAD']) !== commit || command(ROOT_DIR, 'git', ['status', '--porcelain']))
    throw new Error('Release source changed during validation. Rerun on the clean candidate commit.')
  assertReleaseHead(ROOT_DIR, version)
  if (!localReleaseCommit(ROOT_DIR, version))
    command(ROOT_DIR, 'git', ['tag', '-a', releaseTag(version), '-m', `Release v${version}`, commit])
  console.log(prism.green(`✅ Verified tag v${version} at ${commit}`))
}

/**
 * Push commits and tags to the remote
 */
async function pushRelease(version: string, options: ReleaseOptions): Promise<boolean> {
  if (options.dryRun) {
    console.log(
      prism.yellow(`[DRY RUN] Would atomically push the current branch and v${version} only`)
    )
    return false
  }

  const shouldPush =
    options.yes
      ? true
      : await confirm({
          message: `Push the current branch and v${version} to origin?`,
          initialValue: true
        })

  if (shouldPush !== true) return false
  pushReleaseRefs(ROOT_DIR, version)
  console.log(prism.green('✅ Pushed release branch and current tag'))
  return true
}

/**
 * Main release flow
 */
async function main(): Promise<void> {
  console.log(prism.bold(prism.cyan('\n🚀 Kysera Monorepo Release\n')))

  const options = parseArgs(process.argv.slice(2))

  if (options.resumeFrom && options.version) {
    await resumePublication(options.resumeFrom, options.version, options)
    return
  }

  if (options.githubOnly) {
    const version = options.version
    if (!version) throw new Error('--github-only requires --version')
    if (!localReleaseCommit(ROOT_DIR, version))
      throw new Error('The selected release tag is missing locally')
    if (options.dryRun) {
      console.log(
        `[DRY RUN] Would verify remote v${version} and create its missing GitHub Release; npm and working files remain untouched`
      )
      return
    }
    if (
      !options.yes &&
      (await confirm({
        message: `Finish GitHub Release v${version} without publishing npm?`,
        initialValue: true
      })) !== true
    )
      return
    console.log(await createGithubRelease(ROOT_DIR, version, 'kysera-dev/kysera'))
    return
  }

  // Handle --list-packages flag
  if (options.listPackages) {
    await listPackages()
    return
  }

  if (!options.version) throw new Error('Missing release version')
  const unlock = options.dryRun ? null : await acquireReleaseLock(ROOT_DIR)
  try {
    // 1. Check git status
    console.log('Registry: https://registry.omnitron.dev/ (restricted)')
    if (options.registryOnly) console.log('Git refs: local tag only')
    console.log(prism.cyan('📋 Checking environment...'))
    checkGitStatus(options)
    console.log(
      prism.green(
        options.dryRun ? '✅ Git state inspected (read-only plan)' : '✅ Git status clean'
      )
    )

    // 2. Get current version and packages
    const currentVersion = await getCurrentVersion()
    const packages = await getAllPackages()

    console.log(prism.gray(`Current version: ${currentVersion}`))
    console.log(prism.gray(`Found ${packages.length} packages`))

    // 3. Check the requested version and tag.
    const newVersion = options.version

    releaseTag(newVersion)
    assertReleaseHead(ROOT_DIR, newVersion)
    await sortByDependencyOrder(packages.filter(pkg => !pkg.private))
    if (!options.dryRun) verifyRemoteTag(ROOT_DIR, newVersion)
    if (semver.eq(newVersion, currentVersion)) {
      // Resume mode: versions were already bumped by a previous run that
      // failed mid-publish. Everything downstream is idempotent (published
      // packages are skipped, existing tag/commit/changelog are kept).
      console.log(
        prism.yellow(`⚠️  Version ${newVersion} matches current — resuming interrupted release`)
      )
    } else if (!semver.gt(newVersion, currentVersion)) {
      throw new Error(
        `Version ${newVersion} must be greater than current ${currentVersion}`
      )
    }

    console.log(prism.bold(prism.green(`\n📦 Releasing version ${newVersion}\n`)))

    // 4. Generate changelog and show it BEFORE mutating anything.
    // On resume the entry already exists — keep it untouched.
    let changelogEntry: string | null = null
    if ((await readExistingChangelog()).includes(`## [${newVersion}]`)) {
      console.log(prism.gray(`📄 CHANGELOG.md already has a ${newVersion} entry — keeping it`))
    } else {
      changelogEntry = await generateChangelog(newVersion, packages)
      console.log(prism.bold(prism.cyan('📄 Changelog preview:\n')))
      console.log(changelogEntry)
    }

    // 5. Update versions + changelog (skipped entirely in dry-run)
    if (options.dryRun) {
      console.log(prism.yellow('[DRY RUN] Skipping version and changelog writes'))
    } else {
      console.log(prism.cyan('📝 Updating package versions...'))

      await updatePackageVersion(ROOT_DIR, newVersion)
      for (const pkg of packages) {
        await updatePackageVersion(pkg.path, newVersion)
        console.log(prism.gray(`  Updated ${pkg.name} to ${newVersion}`))
      }
      console.log(prism.green('✅ Versions updated'))
      pnpm(
        'install',
        semver.eq(newVersion, currentVersion) ? '--frozen-lockfile' : '--no-frozen-lockfile',
        '--ignore-scripts'
      )

      if (changelogEntry) {
        await updateChangelog(changelogEntry)
        console.log(prism.green('✅ Changelog updated'))
      }
    }

    let artifacts: ReleaseArtifact[] = []
    if (options.dryRun) {
      console.log(prism.yellow(`[DRY RUN] Would commit the candidate, validate all archives and tag v${newVersion}`))
    } else {
      const candidate = checkpointCandidate(newVersion, [
        'package.json', 'CHANGELOG.md', 'pnpm-lock.yaml',
        ...packages.map(pkg => path.relative(ROOT_DIR, path.join(pkg.path, 'package.json')))
      ])
      buildPackages()
      await runReleaseTests(ROOT_DIR, newVersion)
      pnpm('run', 'audit:deps')
      artifacts = await prepareArtifacts(packages, newVersion)
      // Detect conflicts throughout the batch before tagging or pushing any refs.
      if (!options.skipPublish) for (const artifact of artifacts) registryArtifactMatches(ROOT_DIR, artifact)
      tagValidatedCandidate(newVersion, candidate)
    }

    // Publish immutable Git refs before npm; a rejected push cannot leave npm ahead.
    const pushed = options.registryOnly ? false : await pushRelease(newVersion, options)
    if (options.registryOnly && !options.dryRun) {
      assertReleaseHead(ROOT_DIR, newVersion)
      if (!localReleaseCommit(ROOT_DIR, newVersion)) throw new Error('Missing local release tag')
    }
    if (options.registryOnly && options.dryRun && !options.skipPublish) {
      console.log('[DRY RUN] Use --skip-publish for preparation and --resume-from for publication')
    } else if (!options.skipPublish) {
      if (!pushed && !options.registryOnly && !options.dryRun)
        throw new Error(
          'Release is prepared locally. Push its branch and tag before publishing npm; resume with the same --version'
        )
      if (options.dryRun) console.log('[DRY RUN] Would pack, verify npm archives and publish missing packages')
      else await publishPackages(artifacts, newVersion)
    }
    if (options.githubRelease && pushed)
      console.log(await createGithubRelease(ROOT_DIR, newVersion, 'kysera-dev/kysera'))

    // 11. Success!
    console.log(
      prism.bold(
        prism.green(
          options.dryRun
            ? '\nDry run completed; no release actions executed.\n'
            : pushed
              ? '\nRelease packages and Git refs completed.\n'
              : '\nLocal release prepared; remote Git push remains pending.\n'
        )
      )
    )
    if (!options.dryRun) {
      console.log(
        `npm: ${options.skipPublish ? 'skipped by request' : 'published or already present'}`
      )
      console.log(`Git refs: ${options.registryOnly ? 'local tag only' : pushed ? 'pushed' : 'pending'}`)
      if (!options.registryOnly && (!options.githubRelease || !pushed))
        console.log(
          `Preview GitHub completion: pnpm exec xec release ${newVersion} --github-only`
        )
    }
  } catch (error) {
    console.error(prism.red('\n❌ Release failed:'))
    console.error(errorMessage(error))
    process.exitCode = 1
  } finally { await unlock?.() }
}

// Importing planning helpers for tests must never start a release.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((error: unknown) => {
    console.error(prism.red('Fatal error:'), errorMessage(error))
    process.exit(1)
  })
