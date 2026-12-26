import type { Kysely } from 'kysely'
import { sql } from 'kysely'
import type { RLSSchema, TableRLSConfig, PolicyDefinition, Operation } from '../policy/types.js'
import { RLSSchemaError } from '../errors.js'

/**
 * Pattern for valid SQL identifiers (prevents injection in DDL statements)
 */
const SAFE_IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/

/**
 * Validate and quote a SQL identifier to prevent injection.
 * Only allows alphanumeric + underscore characters.
 * @throws RLSSchemaError if identifier contains unsafe characters
 */
function quoteIdent(name: string, context: string): string {
  if (!SAFE_IDENTIFIER.test(name)) {
    throw new RLSSchemaError(
      `Unsafe ${context}: "${name}". Only alphanumeric and underscore characters are allowed.`,
      { identifier: name, context }
    )
  }
  return '"' + name.replace(/"/g, '""') + '"'
}

/**
 * Quote a string literal for use in PL/pgSQL (single quotes, doubled for escaping)
 */
function quoteLiteral(value: string, context: string): string {
  if (!SAFE_IDENTIFIER.test(value)) {
    throw new RLSSchemaError(
      `Unsafe ${context}: "${value}". Only alphanumeric and underscore characters are allowed.`,
      { identifier: value, context }
    )
  }
  return "'" + value.replace(/'/g, "''") + "'"
}

const COMMANDS = { read: 'SELECT', create: 'INSERT', update: 'UPDATE', delete: 'DELETE', all: 'ALL' } as const
type PolicyCommand = typeof COMMANDS[Operation]

function commandsFor(operation: Operation | Operation[]): PolicyCommand[] {
  const operations = new Set(Array.isArray(operation) ? operation : [operation])
  if (!operations.size || [...operations].some(op => !Object.hasOwn(COMMANDS, op))) {
    throw new RLSSchemaError('Expected one or more supported policy operations')
  }
  if (operations.has('all') || operations.size === 4) return ['ALL']
  return [...operations].map(op => COMMANDS[op])
}

// The up and down migrations must agree on names, including custom names.
// Retain the existing single-operation name for the first command.
function* nativePolicies(config: TableRLSConfig, table: string, prefix: string): Generator<{
  name: string
  command: PolicyCommand
  policy: PolicyDefinition
}> {
  let index = 0
  const names = new Set<string>()
  for (const policy of config.policies) {
    const base = policy.name ?? `${prefix}_${table}_${policy.type}_${index++}`
    if (policy.type === 'filter' || policy.type === 'validate' || (!policy.using && !policy.withCheck)) continue
    for (const [i, command] of commandsFor(policy.operation).entries()) {
      const name = i === 0 ? base : base + '_' + command.toLowerCase()
      if (name.length > 63 || names.has(name)) throw new RLSSchemaError('Duplicate or overlong policy name', { name })
      names.add(name)
      yield { name: quoteIdent(name, 'policy name'), command, policy }
    }
  }
}

function createPolicySQL(table: string, name: string, command: PolicyCommand, policy: PolicyDefinition): string {
  const role = policy.role ?? 'public'
  const target = role === 'public' || role === 'PUBLIC' ? 'PUBLIC' : quoteIdent(role, 'role name')
  const parts = [
    'CREATE POLICY ' + name,
    'ON ' + table,
    policy.type === 'deny' ? 'AS RESTRICTIVE' : 'AS PERMISSIVE',
    'FOR ' + command,
    'TO ' + target
  ]
  // INSERT checks only the proposed row. SELECT and DELETE only see existing rows.
  if (command === 'INSERT') {
    parts.push('WITH CHECK (' + (policy.withCheck ?? policy.using!) + ')')
  } else {
    if (policy.using) parts.push('USING (' + policy.using + ')')
    else if (command === 'SELECT' || command === 'DELETE') throw new RLSSchemaError(command + ' requires a USING expression')
    if (policy.withCheck && (command === 'ALL' || command === 'UPDATE')) {
      parts.push('WITH CHECK (' + policy.withCheck + ')')
    }
  }
  return parts.join('\n  ') + ';'
}

/**
 * Options for PostgreSQL RLS generation
 */
export interface PostgresRLSOptions {
  /** Force RLS on table owners */
  force?: boolean
  /** Schema name (default: public) */
  schemaName?: string
  /** Prefix for generated policy names */
  policyPrefix?: string
}

/**
 * PostgreSQL RLS Generator
 * Generates native PostgreSQL RLS statements from Kysera RLS schema
 */
export class PostgresRLSGenerator {
  /**
   * Generate all PostgreSQL RLS statements from schema
   */
  generateStatements<DB>(schema: RLSSchema<DB>, options: PostgresRLSOptions = {}): string[] {
    const { force = true, schemaName = 'public', policyPrefix = 'rls' } = options

    const statements: string[] = []
    const quotedSchema = quoteIdent(schemaName, 'schema name')

    quoteIdent(policyPrefix, 'policy prefix')
    for (const [table, config] of Object.entries(schema)) {
      if (!config) continue

      const quotedTable = quoteIdent(table, 'table name')
      const qualifiedTable = `${quotedSchema}.${quotedTable}`
      const tableConfig = config as TableRLSConfig

      // Enable RLS on table
      statements.push(`ALTER TABLE ${qualifiedTable} ENABLE ROW LEVEL SECURITY;`)

      if (force) {
        statements.push(`ALTER TABLE ${qualifiedTable} FORCE ROW LEVEL SECURITY;`)
      }

      for (const { name, command, policy } of nativePolicies(tableConfig, table, policyPrefix)) {
        statements.push(createPolicySQL(qualifiedTable, name, command, policy))
      }
    }
    return statements
  }

  /**
   * Generate context-setting functions for PostgreSQL
   * These functions should be STABLE for optimal performance
   */
  generateContextFunctions(): string {
    return `
-- RLS Context Functions (STABLE for query planner optimization)
-- These functions read session variables set by the application

CREATE OR REPLACE FUNCTION rls_current_user_id()
RETURNS text
LANGUAGE SQL STABLE
AS $$ SELECT current_setting('app.user_id', true) $$;

CREATE OR REPLACE FUNCTION rls_current_tenant_id()
RETURNS uuid
LANGUAGE SQL STABLE
AS $$ SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid $$;

CREATE OR REPLACE FUNCTION rls_current_roles()
RETURNS text[]
LANGUAGE SQL STABLE
AS $$ SELECT string_to_array(COALESCE(current_setting('app.roles', true), ''), ',') $$;

CREATE OR REPLACE FUNCTION rls_has_role(role_name text)
RETURNS boolean
LANGUAGE SQL STABLE
AS $$ SELECT role_name = ANY(rls_current_roles()) $$;

CREATE OR REPLACE FUNCTION rls_current_permissions()
RETURNS text[]
LANGUAGE SQL STABLE
AS $$ SELECT string_to_array(COALESCE(current_setting('app.permissions', true), ''), ',') $$;

CREATE OR REPLACE FUNCTION rls_has_permission(permission_name text)
RETURNS boolean
LANGUAGE SQL STABLE
AS $$ SELECT permission_name = ANY(rls_current_permissions()) $$;

CREATE OR REPLACE FUNCTION rls_is_system()
RETURNS boolean
LANGUAGE SQL STABLE
AS $$ SELECT COALESCE(current_setting('app.is_system', true), 'false')::boolean $$;
`
  }

  /**
   * Generate DROP statements for cleaning up
   */
  generateDropStatements<DB>(schema: RLSSchema<DB>, options: PostgresRLSOptions = {}): string[] {
    const { schemaName = 'public', policyPrefix = 'rls' } = options
    const statements: string[] = []
    const quotedSchema = quoteIdent(schemaName, 'schema name')

    quoteIdent(policyPrefix, 'policy prefix')
    for (const [table, config] of Object.entries(schema)) {
      if (!config) continue
      const qualified = quotedSchema + '.' + quoteIdent(table, 'table name')
      for (const { name } of nativePolicies(config as TableRLSConfig, table, policyPrefix)) {
        statements.push('DROP POLICY IF EXISTS ' + name + ' ON ' + qualified + ';')
      }
      // Other owners may still have policies on this table.
      statements.push(`DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE tablename = ${quoteLiteral(table, 'table name')}
      AND schemaname = ${quoteLiteral(schemaName, 'schema name')}
  ) THEN
    ${options.force === false ? '' : 'ALTER TABLE ' + qualified + ' NO FORCE ROW LEVEL SECURITY;'}
    ALTER TABLE ${qualified} DISABLE ROW LEVEL SECURITY;
  END IF;
END $$;`)
    }
    return statements
  }
}

/**
 * Sync RLS context to PostgreSQL session settings
 * Call this at the start of each request/transaction
 */
export async function syncContextToPostgres<DB>(
  db: Kysely<DB>,
  context: {
    userId: string | number
    tenantId?: string | number
    roles?: string[]
    permissions?: string[]
    isSystem?: boolean
  }
): Promise<void> {
  const { userId, tenantId, roles, permissions, isSystem } = context

  await sql`
    SELECT
      set_config('app.user_id', ${String(userId)}, true),
      set_config('app.tenant_id', ${tenantId ? String(tenantId) : ''}, true),
      set_config('app.roles', ${(roles ?? []).join(',')}, true),
      set_config('app.permissions', ${(permissions ?? []).join(',')}, true),
      set_config('app.is_system', ${isSystem ? 'true' : 'false'}, true)
  `.execute(db)
}

/**
 * Clear RLS context from PostgreSQL session
 */
export async function clearPostgresContext<DB>(db: Kysely<DB>): Promise<void> {
  await sql`
    SELECT
      set_config('app.user_id', '', true),
      set_config('app.tenant_id', '', true),
      set_config('app.roles', '', true),
      set_config('app.permissions', '', true),
      set_config('app.is_system', 'false', true)
  `.execute(db)
}
