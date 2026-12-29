import { Command } from 'commander'
import { prism, text, select, confirm, multiselect, box, group, isCancel } from '@xec-sh/kit'
import { spinner, type ExtendedSpinnerResult } from '../../utils/spinner.js'
import { join, resolve } from 'node:path'
import { existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { logger } from '../../utils/logger.js'
import { isJsonMode } from '../../utils/output.js'
import { requireInteractive } from '../../utils/guard.js'
import { CLIError } from '../../utils/errors.js'
import cli from '../../../package.json' with { type: 'json' }

type WriteProjectFile = (file: string, data: object | string) => void

// Keep the proxy local to this starter. Never copy user-level configuration or credentials.
const registry = 'https://registry.omnitron.dev/'

function generateRegistryFiles(write: WriteProjectFile, config: ProjectConfig): void {
  // npm, pnpm, Yarn Classic and Bun read .npmrc.
  write('.npmrc', `registry=${registry}\n`)
  if (config.packageManager === 'pnpm') {
    const packages = config.template === 'monorepo' ? ['apps/*', 'packages/*'] : ['.']
    write(
      'pnpm-workspace.yaml',
      `packages: ${JSON.stringify(packages)}\nregistries:\n  ${registry}:\n    scopes: ["@"]\n`
    )
  } else if (config.packageManager === 'yarn') {
    write('.yarnrc.yml', `npmRegistryServer: "${registry}"\n`)
  }
}

export interface InitOptions {
  /** Always set: commander applies defaults for these options. */
  template: string
  database: string
  plugins: string
  packageManager: string
  typescript: boolean
  git: boolean
  install: boolean
}

/** Resolved project settings passed to the file generators. */
interface ProjectConfig {
  name: string
  template: string
  database: string
  plugins: string[]
  packageManager: string
  typescript: boolean
}

// Packages shared with the CLI follow its manifest, including in the bundled CLI.
// The template-only packages don't belong to the CLI's own dependency graph.
const TEMPLATES = {
  basic: {
    name: 'basic',
    description: 'Basic project setup',
    dependencies: {},
    devDependencies: {}
  },
  api: {
    name: 'api',
    description: 'REST API with Express',
    dependencies: {
      express: '^5.3.0',
      cors: '^2.8.6',
      helmet: '^9.0.0',
      compression: '^1.8.2'
    },
    devDependencies: {},
    typeDependencies: {
      '@types/express': '^5.0.6',
      '@types/cors': '^2.8.19',
      '@types/compression': '^1.8.1'
    }
  },
  graphql: {
    name: 'graphql',
    description: 'GraphQL API with Apollo',
    dependencies: {
      '@apollo/server': '^6.0.1',
      graphql: '^17.2.0',
      dataloader: '^2.2.3'
    },
    devDependencies: {}
  },
  monorepo: {
    name: 'monorepo',
    description: 'Monorepo setup',
    dependencies: {},
    devDependencies: { turbo: '^2.11.18' }
  }
}

const DATABASES = {
  postgres: {
    name: 'PostgreSQL',
    dependencies: { pg: cli.dependencies.pg },
    devDependencies: { '@types/pg': '^8.23.1' }
  },
  mysql: {
    name: 'MySQL',
    dependencies: { mysql2: cli.dependencies.mysql2 },
    devDependencies: {}
  },
  sqlite: {
    name: 'SQLite',
    dependencies: { 'better-sqlite3': cli.dependencies['better-sqlite3'] },
    devDependencies: { '@types/better-sqlite3': '^9.6.0' }
  }
}

const PLUGINS = {
  timestamps: {
    name: 'Timestamps',
    package: '@kysera/timestamps',
    configKey: 'timestamps',
    description: 'Automatic created/updated timestamps'
  },
  'soft-delete': {
    name: 'Soft Delete',
    package: '@kysera/soft-delete',
    configKey: 'softDelete',
    description: 'Soft delete functionality'
  },
  audit: {
    name: 'Audit Logging',
    package: '@kysera/audit',
    configKey: 'audit',
    description: 'Comprehensive audit logging'
  },
  rls: {
    name: 'Row-Level Security',
    package: '@kysera/rls',
    configKey: 'rls',
    description: 'Declarative row-level security policies for multi-tenant applications'
  }
}

export function initCommand(): Command {
  const cmd = new Command('init')
    .description('Initialize a new Kysera project')
    .argument('[project-name]', 'Project name')
    .option('-t, --template <name>', 'Project template (basic/api/graphql/monorepo)', 'basic')
    .option('-d, --database <dialect>', 'Database dialect (postgres/mysql/sqlite)', 'postgres')
    .option('-p, --plugins <list>', 'Comma-separated list of plugins', 'timestamps,soft-delete')
    .option('--package-manager <pm>', 'Package manager (npm/pnpm/yarn/bun)', detectPackageManager())
    .option('--typescript', 'Use TypeScript', true)
    .option('--no-typescript', 'Use JavaScript')
    .option('--git', 'Initialize git repository', true)
    .option('--no-git', 'Skip git initialization')
    .option('--install', 'Install dependencies', true)
    .option('--no-install', 'Skip dependency installation')
    .action(async (projectName: string | undefined, options: InitOptions) => {
      try {
        await initProject(projectName, options)
      } catch (error) {
        if (error instanceof CLIError) {
          throw error
        }
        throw new CLIError(
          `Failed to initialize project: ${error instanceof Error ? error.message : String(error)}`,
          'INIT_ERROR'
        )
      }
    })

  return cmd
}

async function initProject(projectName: string | undefined, options: InitOptions): Promise<void> {
  if (isJsonMode()) {
    throw new CLIError('Project initialization does not support --json', 'JSON_OUTPUT_UNSUPPORTED')
  }
  const isNonInteractive = !process.stdin.isTTY || !process.stdout.isTTY
  if (!projectName) {
    requireInteractive('Project name is required in non-interactive mode')

    const answers = await group(
      {
        projectName: () =>
          text({
            message: 'Project name',
            placeholder: 'my-kysera-app',
            validate: value => {
              if (!value || value.trim() === '') {
                return 'Project name is required'
              }
              if (!/^[a-z0-9-_.]+$/i.test(value)) {
                return 'Project name can only contain letters, numbers, hyphens, underscores, and dots'
              }
              return undefined
            }
          }),
        template: () =>
          select({
            message: 'Select template',
            options: Object.entries(TEMPLATES).map(([key, template]) => ({
              label: `${template.name} - ${template.description}`,
              value: key
            }))
          }),
        database: () =>
          select({
            message: 'Select database',
            options: Object.entries(DATABASES).map(([key, db]) => ({
              label: db.name,
              value: key
            }))
          }),
        plugins: () =>
          multiselect({
            message: 'Enable plugins',
            options: Object.entries(PLUGINS).map(([key, plugin]) => ({
              label: plugin.name,
              value: key,
              hint: plugin.description
            })),
            initialValues: ['timestamps', 'soft-delete']
          }),
        packageManager: () =>
          select({
            message: 'Package manager',
            options: [
              { label: 'pnpm', value: 'pnpm' },
              { label: 'npm', value: 'npm' },
              { label: 'yarn', value: 'yarn' },
              { label: 'bun', value: 'bun' }
            ],
            initialValue: detectPackageManager()
          }),
        git: () =>
          confirm({
            message: 'Initialize git repository?',
            initialValue: true
          }),
        install: () =>
          confirm({
            message: 'Install dependencies?',
            initialValue: true
          })
      },
      {
        onCancel: () => {
          throw new CLIError('Project initialization cancelled', 'CANCELLED')
        }
      }
    )

    // Check if user cancelled
    if (isCancel(answers) || Object.values(answers).some(isCancel)) {
      throw new CLIError('Project initialization cancelled', 'CANCELLED')
    }

    projectName = answers.projectName
    options = {
      template: answers.template,
      database: answers.database,
      plugins: answers.plugins.join(','),
      packageManager: answers.packageManager,
      typescript: options.typescript,
      git: answers.git,
      install: answers.install
    }
  }

  // Validate options
  const template = options.template || 'basic'
  if (!(template in TEMPLATES)) {
    throw new CLIError(`Invalid template: ${template}`, 'INVALID_TEMPLATE', undefined, [
      'Available templates: basic, api, graphql, monorepo'
    ])
  }

  const database = options.database || 'postgres'
  if (!(database in DATABASES)) {
    throw new CLIError(`Invalid database: ${database}`, 'INVALID_DATABASE', undefined, [
      'Available databases: postgres, mysql, sqlite'
    ])
  }

  const plugins = options.plugins.split(',').filter(Boolean)
  for (const plugin of plugins) {
    if (!(plugin in PLUGINS)) {
      throw new CLIError(`Invalid plugin: ${plugin}`, 'INVALID_PLUGIN', undefined, [
        `Available plugins: ${Object.keys(PLUGINS).join(', ')}`
      ])
    }
  }

  const packageManager = options.packageManager || detectPackageManager()

  if (!['npm', 'pnpm', 'yarn', 'bun'].includes(packageManager)) {
    throw new CLIError('Choose npm, pnpm, yarn or bun', 'INVALID_PACKAGE_MANAGER')
  }

  const projectPath = resolve(process.cwd(), projectName)
  const existing = lstatSync(projectPath, { throwIfNoEntry: false })
  if (existing) {
    if (!existing.isDirectory() || (projectName !== '.' && readdirSync(projectPath).length > 0)) {
      throw new CLIError('Choose an empty project directory', 'DIRECTORY_EXISTS')
    }
    // "init ." can coexist with unrelated files. An existing registry or lockfile
    // needs a manual merge, even when the new project uses a different manager.
    const reserved = [
      '.npmrc',
      '.yarnrc',
      '.yarnrc.yml',
      'bunfig.toml',
      'pnpm-workspace.yaml',
      'pnpm-workspace.yml',
      'package-lock.json',
      'npm-shrinkwrap.json',
      'yarn.lock',
      'pnpm-lock.yaml',
      'bun.lock',
      'bun.lockb',
      'node_modules'
    ]
    if (reserved.some(file => lstatSync(join(projectPath, file), { throwIfNoEntry: false }))) {
      throw new CLIError(
        'Existing package manager configuration. Use a new directory',
        'REGISTRY_CONFLICT'
      )
    }
  }
  if (
    options.git &&
    (lstatSync(join(projectPath, '.git'), { throwIfNoEntry: false }) ||
      ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE'].some(
        name => process.env[name]
      ))
  ) {
    throw new CLIError('Git targets an existing repository. Use --no-git', 'GIT_TARGET_CONFLICT')
  }

  // Show creation message
  console.log('')

  // Use the previously defined isNonInteractive variable
  let createSpinner: ExtendedSpinnerResult | null = null
  if (!isNonInteractive) {
    createSpinner = spinner()
    createSpinner.start(`Creating project ${prism.cyan(projectName)}`)
  } else {
    console.log(`Creating project ${projectName}...`)
  }

  try {
    // Create project directory
    if (!existing) mkdirSync(projectPath, { recursive: true })

    // Generate project files based on template
    const created = generateProjectFiles(projectPath, {
      name: projectName === '.' ? 'kysera-app' : projectName,
      template,
      database,
      plugins,
      packageManager,
      typescript: options.typescript
    })

    if (createSpinner) {
      createSpinner.succeed('Project initialized successfully')
    } else {
      console.log('✓ Project initialized successfully')
    }

    // Initialize git if requested
    if (options.git) {
      let gitSpinner: ExtendedSpinnerResult | null = null
      if (!isNonInteractive) {
        gitSpinner = spinner()
        gitSpinner.start('Initializing git repository')
      } else {
        console.log('Initializing git repository...')
      }

      try {
        const { execa } = await import('execa')
        await execa('git', ['init'], { cwd: projectPath, stdio: 'ignore' })
        const local = ['--git-dir=.git', '--work-tree=.']
        await execa('git', [...local, 'add', '--', ...created], {
          cwd: projectPath,
          stdio: 'ignore'
        })
        await execa(
          'git',
          [...local, 'commit', '--only', '-m', 'Initial commit', '--', ...created],
          {
            cwd: projectPath,
            stdio: 'ignore'
          }
        )
        if (gitSpinner) {
          gitSpinner.succeed('Git repository initialized')
        } else {
          console.log('✓ Git repository initialized')
        }
      } catch (error) {
        if (gitSpinner) {
          gitSpinner.warn('Failed to initialize git repository')
        } else {
          console.log('⚠ Failed to initialize git repository')
        }
        logger.debug(`Git error: ${String(error)}`)
      }
    }

    // Install dependencies if requested
    if (options.install) {
      let installSpinner: ExtendedSpinnerResult | null = null
      if (!isNonInteractive) {
        installSpinner = spinner()
        installSpinner.start('Installing dependencies')
      } else {
        console.log('Installing dependencies...')
      }

      try {
        const { execa } = await import('execa')
        await execa(packageManager, ['install'], { cwd: projectPath, stdio: 'ignore' })
        if (installSpinner) {
          installSpinner.succeed('Dependencies installed')
        } else {
          console.log('✓ Dependencies installed')
        }
      } catch {
        installSpinner?.fail('Failed to install dependencies')
        throw new CLIError(
          `Dependency installation failed. Run ${getInstallCommand(packageManager)} in the generated project`,
          'INSTALL_FAILED'
        )
      }
    }

    // Success message
    console.log('')

    // Display security warning for database configurations with authentication
    if (database === 'postgres' || database === 'mysql') {
      console.log(prism.yellow('⚠️  SECURITY WARNING'))
      console.log(prism.yellow('   Your project uses an empty database password by default.'))
      console.log(prism.yellow('   See SECURITY.md for important security guidelines.'))
      console.log('')
    }

    const nextSteps = ['Next steps:']
    let stepNumber = 1

    if (projectName !== '.') {
      nextSteps.push(`  ${prism.gray(`${stepNumber}.`)} cd ${projectName}`)
      stepNumber++
    }

    if (database === 'postgres' || database === 'mysql') {
      nextSteps.push(`  ${prism.gray(`${stepNumber}.`)} Set DB_PASSWORD in .env file`)
      stepNumber++
    }

    nextSteps.push(`  ${prism.gray(`${stepNumber}.`)} ${packageManager} run dev`)

    const successMessage = [
      `Project: ${prism.cyan(projectName)}`,
      `Template: ${prism.cyan(template)}`,
      `Database: ${prism.cyan(database)}`,
      `Plugins: ${prism.cyan(plugins.join(', '))}`,
      '',
      ...nextSteps,
      '',
      `Documentation: ${prism.blue('https://kysera.dev/docs')}`,
      `GitHub: ${prism.blue('https://github.com/kysera-dev/kysera')}`
    ]
      .filter(Boolean)
      .join('\n')

    // In non-interactive mode, just print the message
    if (isNonInteractive) {
      console.log('✨ Project created successfully!')
      console.log('')
      console.log(successMessage)
    } else {
      // Use box in interactive mode
      box(successMessage, '✨ Project created successfully!')
    }
  } catch (error) {
    if (createSpinner) {
      createSpinner.fail('Failed to create project')
    } else {
      console.log('✗ Failed to create project')
    }
    throw error
  }
}

