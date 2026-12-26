import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { createPool } from 'mysql2'
import { DatabaseConfigSchema } from '@/config/schema.js'
import { createDatabaseConnection } from '@/utils/database.js'

vi.mock('mysql2', () => ({
  createPool: vi.fn(() => ({ end: (done: () => void) => done() }))
}))

const address = {
  host: 'db.example.org',
  port: 3307,
  user: 'user',
  password: 'password',
  database: 'app'
}
const tls = { rejectUnauthorized: true, verifyIdentity: true }

describe('MySQL CLI transport', () => {
  it.each(['direct', 'command'])(
    'decodes credentials once and retains TLS in the %s entry point',
    async entry => {
      const config = DatabaseConfigSchema.parse({
        dialect: 'mysql',
        connection: 'mysql2://a%40b:pa%23ss%3A%2F%2525+%40@[::1]:3307/my%20app?ssl=true',
        ssl: { ca: 'trusted CA' },
        pool: { max: 6 }
      })
      await createDatabaseConnection(entry === 'direct' ? config : { config })
      expect(createPool).toHaveBeenCalledExactlyOnceWith({
        host: '::1',
        port: 3307,
        database: 'my app',
        user: 'a@b',
        password: 'pa#ss:/%25+@',
        ssl: { ...tls, ca: 'trusted CA' },
        connectionLimit: 6,
        waitForConnections: true,
        queueLimit: 0
      })
    }
  )

  it.each([
    { ...address, ssl: true },
    { connection: { ...address, ssl: true } },
    { connection: 'mysql://user@db.example.org/app?ssl=true' }
  ])('enables certificate and hostname checks for every input form', async database => {
    const config = DatabaseConfigSchema.parse({ dialect: 'mysql', ...database })
    await createDatabaseConnection({ config })
    expect(createPool).toHaveBeenCalledWith(expect.objectContaining({ ssl: tls }))
  })

  it('retains a trusted PEM key without enabling public key retrieval', async () => {
    const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const serverPublicKey = publicKey.export({ format: 'pem', type: 'spki' })
    for (const input of [
      { ...address, serverPublicKey },
      { connection: { ...address, serverPublicKey } }
    ]) {
      const config = DatabaseConfigSchema.parse({ dialect: 'mysql', ...input })
      await createDatabaseConnection({ config })
      expect(createPool).toHaveBeenLastCalledWith(expect.objectContaining({ serverPublicKey }))
      expect(vi.mocked(createPool).mock.lastCall?.[0]).not.toHaveProperty('allowPublicKeyRetrieval')
    }
  })

  it.each([
    { ssl: { rejectUnauthorized: false } },
    { ssl: { verifyIdentity: false } },
    { connection: { ...address, ssl: false }, ssl: true },
    { serverPublicKey: 'untrusted.pem' },
    { allowPublicKeyRetrieval: true },
    { connection: 'mysql://u:private@db.example.org/app?allowPublicKeyRetrieval=true' },
    { connection: 'mysql://u:private@db.example.org/app?ssl=false' },
    { connection: 'mysql://u:private@db.example.org/app?ssl=true&ssl=false' },
    { connection: 'mysql://u:private%GG@db.example.org/app' },
    { connection: 'mysql://u:private@invalid:abc/app' }
  ])('refuses unsafe values before opening a pool', async values => {
    const input = { ...address, dialect: 'mysql' as const, debug: false, ...values }
    expect(DatabaseConfigSchema.safeParse(input).success).toBe(false)
    await expect(createDatabaseConnection({ config: input })).rejects.toThrow(/MySQL/)
    await expect(createDatabaseConnection({ config: input })).rejects.not.toThrow('private')
    expect(createPool).not.toHaveBeenCalled()
  })
})
