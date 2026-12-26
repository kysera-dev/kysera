/**
 * SELECT Query Transformer
 * Applies filter policies to SELECT queries by adding WHERE conditions
 */

import type { SelectQueryBuilder } from 'kysely'
import type { PolicyRegistry } from '../policy/registry.js'
import type { PolicyEvaluationContext } from '../policy/types.js'
import type { RLSContext } from '../context/types.js'
import { rlsContext } from '../context/manager.js'
import { RLSError, RLSErrorCodes } from '../errors.js'
import { resolveActivationContext, type RLSActivationOptions } from '../policy/activation.js'
import {
  createQualifiedColumn,
  applyWhereCondition,
  applyImpossibleCondition
} from '../utils/type-utils.js'

/**
 * SELECT query transformer
 * Applies filter policies to SELECT queries by adding WHERE conditions
 */
export class SelectTransformer<DB = unknown> {
  constructor(
    private registry: PolicyRegistry<DB>,
    private activationOptions?: RLSActivationOptions
  ) {}

  /**
   * Transform a SELECT query by applying filter policies
   *
   * @param qb - The query builder to transform
   * @param table - Table name being queried
   * @returns Transformed query builder with RLS filters applied
   *
   * @example
   * ```typescript
   * const transformer = new SelectTransformer(registry);
   * let query = db.selectFrom('posts').selectAll();
   * query = transformer.transform(query, 'posts');
   * // Query now includes WHERE conditions from RLS policies
   * ```
   */
  transform<TB extends keyof DB & string, O>(
    qb: SelectQueryBuilder<DB, TB, O>,
    table: string,
    referenceName: string = table
  ): SelectQueryBuilder<DB, TB, O> {
    // Check for context
    const ctx = rlsContext.getContextOrNull()
    if (!ctx) {
      // SECURITY FIX (H-11): This should never happen as plugin.interceptQuery
      // now handles missing context. If we reach here, apply a defensive
      // impossible predicate to prevent unfiltered queries from leaking
      // through. This is a defense-in-depth measure.
      return applyImpossibleCondition(qb)
    }

    // Check if system user (bypass RLS)
    if (ctx.auth.isSystem) {
      return qb
    }

    // Check if user role should skip RLS
    const skipFor = this.registry.getSkipFor(table)
    if (skipFor.some(role => ctx.auth.roles.includes(role))) {
      return qb
    }

    // Get filter policies for this table (inactive conditional filters are
    // treated as absent for this call)
    const activation = resolveActivationContext(this.activationOptions, ctx)
    const filters = this.registry.getFilters(table, activation)
    if (filters.length === 0) {
      return qb
    }

    // Apply each filter as WHERE condition, qualified by the reference name
    // (the alias when the table was aliased, since SQL exposes only the alias)
    let result = qb
    for (const filter of filters) {
      const conditions = this.evaluateFilter(filter, ctx, table)
      result = this.applyConditions(result, conditions, referenceName)
    }

    return result
  }

  /**
   * Apply the table's filter policies to a mutation builder
   * (UpdateQueryBuilder / DeleteQueryBuilder).
   *
   * Narrows the statement's WHERE at the SQL level so rows outside the
   * caller's row scope are untouchable through ANY path — including the
   * DAL/executor path that never goes through repository wrappers.
   * Kysely's update/delete builders expose the same `.where()` runtime
   * surface as SelectQueryBuilder, which applyConditions relies on.
   *
   * @param qb - Update or delete query builder
   * @param table - Base table name (policy lookup key)
   * @param referenceName - Correlation name for column qualification
   *                        (the alias when the table was aliased)
   * @returns Builder with RLS filter predicates appended
   */
  transformMutation<QB>(qb: QB, table: string, referenceName: string = table): QB {
    type AnySelect = SelectQueryBuilder<DB, keyof DB & string, Record<string, unknown>>

    const ctx = rlsContext.getContextOrNull()
    if (!ctx) {
      // Defense in depth: no context means no row scope — make the
      // mutation match nothing instead of everything
      return applyImpossibleCondition(qb)
    }

    if (ctx.auth.isSystem) {
      return qb
    }

    const skipFor = this.registry.getSkipFor(table)
    if (skipFor.some(role => ctx.auth.roles.includes(role))) {
      return qb
    }

    const activation = resolveActivationContext(this.activationOptions, ctx)
    const filters = this.registry.getFilters(table, activation)
    if (filters.length === 0) {
      return qb
    }

    let result = qb as unknown as AnySelect
    for (const filter of filters) {
      const conditions = this.evaluateFilter(filter, ctx, table)
      result = this.applyConditions(result, conditions, referenceName)
    }

    return result as unknown as QB
  }

  /**
   * Evaluate a filter policy to get WHERE conditions
   *
   * @param filter - The filter policy to evaluate
   * @param ctx - RLS context
   * @param table - Table name
   * @returns WHERE clause conditions as key-value pairs
   */
  private evaluateFilter(
    filter: {
      name: string
      getConditions: (
        ctx: PolicyEvaluationContext
      ) => Record<string, unknown> | Promise<Record<string, unknown>>
    },
    ctx: RLSContext,
    table: string
  ): Record<string, unknown> {
    const evalCtx: PolicyEvaluationContext = {
      auth: ctx.auth,
      ...(ctx.meta !== undefined && { meta: ctx.meta as Record<string, unknown> })
    }

    const result = filter.getConditions(evalCtx)

    // Note: If async filters are needed, this method signature would need to change
    // For now, we assume synchronous filter evaluation
    if (result instanceof Promise) {
      throw new RLSError(
        `Async filter policies are not supported in SELECT transformers. ` +
          `Filter '${filter.name}' on table '${table}' returned a Promise. ` +
          `Use synchronous conditions for filter policies.`,
        RLSErrorCodes.RLS_POLICY_INVALID
      )
    }

    return result
  }

  /**
   * Apply filter conditions to query builder
   *
   * Uses type-safe wrappers from utils/type-utils.ts to encapsulate the boundary
   * between runtime policy conditions and Kysely's compile-time type system.
   *
   * Type safety is maintained through:
   * 1. Policy conditions are validated during schema registration
   * 2. Column names come from policy definitions (developer-controlled)
   * 3. Values are type-checked by the policy condition functions
   *
   * @param qb - Query builder to modify
   * @param conditions - WHERE clause conditions
   * @param table - Table name (for qualified column names)
   * @returns Modified query builder
   */
  private applyConditions<TB extends keyof DB & string, O>(
    qb: SelectQueryBuilder<DB, TB, O>,
    conditions: Record<string, unknown>,
    referenceName: string
  ): SelectQueryBuilder<DB, TB, O> {
    let result = qb

    for (const [column, value] of Object.entries(conditions)) {
      // Use reference-qualified column name to avoid ambiguity in joins
      // (referenceName is the alias when the table was aliased)
      const qualifiedColumn = createQualifiedColumn(referenceName, column)

      if (value === null) {
        // NULL check
        result = applyWhereCondition(result, qualifiedColumn, 'is', null)
      } else if (value === undefined) {
        // A missing policy input must never remove a row restriction.
        return applyImpossibleCondition(result)
      } else if (Array.isArray(value)) {
        if (value.length === 0) {
          // Empty array means no matches - add an impossible condition.
          // This ensures the query returns no rows without using magic strings
          // that could potentially match actual data
          result = applyImpossibleCondition(result)
        } else {
          // IN clause for array values
          result = applyWhereCondition(result, qualifiedColumn, 'in', value)
        }
      } else {
        // Equality check
        result = applyWhereCondition(result, qualifiedColumn, '=', value)
      }
    }

    return result
  }
}