function generateProjectFiles(projectPath: string, config: ProjectConfig): string[] {
  const files = new Map<string, string>()
  const write: WriteProjectFile = (file, data) => {
    files.set(file, typeof data === 'string' ? data : JSON.stringify(data, null, 2))
  }
  const template = TEMPLATES[config.template as keyof typeof TEMPLATES]
  const database = DATABASES[config.database as keyof typeof DATABASES]

  const plugins = config.plugins.map((plugin): [string, string] => [
    PLUGINS[plugin as keyof typeof PLUGINS].package,
    cli.version
  ])

  // Create package.json
  const packageJson = {
    name: config.name,
    version: '0.1.0',
    description: 'A Kysera-powered application',
    type: 'module',
    scripts: {
      ...(config.typescript
        ? {
            dev: 'tsx watch src/index.ts',
            build: 'tsc',
            start: 'node dist/index.js',
            typecheck: 'tsc --noEmit',
            lint: 'eslint src --ext .ts',
            format: 'prettier --write "src/**/*.ts"'
          }
        : {
            dev: 'node --watch src/index.js',
            start: 'node src/index.js',
            lint: 'eslint src',
            format: 'prettier --write "src/**/*.js"'
          }),
      test: 'vitest',
      'test:coverage': 'vitest run --coverage',
      'migrate:up': 'kysera migrate up',
      'migrate:down': 'kysera migrate down',
      'migrate:create': config.typescript
        ? 'kysera migrate create'
        : 'kysera migrate create --no-ts'
    },
    dependencies: {
      kysely: cli.dependencies.kysely,
      '@kysera/core': cli.version,
      '@kysera/executor': cli.version,
      '@kysera/repository': cli.version,
      ...Object.fromEntries(plugins),
      ...database.dependencies,
      ...template.dependencies
    },
    devDependencies: {
      '@kysera/cli': cli.version,
      ...(config.typescript
        ? {
            // Starters use the native tsc directly and need no compiler API adapter.
            typescript: cli.devDependencies['@typescript/native'].replace(/^npm:typescript@/, ''),
            '@types/node': cli.devDependencies['@types/node'],
            tsx: '^4.23.18',
            ...database.devDependencies,
            ...('typeDependencies' in template ? template.typeDependencies : {})
          }
        : {}),
      vitest: cli.devDependencies.vitest,
      '@vitest/coverage-v8': cli.devDependencies['@vitest/coverage-v8'],
      eslint: cli.devDependencies.eslint,
      prettier: cli.devDependencies.prettier,
      ...template.devDependencies
    },
    engines: { node: cli.engines.node }
  }

  // Generate files based on template
  generateRegistryFiles(write, config)
  write('package.json', packageJson)

  // Create basic project structure
  const dirs = ['src', 'src/repositories', 'migrations', 'tests']

  if (config.template === 'api') {
    dirs.push('src/services', 'src/controllers', 'src/middleware', 'src/routes')
  } else if (config.template === 'graphql') {
    dirs.push('src/resolvers', 'src/schema', 'src/dataloaders')
  } else if (config.template === 'monorepo') {
    dirs.push(
      'apps',
      'apps/api',
      'apps/worker',
      'packages',
      'packages/database',
      'packages/repositories',
      'packages/schemas'
    )
  }

  generateConfigFiles(write, config)
  generateSourceFiles(write, config)

  // Plan the full tree first so a late conflict leaves existing projects untouched.
  const newDirs = dirs.filter(dir => {
    const target = lstatSync(join(projectPath, dir), { throwIfNoEntry: false })
    if (target && !target.isDirectory()) {
      throw new CLIError(`Cannot create project directory ${dir}`, 'DIRECTORY_EXISTS')
    }
    return !target
  })
  for (const file of files.keys()) {
    if (lstatSync(join(projectPath, file), { throwIfNoEntry: false })) {
      throw new CLIError(`Refusing to overwrite ${file}`, 'FILE_EXISTS')
    }
  }
  for (const dir of newDirs) mkdirSync(join(projectPath, dir))
  for (const [file, content] of files) {
    writeFileSync(join(projectPath, file), content, { encoding: 'utf8', flag: 'wx' })
  }
  return [...files.keys()]
}

