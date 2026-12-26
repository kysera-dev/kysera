import { createPublicKey } from 'node:crypto'
import type { PoolOptions, SslOptions } from 'mysql2'
import type { DatabaseConfig } from './schema.js'

interface Transport {
  ssl?: boolean | Record<string, unknown>
  serverPublicKey?: string
  allowPublicKeyRetrieval?: boolean
}

/** Keep trust settings independent of credentials and endpoint overrides. */
export function mysqlTransport(config: Transport & { connection?: string | Transport }): {
  ssl?: SslOptions
  serverPublicKey?: string
} {
  const nested = typeof config.connection === 'object' ? config.connection : undefined
  if (config.allowPublicKeyRetrieval || nested?.allowPublicKeyRetrieval) {
    throw new Error(
      'MySQL requires verified TLS or a trusted serverPublicKey for full authentication'
    )
  }
  const serverPublicKey = nested?.serverPublicKey ?? config.serverPublicKey
  if (serverPublicKey !== undefined) {
    try {
      if (
        typeof serverPublicKey !== 'string' ||
        !/^-----BEGIN (?:RSA )?PUBLIC KEY-----/.test(serverPublicKey.trim()) ||
        createPublicKey(serverPublicKey).asymmetricKeyType !== 'rsa'
      ) {
        throw new Error()
      }
    } catch {
      throw new Error('MySQL serverPublicKey must contain a trusted RSA public key in PEM format')
    }
  }

  const ssl = nested?.ssl ?? config.ssl
  if (nested?.ssl === false && config.ssl) {
    throw new Error('MySQL connection cannot disable configured TLS')
  }
  const result = serverPublicKey === undefined ? {} : { serverPublicKey }
  if (!ssl) return result
  const options = {
    ...(typeof config.ssl === 'object' ? config.ssl : {}),
    ...(typeof nested?.ssl === 'object' ? nested.ssl : {})
  }
  if (options.rejectUnauthorized === false || options.verifyIdentity === false) {
    throw new Error('MySQL TLS requires certificate and hostname verification')
  }
  return { ...result, ssl: { ...options, rejectUnauthorized: true, verifyIdentity: true } }
}

/** Normalize all CLI input forms without forwarding arbitrary driver options. */
export function parseMysqlConnection(
  config: DatabaseConfig
): Omit<PoolOptions, 'ssl' | 'serverPublicKey'> & ReturnType<typeof mysqlTransport> {
  const transport = mysqlTransport(config)
  const source = typeof config.connection === 'object' ? config.connection : config
  let { host, port, database, user, password } = source
  if (typeof config.connection === 'string') {
    let url: URL
    try {
      url = new URL(config.connection)
      host = url.hostname.replace(/^\[|\]$/g, '')
      port = url.port ? Number(url.port) : 3306
      database = decodeURIComponent(url.pathname.slice(1))
      user = decodeURIComponent(url.username)
      password = decodeURIComponent(url.password)
    } catch {
      // Native URL errors can include a connection string and password.
      throw new Error('Invalid MySQL URL')
    }
    if (!['mysql:', 'mysql2:'].includes(url.protocol) || !url.hostname || url.hash) {
      throw new Error('Expected a MySQL URL with a host and percent-encoded credentials')
    }
    for (const name of url.searchParams.keys()) {
      if (/^(?:ssl|tls|allowPublicKeyRetrieval|serverPublicKey)/i.test(name)) {
        if (
          name !== 'ssl' ||
          url.searchParams.getAll(name).length !== 1 ||
          url.searchParams.get(name) !== 'true'
        ) {
          throw new Error('Use ssl=true in MySQL URLs and configure trust options separately')
        }
        transport.ssl ??= { rejectUnauthorized: true, verifyIdentity: true }
      }
    }
  }
  return {
    host: host ?? 'localhost',
    port: port ?? 3306,
    database,
    user,
    password,
    ...transport,
    waitForConnections: true,
    connectionLimit: config.pool?.max ?? 10,
    queueLimit: 0
  }
}
