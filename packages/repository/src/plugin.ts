import type { Kysely, Transaction } from 'kysely'
import { repositoryBinder } from './repository.js'
import type { AnyQueryBuilder } from './types.js'
import {
  createExecutor,
  getPlugins,
  getRawDb,
  isKyseraExecutor,
  wrapTransaction,
  type Plugin
} from '@kysera/executor'
import { createContext as createDalContext, withTransaction, type DbContext } from '@kysera/dal'

/**
 * Plugin application function type
 * Used by repositories to apply plugin interceptors to query builders
 */
export type ApplyPluginsFunction = <QB extends AnyQueryBuilder>(
  qb: QB,
  operation: string,
  table: string,
  metadata?: Record<string, unknown>
) => QB

/**
 * Plugin container interface for repository pattern
 * Provides repository creation and plugin application
 */
export interface PluginOrm<DB> {
  /** Plugin-aware executor from @kysera/executor */
  executor: Kysely<DB>
  /** Create a repository with plugin support */
  createRepository: <T extends object>(
    factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T
  ) => T
  /** Apply plugin interceptors to query builders */
  applyPlugins: ApplyPluginsFunction
  /** Registered plugins */
  plugins: readonly Plugin[]
  /** Create a DAL context with registered plugins */
  createContext(): DbContext<DB>
  /** Execute a transaction with both Repository and DAL patterns */
  transaction<T>(fn: (ctx: DbContext<DB>) => Promise<T>): Promise<T>
}

/**
 * Create plugin container with plugin support
 * Uses @kysera/executor internally for unified plugin management
 *
 * @param db - Kysely database instance
 * @param plugins - Array of plugins to register
 * @returns Promise resolving to PluginOrm instance
 */
export async function createORM<DB>(
  db: Kysely<DB>,
  plugins: Plugin[] = []
): Promise<PluginOrm<DB>> {
  // Shared-executor pattern: when a KyseraExecutor is passed in, REUSE its
  // plugin set instead of re-wrapping. Re-wrapping produced a marker-only
  // proxy whose __plugins was empty — interception still worked (inherited
  // from the inner proxy) but extendRepository never ran, so repositories
  // silently lost softDelete()/audit/RLS methods.
  let executor: Kysely<DB>
  if (isKyseraExecutor(db) && plugins.length === 0) {
    executor = db
  } else if (isKyseraExecutor(db)) {
    // Mixing executor plugins with additional ones: rebuild over the raw db
    // with the combined set. NOTE: onInit re-runs for the existing plugins.
    executor = await createExecutor(getRawDb(db), [...getPlugins(db), ...plugins])
  } else {
    // Create executor with plugins (handles validation, resolution, initialization)
    executor = await createExecutor(db, plugins)
  }

  // Get the resolved plugin order from executor
  const resolvedPlugins = getPlugins(executor as never)

  // Helper to apply plugin interceptors to queries
  function applyPlugins<QB extends AnyQueryBuilder>(
    qb: QB,
    operation: string,
    table: string,
    metadata: Record<string, unknown> = {}
  ): QB {
    let result = qb

    // Use resolved plugin order
    for (const plugin of resolvedPlugins) {
      if (plugin.interceptQuery) {
        result = plugin.interceptQuery(result, {
          operation: operation as 'select' | 'insert' | 'update' | 'delete',
          table,
          metadata
        })
      }
    }

    return result
  }

  // Create enhanced repositories with plugin extensions
  function createRepository<T extends object>(
    factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T
  ): T {
    const build = (source: T): T => {
      let repo = source

      // Apply repository extensions in resolved order, including on every rebind.
      for (const plugin of resolvedPlugins) {
        if (plugin.extendRepository) {
          repo = plugin.extendRepository(repo)
        }
      }

      if (!('withTransaction' in repo) || typeof repo.withTransaction !== 'function') return repo

      // Built-in repositories captured their key columns when first constructed.
      // Replaying the caller's factory could now bind a different primary key.
      // Custom factories still need to recreate methods closing over their executor.
      const bind = (source as { [repositoryBinder]?: (trx: Transaction<DB>) => T })[repositoryBinder]
      return {
        ...repo,
        withTransaction(trx: Transaction<DB>): T {
          const current = wrapTransaction(trx, resolvedPlugins)
          return build(bind ? bind(current) : factory(current, applyPlugins))
        }
      }
    }

    return build(factory(executor, applyPlugins))
  }

  // Create DAL context with registered plugins
  function createContext(): DbContext<DB> {
    return createDalContext(executor)
  }

  // Execute transaction with both Repository and DAL patterns
  async function transaction<T>(fn: (ctx: DbContext<DB>) => Promise<T>): Promise<T> {
    return withTransaction(executor, fn)
  }

  return {
    executor,
    createRepository,
    applyPlugins,
    plugins: resolvedPlugins,
    createContext,
    transaction
  }
}

/**
 * Helper to create a repository with plugins
 * Simplifies the common pattern of creating a plugin container and repository together
 *
 * @param factory - Repository factory function
 * @param executor - Kysely database instance
 * @param plugins - Array of plugins to register
 * @returns Promise resolving to repository instance
 */
export async function withPlugins<DB, T extends object>(
  factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T,
  executor: Kysely<DB>,
  plugins: Plugin[]
): Promise<T> {
  const orm = await createORM(executor, plugins)
  return orm.createRepository(factory)
}