// Use the same trust settings for CLI migrations and application queries.
function mysqlTrust(indent: string): string {
  return [
    "ssl: process.env.MYSQL_TRANSPORT === 'pinned' && process.env.MYSQL_SERVER_PUBLIC_KEY && !process.env.MYSQL_SSL_CA",
    '  ? undefined',
    '  : { ca: process.env.MYSQL_SSL_CA, rejectUnauthorized: true, verifyIdentity: true },',
    'serverPublicKey: process.env.MYSQL_SERVER_PUBLIC_KEY'
  ].join('\n' + indent)
}

function generateConfigFiles(write: WriteProjectFile, config: ProjectConfig): void {
  const configFile = config.typescript ? 'kysera.config.ts' : 'kysera.config.js'
  let databaseConfig = ''
  if (config.database === 'sqlite') {
    databaseConfig = `  database: {
    dialect: 'sqlite',
    database: process.env.DB_FILE || './database.sqlite'
  },`
  } else if (config.database === 'postgres') {
    // SECURITY: Default password is empty string instead of a hardcoded value
    // Users MUST set DB_PASSWORD in their .env file for secure deployments
    databaseConfig = `  database: {
    dialect: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || '${config.name}',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || ''
  },`
  } else if (config.database === 'mysql') {
    databaseConfig = `  database: {
    dialect: 'mysql',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    database: process.env.DB_NAME || '${config.name}',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    ${mysqlTrust('    ')}
  },`
  }

  // Plugin keys must match PluginsConfigSchema (e.g. 'soft-delete' -> softDelete);
  // tableName is omitted so the schema default ('migrations') applies
  const kyseraConfig = `export default {
${databaseConfig}
  migrations: {
    directory: './migrations'${config.typescript ? '' : ",\n    pattern: '{timestamp}_{name}.js'"}
  },
  plugins: {
    ${config.plugins
      .map(plugin => `${PLUGINS[plugin as keyof typeof PLUGINS].configKey}: { enabled: true }`)
      .join(',\n    ')}
  }
}
`

  write(configFile, kyseraConfig)

  if (config.typescript) {
    generateTypeScriptConfig(write)
  } else {
    const eslintConfig = `export default [{
  files: ['src/**/*.js'],
  rules: {
    'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    'no-unreachable': 'error'
  }
}]
`
    write('eslint.config.js', eslintConfig)
  }

  // Generate .gitignore
  const gitignore = `# Dependencies
node_modules/
.pnp
.pnp.js

# Build
dist/
build/
*.tsbuildinfo

# Environment
.env
.env.local
.env.*.local

# IDE
.vscode/
.idea/
*.swp
*.swo
.DS_Store

# Logs
logs/
*.log
npm-debug.log*
yarn-debug.log*
yarn-error.log*

# Testing
coverage/
.nyc_output/

# Database
*.sqlite
*.sqlite3
*.db
`

  write('.gitignore', gitignore)

  // Generate .env.example
  const envExample = `# Database Configuration
${
  config.database === 'postgres'
    ? `DB_HOST=localhost
DB_PORT=5432
DB_NAME=${config.name}
DB_USER=postgres
DB_PASSWORD=`
    : ''
}
${
  config.database === 'mysql'
    ? `DB_HOST=localhost
DB_PORT=3306
DB_NAME=${config.name}
DB_USER=root
DB_PASSWORD=
# TLS verifies the server using system trust by default. For a private CA,
# provide its PEM contents in MYSQL_SSL_CA. On an isolated non-TLS network,
# set MYSQL_TRANSPORT=pinned and supply MYSQL_SERVER_PUBLIC_KEY in PEM format.
# A public key does not encrypt queries. Keep TLS for production.`
    : ''
}
${config.database === 'sqlite' ? `DB_FILE=./database.sqlite` : ''}

