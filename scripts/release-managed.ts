import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { lstat, readFile, realpath } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir, userInfo } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { archiveIntegrity, npmRegistry, type ManagedRegistry, type ReleaseArtifact } from './release-artifacts.js'
import { command, localReleaseCommit, registryErrorCode } from './release-safety.js'

const role = 'publisher'
const scope = '--@kysera:registry=' + npmRegistry
const sessionPattern = /^[A-Za-z0-9._~+/=-]{24,8192}$/

interface ControllerClient {
  service(name: 'OmnitronSecrets'): Promise<{
    get(options: { key: 'OMNITRON_REGISTRY_PUBLISHER' }): Promise<{ value?: unknown }>
  }>
  disconnect(): Promise<void>
}

async function owned(file: string, directory = false): Promise<void> {
  const stat = await lstat(file)
  if ((directory ? !stat.isDirectory() : !stat.isFile()) || stat.uid !== process.getuid?.() ||
      (stat.mode & 0o022) || await realpath(file) !== file)
    throw new Error('Unsafe installed controller path')
}

// Use the installed launcher's read-only selection and the same admitted client
// as Omnitron. The secret CLI can fall back to files when its daemon is offline.
async function controllerPassword(): Promise<string> {
  const user = userInfo().homedir
  const home = join(user, '.omnitron')
  const socket = join(home, 'daemon.sock')
  const runtime = join(home, 'runtime')
  const launcher = join(runtime, 'bin/omnitron')
  if ((process.env['OMNITRON_HOME'] !== undefined && process.env['OMNITRON_HOME'] !== home) ||
      (process.env['OMNITRON_SOCKET'] !== undefined && process.env['OMNITRON_SOCKET'] !== socket))
    throw new Error('Unexpected controller endpoint')
  await owned(home, true)
  await owned(launcher)
  const selection = JSON.parse(command(user, launcher, ['--json', 'backend', 'installation'], {
    HOME: user, OMNITRON_HOME: home, PATH: '/usr/bin:/bin'
  })) as { ok?: boolean; data?: { directory?: string; activation?: unknown; selection?: { current?: unknown } } }
  const id = selection.data?.selection?.current
  if (selection.ok !== true || selection.data?.directory !== runtime || selection.data.activation !== null ||
      typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id))
    throw new Error('No stable controller selection')
  const release = join(runtime, 'releases', id)
  const dist = join(release, 'packages/0/dist')
  const verifier = join(dist, 'shared/runtime-artifact.js')
  const selector = join(dist, 'daemon/runtime-installation.js')
  const entry = join(dist, 'daemon/daemon-client.js')
  await owned(release, true)
  for (const file of [verifier, selector, entry]) await owned(file)
  const { verifyRuntimeArtifact } = await import(pathToFileURL(verifier).href) as {
    verifyRuntimeArtifact: (root: string, hash: string) => Promise<{ sha256: string }>
  }
  const manifest = await verifyRuntimeArtifact(release, id)
  if (manifest.sha256 !== id) throw new Error('Controller hash mismatch')
  const { selectedControlClient } = await import(pathToFileURL(selector).href) as {
    selectedControlClient: (home: string, purpose: 'control') => Promise<{
      runtimeHash: string; cliEntry: string; execPath: string
    } | null>
  }
  const { createDaemonClient } = await import(pathToFileURL(entry).href) as {
    createDaemonClient: (socket: string, requestTimeout: number, connectTimeout: number) => ControllerClient
  }
  const selected = await selectedControlClient(home, 'control')
  if (selected?.runtimeHash !== id || selected.execPath !== join(release, 'node') ||
      selected.cliEntry !== join(dist, 'cli/omnitron.js'))
    throw new Error('Controller selection changed')
  const endpoint = await lstat(socket)
  if (!endpoint.isSocket() || endpoint.uid !== process.getuid?.()) throw new Error('Invalid controller socket')
  const client: ControllerClient = createDaemonClient(socket, 120_000, 30_000)
  try {
    const secrets = await client.service('OmnitronSecrets')
    const { value } = await secrets.get({ key: 'OMNITRON_REGISTRY_PUBLISHER' })
    if (typeof value !== 'string' || !value.trim() || /[\r\n]/.test(value)) throw new Error('Missing account')
    return value
  } finally {
    await client.disconnect()
  }
}

