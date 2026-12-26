/** Keep language-specific syntax separate from the migration bodies. */
function migration(up: string, down: string) {
  const usesSql = up.includes('sql`') || down.includes('sql`')
  return (typescript: boolean) => {
    const signature = typescript ? '(db: Kysely<any>): Promise<void>' : '(db)'
    const imports = typescript
      ? `import { Kysely${usesSql ? ', sql' : ''} } from 'kysely'\n\n`
      : usesSql
        ? "import { sql } from 'kysely'\n\n"
        : ''

    return `${imports}export async function up${signature} {
${up}
}

export async function down${signature} {
${down}
}
`
  }
}

export const MIGRATION_TEMPLATES = {
  default: migration('  // TODO: Implement migration', '  // TODO: Implement rollback'),

  'create-table': migration(
    `  await db.schema
    .createTable('{{table}}')
    .addColumn('id', 'serial', (col) => col.primaryKey())
    {{#each columns}}
    .addColumn('{{this.name}}', '{{this.type}}'{{#if this.nullable}}{{else}}, (col) => col.notNull(){{/if}})
    {{/each}}
    .addColumn('created_at', 'timestamp', (col) => col.notNull().defaultTo(sql\`CURRENT_TIMESTAMP\`))
    .addColumn('updated_at', 'timestamp', (col) => col.notNull().defaultTo(sql\`CURRENT_TIMESTAMP\`))
    .execute()`,
    `  await db.schema.dropTable('{{table}}').execute()`
  ),

  'alter-table': migration(
    `  await db.schema
    .alterTable('{{table}}')
    // TODO: Add alterations
    .execute()`,
    `  await db.schema
    .alterTable('{{table}}')
    // TODO: Revert alterations
    .execute()`
  ),

  'add-columns': migration(
    `  await db.schema
    .alterTable('{{table}}')
    {{#each columns}}
    .addColumn('{{this.name}}', '{{this.type}}'{{#if this.nullable}}{{else}}, (col) => col.notNull(){{/if}}{{#if this.defaultValue}}.defaultTo({{this.defaultValue}}){{/if}})
    {{/each}}
    .execute()`,
    `  await db.schema
    .alterTable('{{table}}')
    {{#each columns}}
    .dropColumn('{{this.name}}')
    {{/each}}
    .execute()`
  ),

  'drop-columns': migration(
    `  await db.schema
    .alterTable('{{table}}')
    {{#each columns}}
    .dropColumn('{{this.name}}')
    {{/each}}
    .execute()`,
    `  await db.schema
    .alterTable('{{table}}')
    {{#each columns}}
    .addColumn('{{this.name}}', '{{this.type}}'{{#if this.nullable}}{{else}}, (col) => col.notNull(){{/if}})
    {{/each}}
    .execute()`
  ),

  'create-index': migration(
    `  await db.schema
    .createIndex('{{table}}_{{#each columns}}{{this}}_{{/each}}idx')
    .on('{{table}}')
    {{#each columns}}
    .column('{{this}}')
    {{/each}}
    {{#if unique}}.unique(){{/if}}
    .execute()`,
    `  await db.schema
    .dropIndex('{{table}}_{{#each columns}}{{this}}_{{/each}}idx')
    .execute()`
  ),

  'drop-index': migration(
    `  await db.schema
    .dropIndex('{{indexName}}')
    .execute()`,
    `  await db.schema
    .createIndex('{{indexName}}')
    .on('{{table}}')
    {{#each columns}}
    .column('{{this}}')
    {{/each}}
    {{#if unique}}.unique(){{/if}}
    .execute()`
  ),

  'add-foreign-key': migration(
    `  await db.schema
    .alterTable('{{table}}')
    .addForeignKeyConstraint('fk_{{table}}_{{column}}', ['{{column}}'], '{{referencedTable}}', ['{{referencedColumn}}'])
    {{#if onDelete}}.onDelete('{{onDelete}}'){{/if}}
    {{#if onUpdate}}.onUpdate('{{onUpdate}}'){{/if}}
    .execute()`,
    `  await db.schema
    .alterTable('{{table}}')
    .dropConstraint('fk_{{table}}_{{column}}')
    .execute()`
  ),

  'seed-data': migration(
    `  // Insert seed data
  await db
    .insertInto('{{table}}')
    .values([
      // TODO: Add seed data
    ])
    .execute()`,
    `  // Replace this guard with a rollback scoped to the rows inserted by up.
  throw new Error('Implement the seed rollback for the inserted rows before running down')`
  )
}

export interface ParsedColumn {
  name: string
  type: string
  nullable: boolean
  defaultValue?: string | undefined
}

/**
 * Parse column definitions from a string
 * Format: "name:type:nullable:default"
 * Example: "email:varchar(255):false:null", "age:integer:true:0"
 */
export function parseColumns(columnsStr: string): ParsedColumn[] {
  if (!columnsStr) return []

  return columnsStr.split(',').map(col => {
    const [name = '', type = '', nullable = '', defaultValue] = col.trim().split(':')
    return {
      name: name === '' ? 'column' : name,
      type: type === '' ? 'varchar(255)' : type,
      nullable: nullable === 'true',
      defaultValue
    }
  })
}