# Application
NODE_ENV=development
PORT=3000
`

  write('.env.example', envExample)

  // Generate security warning if using database with authentication
  if (config.database === 'postgres' || config.database === 'mysql') {
    const securityWarning = `
⚠️  SECURITY WARNING ⚠️

Your project configuration uses an empty password for the database connection.
This is insecure and should ONLY be used for local development.

BEFORE DEPLOYING TO PRODUCTION:
1. Set a strong password in your .env file
2. Use environment variables for all credentials
3. Never commit .env files to version control
4. Consider using connection strings with secret management

Example secure setup:
  DB_PASSWORD=<your-strong-password-here>

For PostgreSQL, you can generate a secure password with:
  openssl rand -base64 32
`

    write('SECURITY.md', securityWarning)
  }
}

function generateTypeScriptConfig(write: WriteProjectFile): void {
  // Generate tsconfig.json
  const tsConfig = {
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      lib: ['ES2022'],
      types: ['node'],
      moduleResolution: 'bundler',
      rootDir: './src',
      outDir: './dist',
      strict: true,
      esModuleInterop: true,
      skipLibCheck: true,
      forceConsistentCasingInFileNames: true,
      resolveJsonModule: true,
      declaration: true,
      declarationMap: true,
      sourceMap: true,
      noUnusedLocals: true,
      noUnusedParameters: true,
      noImplicitReturns: true,
      noFallthroughCasesInSwitch: true
    },
    include: ['src/**/*'],
    exclude: ['node_modules', 'dist', 'tests']
  }

  write('tsconfig.json', tsConfig)
}

function generateSourceFiles(write: WriteProjectFile, config: ProjectConfig): void {
  const ext = config.typescript ? 'ts' : 'js'
  const schema = config.typescript
    ? `// Define your database schema interface
