// Check complete examples directly against the source packages without writing a build.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import ts from 'typescript'
import semver from 'semver'

const cwd = path.resolve(import.meta.dirname, '..')
const read = (f: string): string => fs.readFileSync(path.join(cwd, f), 'utf8')
const blocks = (f: string, section = ''): string[] => {
  const all = read(f)
  assert.ok(all.includes(section), f + ' missing ' + section)
  const sources = [
    ...all.slice(all.indexOf(section)).matchAll(/```typescript\r?\n([\s\S]*?)```/g)
  ].map(m => m[1] ?? '')
  assert.ok(sources.length, f + ' missing a TypeScript block under ' + section)
  return sources
}
const [root, tx] = blocks('README.md'),
  [, plugin, usage] = blocks('docs/PLUGIN_AUTHORING_GUIDE.md')
assert.ok(
  root &&
    tx &&
    plugin &&
    usage &&
    root.includes('} finally {') &&
    usage.includes("import { observeTable } from '../src/plugin.js'")
)
const sample = (file: string, section: string): string => {
  const [body] = blocks(file, section)
  assert.ok(body, file + ' missing example under ' + section)
  return body
}
const samples: Record<string, string> = {
  root: root.replace('} finally {', tx + '\n} finally {'),
  start: blocks('docs/GETTING_STARTED.md').join('\n'),
  plugin:
    plugin +
    '\n' +
    usage.replace(
      "import { observeTable } from '../src/plugin.js'",
      "import type { Kysely } from 'kysely'\ninterface Database {users:{id: number, name: string, email: string}}\ndeclare const db: Kysely<Database>"
    ),
  metrics: read('packages/core/examples/metrics-usage.ts'),
  cli: sample('apps/cli/README.md', '### TypeScript Configuration')
}
const packages = [
  'audit',
  'core',
  'dal',
  'debug',
  'dialects',
  'executor',
  'infra',
  'migrations',
  'repository',
  'rls',
  'soft-delete',
  'testing',
  'timestamps'
]
for (const p of packages) {
  const file = 'packages/' + p + '/README.md',
    quick = blocks(file, 'Quick Start')
  assert.ok(quick[0])
  const first = p === 'rls' ? quick.slice(0, 3).join('\n') : quick[0]
  samples[p] = first
  if (p === 'repository')
    samples['repoPlugin'] =
      sample(file, '### Using Plugins') + '\n' + sample(file, '## CQRS-lite Pattern')
  if (p === 'infra') samples[p] = first + '\n' + sample(file, '### Retrying a transaction')
  if (p === 'audit')
    samples[p] =
      first +
      '\n' +
      blocks(file, '### Complete Transaction Example').slice(0, 2).join('\n') +
      '\n' +
      sample(file, '### Extended Repository Methods')
  if (p === 'executor') samples[p] = first + '\n' + sample(file, '### Transaction builders')
}
assert.equal(Object.keys(samples).length, packages.length + 6)
for (const [k, v] of Object.entries(samples)) assert.ok(v && !/^undefined$/m.test(v), k)
const options: ts.CompilerOptions = {
  noEmit: true,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  module: ts.ModuleKind.ESNext,
  strict: true,
  skipLibCheck: true,
  types: ['node'],
  target: ts.ScriptTarget.ESNext,
  paths: {
    '@kysera/*': [cwd + '/packages/*/src/index.ts'],
    '@kysera/cli': [cwd + '/apps/cli/src/api.ts'],
    zod: [cwd + '/packages/repository/node_modules/zod'],
    vitest: [cwd + '/packages/repository/node_modules/vitest']
  }
}
const host = ts.createCompilerHost(options),
  original = host.readFile.bind(host),
  exists = host.fileExists.bind(host)
const files = Object.fromEntries(
  Object.entries(samples).map(([name, code]) => [path.join(cwd, '.readme-' + name + '.ts'), code])
)
host.readFile = f => files[f] ?? original(f)
host.fileExists = f => Object.hasOwn(files, f) || exists(f)
const prog = ts.createProgram(Object.keys(files), options, host)
const deps = prog
  .getSourceFiles()
  .map(f => (Object.hasOwn(files, f.fileName) ? null : fs.realpathSync.native(f.fileName)))
  .filter((p): p is string => p !== null)
// Pnpm may symlink dependencies. Check the real path, not just a matching package name.
const kysely = fs.realpathSync(path.join(cwd, 'node_modules/kysely')) + path.sep
assert.ok(
  deps.some(file => file.startsWith(kysely)),
  'Missing workspace Kysely types'
)
assert.ok(
  !deps.some(
    file =>
      file.includes(path.join('node_modules', 'kysely') + path.sep) && !file.startsWith(kysely)
  ),
  'Mixed Kysely declarations'
)
for (const p of packages) assert.ok(deps.includes(path.join(cwd, 'packages', p, 'src/index.ts')), p)
assert.ok(deps.includes(path.join(cwd, 'apps/cli/src/api.ts')))
const { version } = JSON.parse(read('node_modules/kysely/package.json')) as { version: string }
const { devDependencies } = JSON.parse(read('package.json')) as {
  devDependencies: { kysely: string }
}
assert.ok(
  semver.satisfies(version, devDependencies.kysely),
  `Installed Kysely ${version} does not match ${devDependencies.kysely}`
)
console.log('TypeScript', ts.version, 'Kysely', version)
let passed = 0
for (const name of Object.keys(files)) {
  const f = prog.getSourceFile(name)
  assert.ok(f, name)
  const diagnostics = [...prog.getSyntacticDiagnostics(f), ...prog.getSemanticDiagnostics(f)]
  if (!diagnostics.length) passed++
  for (const d of diagnostics)
    console.error(
      path.basename(name),
      f.getLineAndCharacterOfPosition(d.start ?? 0).line + 1,
      ts.flattenDiagnosticMessageText(d.messageText, ' ')
    )
}
console.log(String(passed) + '/' + String(Object.keys(files).length), Object.keys(samples))
if (passed !== Object.keys(samples).length) process.exitCode = 1