async function publisherSession(cli: string): Promise<string> {
  const require = createRequire(cli)
  const profile = require.resolve('npm-profile')
  if (!profile.startsWith(join(dirname(dirname(cli)), 'node_modules/npm-profile') + '/'))
    throw new Error('Use the registry client bundled with npm')
  const { loginCouch } = require(profile) as {
    loginCouch: (account: string, password: string, options: Record<string, unknown>) => Promise<{ token?: unknown }>
  }
  const result = await loginCouch(role, await controllerPassword(), {
    registry: npmRegistry, cache: false, retry: { retries: 0 }, timeout: 30_000, redirect: 'error'
  })
  const token = result.token
  if (typeof token !== 'string' || !sessionPattern.test(token)) throw new Error('Invalid session')
  const response = await fetch(npmRegistry + '-/whoami', {
    headers: { authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(16_000)
  })
  const identity: unknown = response.ok && await response.json()
  if (!identity || typeof identity !== 'object' || !('username' in identity) || identity.username !== role)
    throw new Error('Unexpected registry account')
  return token
}

async function sealedBytes(artifact: ReleaseArtifact): Promise<Buffer> {
  const bytes = await readFile(artifact.file)
  if (archiveIntegrity(bytes) !== artifact.integrity) throw new Error('Modified release archive')
  // Check what npm will actually publish, including options carried inside the tarball.
  const manifest = JSON.parse(execFileSync('/usr/bin/tar', ['-xOf', '-', 'package/package.json'], {
    input: bytes, env: {}, encoding: 'utf8', timeout: 15_000, stdio: ['pipe', 'pipe', 'pipe']
  })) as { name?: unknown; version?: unknown; private?: unknown; publishConfig?: Record<string, unknown> }
  const config = manifest.publishConfig
  if (manifest.name !== artifact.name || manifest.version !== artifact.version || manifest.private ||
      config?.['access'] !== 'restricted' || config['registry'] !== npmRegistry ||
      Object.keys(config).length !== 2)
    throw new Error('Unexpected package identity or publish target')
  return bytes
}

interface Driver {
  run: typeof command
  acquire: () => Promise<string>
  cli: string
}

async function installedNpm(): Promise<Driver> {
  if (process.env['GITHUB_ACTIONS'] || process.env['CI'] ||
      process.env['NODE_TLS_REJECT_UNAUTHORIZED'] === '0' || process.platform === 'win32')
    throw new Error('Managed publication requires a local operator and TLS verification')
  const cli = await realpath(join(dirname(process.execPath), 'npm'))
  if (cli !== join(dirname(dirname(cli)), 'bin/npm-cli.js')) throw new Error('Expected npm beside Node')
  return { run: command, cli, acquire: () => publisherSession(cli) }
}

// No project, user or global .npmrc, no inherited credentials, no shell. Each
// command gets an empty HOME, including reads made after a successful upload.
function isolatedNpm(driver: Driver, args: string[], upload?: { token: string; bytes: Buffer }): string {
  const directory = mkdtempSync(join(tmpdir(), 'kysera-npm-'))
  const config = join(directory, 'registry.ini')
  try {
    const env = {
      HOME: directory, TMPDIR: directory,
      npm_config_globalconfig: join(directory, 'global.ini'),
      npm_config_userconfig: config, NPM_CONFIG_USERCONFIG: config,
      npm_config_ignore_scripts: 'true', npm_config_logs_max: '0', npm_config_fetch_retries: '0'
    }
    if (upload) {
      const file = join(directory, 'sealed.tgz')
      writeFileSync(file, upload.bytes, { flag: 'wx', mode: 0o400 })
      writeFileSync(config, 'registry=' + npmRegistry + '\n//registry.omnitron.dev/:_authToken=' + upload.token + '\n',
        { flag: 'wx', mode: 0o600 })
      args = ['publish', file, '--json', '--access', 'restricted', '--ignore-scripts', '--tag', 'latest',
        '--registry', npmRegistry, scope]
    }
    return driver.run(directory, process.execPath, [driver.cli, ...args], env)
  } finally {
    rmSync(directory, { force: true, recursive: true })
  }
}

/** Bind the operator to this stable batch. Validation and preview never acquire a session. */
export async function createManagedRegistry(
  root: string, version: string, artifacts: ReleaseArtifact[], driver?: Driver
): Promise<ManagedRegistry> {
  const commit = artifacts[0]?.commit
  if (!commit || !/^[a-f0-9]{40,64}$/.test(commit) || !/^\d+\.\d+\.\d+$/.test(version))
    throw new Error('Invalid managed release')
  const sealed = new Map<string, ReleaseArtifact>()
  for (const artifact of artifacts) {
    const file = join(root, '.release-artifacts', version, commit, artifact.name.slice('@kysera/'.length) + '.tgz')
    if (!/^@kysera\/[a-z0-9][a-z0-9-]*$/.test(artifact.name) || sealed.has(artifact.name) ||
        artifact.commit !== commit || artifact.version !== version || artifact.file !== file || await realpath(file) !== file)
      throw new Error('Unbound managed release archive')
    await sealedBytes(artifact)
    sealed.set(artifact.name, { ...artifact })
  }
  const npm = driver ?? await installedNpm()
  function assertTag(): void {
    if (driver) return
    if (root !== dirname(dirname(fileURLToPath(import.meta.url))) || localReleaseCommit(root, version) !== commit ||
        command(root, 'git', ['rev-parse', 'HEAD']) !== commit || command(root, 'git', ['status', '--porcelain']))
      throw new Error('Managed release checkout or tag changed')
  }
  // Only the read shapes emitted by registryArtifactMatches, checkDownload and channelVersion.
  function admittedRead(args: string[]): boolean {
    const [action, target] = args
    if (!target || args.at(-3) !== '--registry' || args.at(-2) !== npmRegistry || args.at(-1) !== scope)
      return false
    const name = target.slice(0, target.lastIndexOf('@'))
    if (!sealed.has(name)) return false
    if (action === 'pack' && (!args[6] || dirname(args[6]) !== tmpdir() ||
        !args[6].startsWith(join(tmpdir(), 'kysera-registry-check-')))) return false
    const expected = action === 'pack'
      ? ['pack', name + '@' + version, '--ignore-scripts', '--json', '--prefer-online',
          '--pack-destination', args[6], '--cache', join(args[6] ?? '', 'cache')]
      : target === name + '@latest'
        ? ['view', target, 'dist-tags', '--json', '--prefer-online']
        : ['view', name + '@' + version, '--json', '--prefer-online']
    return args.length === expected.length + 3 && expected.every((arg, i) => arg === args[i])
  }
  let session: Promise<string> | undefined
  return {
    run(cwd, executable, args, env) {
      if (cwd !== root || executable !== 'npm' || env || !admittedRead(args))
        throw new Error('Unexpected registry read')
      return isolatedNpm(npm, args)
    },
    async upload(artifact) {
      const original = sealed.get(artifact.name)
      if (original?.file !== artifact.file || artifact.commit !== commit ||
          artifact.version !== version || artifact.integrity !== original.integrity)
        throw new Error('Unbound managed upload')
      await sealedBytes(original)
      assertTag()
      let token: string
      try {
        token = await (session ??= npm.acquire())
        if (typeof token !== 'string' || !sessionPattern.test(token)) throw new Error('Invalid session')
      } catch {
        throw new Error('Managed publisher session unavailable')
      }
      const bytes = await sealedBytes(original)
      assertTag()
      try {
        isolatedNpm(npm, [], { token, bytes })
      } catch (error) {
        // Forward only conflict codes needed by the existing receipt reconciliation.
        const code = registryErrorCode(error)
        const failure = new Error('Managed registry publication failed')
        if (code === 'E409' || code === 'EPUBLISHCONFLICT')
          throw Object.assign(failure, { stdout: JSON.stringify({ error: { code } }) })
        throw failure
      }
    }
  }
}