export interface Database {
  // Add your tables here
  // users: UserTable
  // posts: PostTable
}

`
    : ''
  const databaseFile = `import { Kysely, sql${config.database === 'postgres' ? ', PostgresDialect' : config.database === 'mysql' ? ', MysqlDialect' : ', SqliteDialect'} } from 'kysely'
${config.database === 'postgres' ? "import { Pool } from 'pg'" : ''}
${config.database === 'mysql' ? "import { createPool } from 'mysql2'" : ''}
${config.database === 'sqlite' ? "import SQLite from 'better-sqlite3'" : ''}

${schema}// Create database instance
export const db = new ${config.typescript ? 'Kysely<Database>' : 'Kysely'}({
  dialect: ${
    config.database === 'postgres'
      ? `new PostgresDialect({
    pool: new Pool({
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT) || 5432,
      database: process.env.DB_NAME || '${config.name}',
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || ''
    })
  })`
      : config.database === 'mysql'
        ? `new MysqlDialect({
    pool: createPool({
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT) || 3306,
      database: process.env.DB_NAME || '${config.name}',
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      ${mysqlTrust('      ')}
    })
  })`
        : `new SqliteDialect({
    database: new SQLite(process.env.DB_FILE || './database.sqlite')
  })`
  }
})

// A new database has no application tables or migration history yet.
export async function checkConnection()${config.typescript ? ': Promise<void>' : ''} {
  await sql\`SELECT 1\`.execute(db)
}
`

  write(`src/database.${ext}`, databaseFile)

  let indexFile = ''

  if (config.template === 'basic' || config.template === 'monorepo') {
    indexFile = `import { checkConnection, db } from './database.js'

try {
  await checkConnection()
  console.log('✅ Database connected successfully!')

  // Your application logic here
} catch (error) {
  console.error('❌ Application error:', error)
  process.exitCode = 1
} finally {
  await db.destroy()
}
`
  } else if (config.template === 'api') {
    const expressImport = config.typescript
      ? "import express, { type ErrorRequestHandler } from 'express'"
      : "import express from 'express'"
    indexFile = `${expressImport}
import cors from 'cors'
import helmet from 'helmet'
import compression from 'compression'
import { checkConnection } from './database.js'

const app = express()
const PORT = process.env.PORT || 3000

// Middleware
app.use(helmet())
app.use(cors())
app.use(compression())
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// Routes
app.get('/health', async (_req, res) => {
  try {
    await checkConnection()
    res.json({ status: 'healthy', timestamp: new Date().toISOString() })
  } catch {
    res.status(503).json({ status: 'unhealthy' })
  }
})

// Error handling
const handleError${config.typescript ? ': ErrorRequestHandler' : ''} = (err, _req, res, _next) => {
  console.error(err)
  res.status(500).json({ error: 'Internal server error' })
}
app.use(handleError)

// Start server
app.listen(PORT, () => {
  console.log(\`🚀 Server running on http://localhost:\${PORT}\`)
})
`
  } else if (config.template === 'graphql') {
    indexFile = `import { ApolloServer } from '@apollo/server'
import { startStandaloneServer } from '@apollo/server/standalone'
import { checkConnection } from './database.js'

// Type definitions
const typeDefs = \`#graphql
  type Query {
    health: Health!
  }

  type Health {
    status: String!
    timestamp: String!
  }
\`

// Resolvers
const resolvers = {
  Query: {
    health: async () => {
      try {
        await checkConnection()
        return {
          status: 'healthy',
          timestamp: new Date().toISOString()
        }
      } catch {
        return {
          status: 'unhealthy',
          timestamp: new Date().toISOString()
        }
      }
    }
  }
}

// Create server
const server = new ApolloServer({
  typeDefs,
  resolvers
})

// Start server
const { url } = await startStandaloneServer(server, {
  listen: { port: Number(process.env.PORT) || 4000 }
})

console.log(\`🚀 GraphQL server ready at \${url}\`)
`
  }

  write(`src/index.${ext}`, indexFile)

  const run = `${config.packageManager} run`
  const buildOrStart = config.typescript ? 'build' : 'start'
  const readme = `# ${config.name}

A Kysera-powered application.

## Getting Started

### Prerequisites

- Node.js ${cli.engines.node}
- ${config.database === 'postgres' ? 'PostgreSQL' : config.database === 'mysql' ? 'MySQL' : 'SQLite'}

### Installation

\`\`\`bash
${config.packageManager} install
\`\`\`

### Development

\`\`\`bash
${config.packageManager} run dev
\`\`\`

### ${config.typescript ? 'Build' : 'Start'}

\`\`\`bash
${run} ${buildOrStart}
\`\`\`

### Testing

\`\`\`bash
${config.packageManager} test
\`\`\`

## Database Migrations

The CLI reads \`kysera.config.${ext}\`. Export the same database environment variables
for the application in \`src/index.${ext}\`.

Create a new migration:
\`\`\`bash
${config.typescript ? 'kysera migrate create <name>' : `${run} migrate:create create_posts`}
\`\`\`

Run migrations:
\`\`\`bash
${config.typescript ? 'kysera migrate up' : `${run} migrate:up`}
\`\`\`

Rollback migrations:
\`\`\`bash
${config.typescript ? 'kysera migrate down' : `${run} migrate:down`}
\`\`\`

## Documentation

- [Kysera Documentation](https://kysera.dev/docs)
- [GitHub Repository](https://github.com/kysera-dev/kysera)

## License

MIT
`

  write('README.md', readme)
}

function detectPackageManager(): string {
  // Check for lock files
  if (existsSync('pnpm-lock.yaml')) return 'pnpm'
  if (existsSync('yarn.lock')) return 'yarn'
  if (existsSync('package-lock.json')) return 'npm'
  if (existsSync('bun.lock') || existsSync('bun.lockb')) return 'bun'

  // Check npm_config_user_agent
  const userAgent = process.env.npm_config_user_agent ?? ''
  if (userAgent.includes('pnpm')) return 'pnpm'
  if (userAgent.includes('yarn')) return 'yarn'
  if (userAgent.includes('bun')) return 'bun'

  // Default to pnpm as it's preferred
  return 'pnpm'
}

function getInstallCommand(packageManager: string): string {
  switch (packageManager) {
    case 'pnpm':
      return 'pnpm install'
    case 'yarn':
      return 'yarn install'
    case 'bun':
      return 'bun install'
    default:
      return 'npm install'
  }
}
