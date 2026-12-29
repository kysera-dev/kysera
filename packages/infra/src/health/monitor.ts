/**
 * Health monitoring utilities.
 *
 * @module @kysera/infra/health
 */

import type { Kysely } from 'kysely'
import { consoleLogger, type KyseraLogger } from '@kysera/core'
import type { MetricsPool } from '../pool/metrics.js'
import type { HealthCheckResult } from './types.js'
import { checkDatabaseHealth } from './check.js'

/**
 * Options for HealthMonitor.
 */
export interface HealthMonitorOptions {
  /** Connection pool for metrics */
  pool?: MetricsPool
  /** Interval between health checks in milliseconds (default: 30000) */
  intervalMs?: number
  /** Logger for health check messages */
  logger?: KyseraLogger
}

/**
 * Callback for health check events.
 */
export type HealthCheckCallback = (result: HealthCheckResult) => void

/**
 * Continuous health monitor for database connections.
 *
 * Performs periodic health checks and reports status changes.
 *
 * @example Basic usage
 * ```typescript
 * import { HealthMonitor } from '@kysera/infra/health';
 *
 * const monitor = new HealthMonitor(db, {
 *   intervalMs: 30000,
 *   pool: metricsPool,
 * });
 *
 * monitor.start((result) => {
 *   if (result.status !== 'healthy') {
 *     console.warn('Database health degraded:', result.status);
 *   }
 * });
 *
 * // Later, stop monitoring
 * monitor.stop();
 * ```
 *
 * @example With explicit resource management (TypeScript 5.2+)
 * ```typescript
 * import { HealthMonitor } from '@kysera/infra/health';
 *
 * {
 *   using monitor = new HealthMonitor(db, { intervalMs: 30000 });
 *   monitor.start();
 *   // Monitor automatically stopped when scope exits
 * }
 * ```
 *
 * @example With custom logger
 * ```typescript
 * import { HealthMonitor } from '@kysera/infra/health';
 * import { createPrefixedLogger } from '@kysera/core';
 *
 * const logger = createPrefixedLogger('health-monitor');
 * const monitor = new HealthMonitor(db, { logger });
 *
 * monitor.start();
 * ```
 */
export class HealthMonitor<DB = unknown> implements Disposable {
  private intervalId: ReturnType<typeof setInterval> | undefined
  private lastCheck?: HealthCheckResult
  private checkInFlight = false
  private generation = 0
  // Manual and scheduled probes share one publication order. Wall-clock
  // timestamps can tie, and a slow response can arrive after a newer one.
  private latestProbe = 0
  private readonly pool: MetricsPool | undefined
  private readonly intervalMs: number
  private readonly logger: KyseraLogger

  /**
   * Create a new health monitor.
   *
   * @param db - Kysely database instance
   * @param options - Monitor options
   */
  constructor(
    private readonly db: Kysely<DB>,
    options: HealthMonitorOptions = {}
  ) {
    this.pool = options.pool
    this.intervalMs = options.intervalMs ?? 30000
    this.logger = options.logger ?? consoleLogger
  }

  /**
   * Start the health monitor.
   *
   * Begins periodic health checks. If already started, does nothing.
   *
   * @param onCheck - Optional callback for each health check result
   */
  start(onCheck?: HealthCheckCallback): void {
    if (this.isRunning()) {
      return // Already running
    }

    this.logger.debug(`Starting health monitor with ${this.intervalMs.toString()}ms interval`)

    const generation = this.generation
    const check = async (): Promise<void> => {
      if (generation !== this.generation) return
      // In-flight guard: when a check outlives the interval (slow/hung DB),
      // skip the tick instead of stacking overlapping checks
      if (this.checkInFlight) {
        this.logger.debug('Skipping health check: previous check still in flight')
        return
      }
      this.checkInFlight = true
      const probe = ++this.latestProbe
      let result: HealthCheckResult
      try {
        result = await checkDatabaseHealth(this.db, this.pool)
      } catch (error) {
        if (probe !== this.latestProbe) return
        this.logger.error('Health check failed:', error)
        const message = error instanceof Error ? error.message : String(error)
        result = {
          status: 'unhealthy',
          checks: [{ name: 'Database Connection', status: 'unhealthy', message }],
          errors: [message],
          timestamp: new Date()
        }
      } finally {
        this.checkInFlight = false
      }

      if (probe !== this.latestProbe) return
      this.lastCheck = result
      if (result.status !== 'healthy') {
        this.logger.warn(`Health check status: ${result.status}`)
      }

      // A failing observer is not a failed database probe. Never notify it
      // twice or block the next probe on an asynchronous observer.
      if (onCheck) {
        const notify: (value: HealthCheckResult) => unknown = onCheck
        const report = (error: unknown): void => {
          this.logger.error('Health check callback failed:', error)
        }
        try {
          void Promise.resolve(notify(result)).catch(report)
        } catch (error) {
          report(error)
        }
      }
    }

    // Initial check — catch any unhandled rejection from the async function
    check().catch((err: unknown) => {
      this.logger.error('Initial health check failed unexpectedly:', err)
    })

    // Schedule periodic checks
    this.intervalId = setInterval(() => {
      check().catch((err: unknown) => {
        this.logger.error('Periodic health check failed unexpectedly:', err)
      })
    }, this.intervalMs)
  }

  /**
   * Stop the health monitor.
   *
   * Stops periodic health checks. Safe to call multiple times.
   */
  stop(): void {
    // checkNow() can also be in flight without a running interval.
    this.latestProbe++
    if (this.intervalId !== undefined) {
      this.logger.debug('Stopping health monitor')
      this.generation++
      clearInterval(this.intervalId)
      this.intervalId = undefined
    }
  }

  /**
   * Clean up resources when using explicit resource management.
   *
   * This method is called automatically when using the `using` keyword
   * (TypeScript 5.2+ with explicit resource management).
   *
   * @example
   * ```typescript
   * using monitor = new HealthMonitor(db);
   * monitor.start();
   * // monitor.stop() called automatically when scope exits
   * ```
   */
  [Symbol.dispose](): void {
    this.stop()
  }

  /**
   * Destroy the health monitor and release all resources.
   *
   * Alias for stop() that provides a more explicit destruction semantic.
   * Use this method in older environments that don't support explicit
   * resource management, or when you want to clearly indicate cleanup.
   */
  destroy(): void {
    this.stop()
  }

  /**
   * Get the last health check result.
   *
   * @returns Last health check result or undefined if no check has been performed
   */
  getLastCheck(): HealthCheckResult | undefined {
    return this.lastCheck
  }

  /**
   * Check if the monitor is currently running.
   *
   * @returns True if monitor is active
   */
  isRunning(): boolean {
    return this.intervalId !== undefined
  }

  /**
   * Perform an immediate health check.
   *
   * Runs a health check outside the regular interval. Returns this probe's
   * own result even if a newer probe or stop() supersedes it for publication.
   *
   * @returns Health check result
   */
  async checkNow(): Promise<HealthCheckResult> {
    const probe = ++this.latestProbe
    const result = await checkDatabaseHealth(this.db, this.pool)
    if (probe === this.latestProbe) this.lastCheck = result
    return result
  }
}
