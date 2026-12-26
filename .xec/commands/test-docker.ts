import type { Command } from 'commander'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { withoutCancellation } from '@xec-sh/core'
import { releaseCommand, type ReleaseCommand } from '@xec-sh/ops/release'
import { verificationEnvironment } from '../lib/verify.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))
const ports = { postgres: 5432, mysql: 3306, mssql: 1433 }
type Service = keyof typeof ports

interface DockerOptions {
  mssql?: boolean
  dryRun?: boolean
}

async function dockerEnvironment(
  source: NodeJS.ProcessEnv,
  run: ReleaseCommand
): Promise<Record<string, string>> {
  // Pin one local endpoint for both startup and cleanup, even if the active
  // context changes during the test. Never inherit database credentials.
  const dockerEnv: Record<string, string> = {
    ...verificationEnvironment(source),
    COMPOSE_DISABLE_ENV_FILE: '1'
  }
  for (const name of ['DOCKER_CONFIG', 'XDG_RUNTIME_DIR']) {
    const value = source[name]
    if (value) dockerEnv[name] = value
  }
  const context = source['DOCKER_CONTEXT']
  const endpoint =
    (context ? undefined : source['DOCKER_HOST']) ??
    (await run(
      root,
      'docker',
      [
        'context',
        'inspect',
        '--format',
        '{{.Endpoints.docker.Host}}',
        ...(context ? ['--', context] : [])
      ],
      { env: dockerEnv, envMode: 'replace', timeoutMs: 30_000 }
    ))
  if (!/^(?:unix|npipe):\/\/\/[^\r\n]+$/.test(endpoint))
    throw new Error('Docker tests require a local Docker socket')
  dockerEnv['DOCKER_HOST'] = endpoint
  return dockerEnv
}

export async function testDocker(
  options: DockerOptions,
  run: ReleaseCommand = releaseCommand,
  source: NodeJS.ProcessEnv = process.env
): Promise<void> {
  const services: Service[] = ['postgres', 'mysql']
  if (options.mssql) services.push('mssql')
  const project = `kysera-test-${randomUUID()}`
  const compose = ['compose', '-f', 'docker-compose.test.yml', '-p', project]
  const up = [...compose, 'up', '--detach', '--wait', '--wait-timeout', '240', ...services]
  const down = [...compose, 'down', '--volumes', '--timeout', '30']
  const tests = ['run', 'test:multi-db']
  if (options.dryRun) {
    process.stdout.write(JSON.stringify({ project, services, up, tests, down }, null, 2) + '\n')
    return
  }

  const env = verificationEnvironment(source)
  const dockerEnv = await dockerEnvironment(source, run)
  // An explicitly empty published port asks Compose for a free loopback port.
  for (const service of services) dockerEnv[`KYSERA_${service.toUpperCase()}_PORT`] = ''
  const docker = { env: dockerEnv, envMode: 'replace' } as const
  const failures: unknown[] = []
  process.stdout.write(`Starting disposable Compose project ${project}\n`)
  try {
    await run(root, 'docker', up, { ...docker, timeoutMs: 600_000 })
    env['TEST_MSSQL'] = 'false'
    for (const service of services) {
      const binding = await run(
        root,
        'docker',
        [...compose, 'port', service, String(ports[service])],
        { ...docker, timeoutMs: 30_000 }
      )
      const port = /^127\.0\.0\.1:([1-9]\d{0,4})$/.exec(binding)?.[1]
      if (!port || Number(port) > 65535) throw new Error(`Invalid ${service} loopback binding`)
      const name = service.toUpperCase()
      env[`TEST_${name}`] = 'true'
      env[`${name}_HOST`] = '127.0.0.1'
      env[`${name}_PORT`] = port
    }
    await run(root, 'pnpm', tests, {
      env,
      envMode: 'replace',
      timeoutMs: 30 * 60_000,
      onEvent: event => {
        if (event.type === 'command-output') process[event.stream].write(event.text)
      }
    })
  } catch (error) {
    failures.push(error)
  } finally {
    try {
      await withoutCancellation(() => run(root, 'docker', down, { ...docker, timeoutMs: 120_000 }))
    } catch (error) {
      failures.push(new Error(`Compose cleanup is unconfirmed for ${project}`, { cause: error }))
    }
  }
  if (failures.length === 1) throw failures[0]
  if (failures.length) throw new AggregateError(failures, `Tests and cleanup failed for ${project}`)
}

export function command(program: Command): void {
  program
    .command('test-docker')
    .description('Run the serialized database tests with disposable PostgreSQL and MySQL')
    .option('--mssql', 'Also run the experimental SQL Server tests')
    .option('--dry-run', 'Print the local plan without contacting Docker')
    .allowExcessArguments(false)
    .action(async (options: DockerOptions) => {
      await testDocker(options)
    })
}
