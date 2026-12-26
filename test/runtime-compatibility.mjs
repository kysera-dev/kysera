// One behavioral contract for all supported JavaScript runtimes.
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'

const packages = readdirSync(new URL('../packages/', import.meta.url), { withFileTypes: true })
  .filter(
    entry => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules'
  )
  .map(entry => entry.name)
  .sort()

assert.ok(packages.includes('core') && packages.includes('rls'))
for (const name of packages) {
  const exports = await import(`../packages/${name}/dist/index.js`)
  assert.ok(Object.keys(exports).length, `Empty exports for @kysera/${name}`)
}

const { signCursor, verifyCursor } = await import('../packages/core/dist/cursor-crypto.js')
const secret = 'runtime-test-secret-for-local-checks-only'
const cursor = 'eyJpZCI6MTAwfQ=='
assert.equal(verifyCursor(signCursor(cursor, secret), secret), cursor)

const { rlsContext } = await import('../packages/rls/dist/index.js')
const original = rlsContext.getContextOrNull()
await Promise.all(
  [1, 2].map(async userId => {
    const auth = { userId, tenantId: userId, roles: ['user'], isSystem: false }
    await rlsContext.runAsync({ auth, timestamp: new Date() }, async () => {
      await Promise.resolve()
      assert.equal(rlsContext.getContextOrNull()?.auth.userId, userId)
    })
  })
)
assert.equal(rlsContext.getContextOrNull(), original)
console.log(`Checked ${packages.length} packages, cursor round trip and concurrent RLS contexts`)

if (typeof globalThis.Bun !== 'undefined') {
  const { DatabaseError } = await import('../packages/core/dist/index.js')
  const start = performance.now()
  for (let i = 0; i < 100000; i++) new DatabaseError('test', 'TEST_CODE')
  console.log(`Created 100,000 errors in ${(performance.now() - start).toFixed(2)} ms`)
}
