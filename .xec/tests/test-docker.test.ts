import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getExecutionSignal, within } from '@xec-sh/core'
import type { ReleaseCommand } from '@xec-sh/ops/release'
import { testDocker } from '../commands/test-docker.ts'

const source = {
  DOCKER_HOST: 'unix:///run/test.sock',
  POSTGRES_HOST: 'production.invalid',
  MYSQL_PASSWORD: 'do-not-inherit',
  TEST_MSSQL: 'true'
}

test('Docker tests use isolated endpoints and one project for each run', async () => {
  const projects = new Set<string>()
  for (const mssql of [false, true]) {
    let project = ''
    const calls: string[] = []
    const run: ReleaseCommand = async (_cwd, executable, args, options) => {
      assert.equal(options?.envMode, 'replace')
      assert.ok(options.timeoutMs && options.timeoutMs > 0)
      const env = options.env!
      assert.equal(env['MYSQL_PASSWORD'], undefined)
      if (executable === 'pnpm') {
        calls.push('suite')
        assert.deepEqual(args, ['run', 'test:multi-db'])
        assert.equal(env['DOCKER_HOST'], undefined)
        assert.equal(env['POSTGRES_HOST'], '127.0.0.1')
        assert.equal(env['POSTGRES_PORT'], '15432')
        assert.equal(env['MYSQL_PORT'], '13306')
        assert.equal(env['TEST_MSSQL'], String(mssql))
        assert.equal(env['MSSQL_PORT'], mssql ? '11433' : undefined)
        return ''
      }
      assert.equal(executable, 'docker')
      assert.equal(env['DOCKER_HOST'], source.DOCKER_HOST)
      assert.equal(env['KYSERA_POSTGRES_PORT'], '')
      assert.equal(env['KYSERA_MYSQL_PORT'], '')
      assert.equal(args[0], 'compose')
      const name = args[args.indexOf('-p') + 1]!
      const action = args[args.indexOf('-p') + 2]!
      calls.push(action)
      if (action === 'up') {
        assert.ok(args.includes('--wait'))
        assert.equal(args.includes('mssql'), mssql)
        assert.match(name, /^kysera-test-[0-9a-f-]{36}$/)
        projects.add(name)
        project = name
      }
      assert.equal(name, project)
      if (action === 'port') return '127.0.0.1:1' + args.at(-1)!
      if (action === 'down') assert.ok(args.includes('--volumes'))
      return ''
    }
    await testDocker({ mssql }, run, source)
    assert.deepEqual(calls, ['up', 'port', 'port', ...(mssql ? ['port'] : []), 'suite', 'down'])
  }
  assert.equal(projects.size, 2)
})

test('a remote context or unavailable Docker cannot fall back to another database', async () => {
  const calls: string[] = []
  const run: ReleaseCommand = async (_cwd, executable, args) => {
    calls.push([executable, ...args.slice(0, 2)].join(' '))
    return 'ssh://remote.invalid'
  }
  await assert.rejects(testDocker({}, run, {}), /local Docker socket/)
  assert.deepEqual(calls, ['docker context inspect'])
  await assert.rejects(
    testDocker(
      {},
      async () => {
        throw new Error('Docker unavailable')
      },
      {}
    ),
    /Docker unavailable/
  )
})

test('failed startup and untrusted port bindings only clean up the selected project', async () => {
  for (const failure of ['startup', '0.0.0.0:5432', '127.0.0.1:65536', '127.0.0.1:0']) {
    let stopped = 0
    const run: ReleaseCommand = async (_cwd, executable, args) => {
      assert.equal(executable, 'docker')
      if (args.includes('up') && failure === 'startup') throw new Error('startup failed')
      if (args.includes('down')) stopped++
      return failure
    }
    await assert.rejects(testDocker({}, run, source), /startup failed|loopback binding/)
    assert.equal(stopped, 1)
  }
})

test('cleanup escapes cancellation and retains both failures', async () => {
  const controller = new AbortController()
  const run: ReleaseCommand = async (_cwd, executable, args) => {
    if (executable === 'pnpm') {
      controller.abort()
      getExecutionSignal()?.throwIfAborted()
    }
    if (args.includes('down')) {
      assert.equal(getExecutionSignal(), undefined)
      throw new Error('Lost cleanup response')
    }
    return '127.0.0.1:1' + args.at(-1)!
  }
  await assert.rejects(
    within({ signal: controller.signal }, () => testDocker({}, run, source)),
    (error: unknown) => {
      assert.ok(error instanceof AggregateError)
      assert.equal(error.errors.length, 2)
      assert.equal(error.errors[0].name, 'AbortError')
      assert.match(error.errors[1].message, /cleanup is unconfirmed/)
      return true
    }
  )
})
