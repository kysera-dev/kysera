/**
 * Connection URL utilities
 */

import type { Dialect, ConnectionConfig } from './types.js'
import { getAdapter } from './factory.js'

/**
 * Parse database connection URL into ConnectionConfig
 *
 * @example
 * const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb?ssl=true');
 * // { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ssl: true }
 */
export function parseConnectionUrl(url: string): ConnectionConfig {
  const parsed = new URL(url)

  return {
    host: parsed.hostname,
    port: parsed.port ? parseInt(parsed.port) : undefined,
    database: decodeURIComponent(parsed.pathname.slice(1)),
    user: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    ssl:
      parsed.searchParams.get('ssl') === 'true' || parsed.searchParams.get('sslmode') === 'require'
  }
}

/**
 * Build connection URL from config
 *
 * @example
 * const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' });
 * // 'postgresql://localhost:5432/mydb'
 */
export function buildConnectionUrl(dialect: Dialect, config: ConnectionConfig): string {
  // Map dialect to protocol
  const protocolMap: Record<Dialect, string> = {
    postgres: 'postgresql',
    mysql: 'mysql',
    sqlite: 'sqlite',
    mssql: 'mssql'
  }
  const protocol = protocolMap[dialect]
  const auth = config.user
    ? config.password
      ? `${encodeURIComponent(config.user)}:${encodeURIComponent(config.password)}@`
      : `${encodeURIComponent(config.user)}@`
    : ''

  const host = config.host || 'localhost'
  const port = config.port || getAdapter(dialect).getDefaultPort()
  // SQLite uses a filesystem path. Preserve separators and its :memory: marker.
  const database = dialect === 'sqlite'
    ? config.database.split('/').map(part => encodeURIComponent(part).replaceAll('%3A', ':')).join('/')
    : encodeURIComponent(config.database)

  let url = port
    ? `${protocol}://${auth}${host}:${port}/${database}`
    : `${protocol}://${auth}${host}/${database}`

  if (config.ssl) {
    url += '?ssl=true'
  }

  return url
}

/**
 * Get default port for a dialect
 *
 * @example
 * getDefaultPort('postgres') // 5432
 * getDefaultPort('mysql')    // 3306
 * getDefaultPort('sqlite')   // null
 */
export function getDefaultPort(dialect: Dialect): number | null {
  return getAdapter(dialect).getDefaultPort()
}
