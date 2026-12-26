---
title: "Yapılandırma"
description: "CLI yapılandırma referansı"
slug: "/tr/docs/cli/configuration"
locale: "tr"
canonicalId: "cli/configuration"
canonicalSha256: "0637912703e9fc42"
---

# Yapılandırma {#configuration}

Kysera CLI yapılandırma dosyası referansı.

## Öncelik Sırası {#precedence}

Ayarlar şu sırayla çözümlenir; önceki kaynaklar önceliklidir:

1. **Komut satırı bayrakları** (`--config`, `-s/--schema`, ...)
2. **Ortam değişkenleri** (`DATABASE_URL`, `KYSERA_CONFIG`)
3. Çalışma dizinindeki **`.env` dosyası** — ortama otomatik olarak yüklenir, ancak önceden tanımlanmış değişkenlerin **üzerine asla yazmaz**
4. **Yapılandırma dosyası** (`kysera.config.ts` ve diğerleri)
5. **Yerleşik varsayılanlar**

İki ortam değişkeni özel olarak ele alınır:

- **`DATABASE_URL`** yapılandırma dosyasındaki bağlantıyı geçersiz kılar. Diyalekt yapılandırılmışsa `database.dialect` alanından alınır; aksi halde URL'den (`postgres://`/`postgresql://`, `mysql://`/`mysql2://`, `sqlite://` veya `.db`/`.sqlite` son eki) algılanır. İkisinden de bir diyalekt elde edilemezse komut bir yapılandırma hatasıyla başarısız olur.
- **`KYSERA_CONFIG`**, `--config` belirtilmediğinde yüklenecek yapılandırma dosyasının adını belirler.

## Yapılandırma Dosyası {#configuration-file}

CLI, ilk eşleşen dosyayı bulmak için önce geçerli dizini, ardından her bir üst dizini arar:

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

Bunun yerine belirli bir dosya kullanmak için `--config <path>` geçin (veya `KYSERA_CONFIG` ayarlayın). Dosya içindeki göreli yollar (`migrations.directory`, `generate.*`, `testing.*`) çalışma dizinine göre değil, yapılandırma dosyasının bulunduğu dizine göre çözümlenir.

Proje kök dizininde `kysera.config.ts` dosyasını oluşturun. Düz bir varsayılan dışa aktarma (default export) çalışır. Düzenleme sırasında tür denetimi için paketin `defineConfig` yardımcı fonksiyonunu kullanın.

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig` verilen nesneyi değiştirmeden döndürür. CLI, dosyayı yüklerken doğrular ve varsayılanları uygular. `KyseraConfigInput` girdiyi, `KyseraConfig` ise ayrıştırılmış sonucu tanımlar. Aynı paket, seed fonksiyonları için [`SeedContext`](/tr/docs/cli/db#seed-file-structure) türünü de dışa aktarır. Bu yardımcıların içe aktarılması komut ayrıştırıcısını tetiklemez.

## Tam Yapılandırma {#full-configuration}

```typescript example
export default {
  // Database connection
  database: {
    dialect: 'postgres', // postgres | mysql | sqlite

    // Primary form: connection string or object.
    // ${VAR} and $VAR are interpolated from the environment.
    connection: '${DATABASE_URL}',

    schema: 'public', // PostgreSQL schema (default: 'public')
    pool: {
      min: 2,
      max: 10
    },
    debug: false
  },

  // Migrations
  migrations: {
    directory: './migrations',
    pattern: '{timestamp}_{name}.ts',
    tableName: 'migrations', // default: 'migrations' (same as the library runner)
    lockTable: true,
    lockTimeout: 10000
  },

  // Code generation
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas',
    migrations: './migrations',
    style: {
      quotes: 'single', // single | double
      semi: false,
      indent: 2,
      trailingComma: 'es5' // none | es5 | all
    }
  },

  // Testing
  testing: {
    seeds: './tests/seeds',
    fixtures: './tests/fixtures',
    isolation: {
      useTransactions: true,
      resetSequences: true
    }
  },

  // Plugins
  plugins: {
    softDelete: {
      enabled: true,
      deletedAtColumn: 'deleted_at'
    },
    timestamps: {
      enabled: true,
      createdAtColumn: 'created_at',
      updatedAtColumn: 'updated_at'
    },
    audit: {
      enabled: false
    },
    rls: {
      enabled: false
    }
  },

  // Logging
  logging: {
    level: 'info', // debug | info | warn | error
    format: 'pretty', // pretty | json
    destinations: [{ type: 'console' }]
  },

  // Health checks
  health: {
    enabled: true,
    interval: 60000,
    slowQueryThreshold: 100
  }
}
```

## Veritabanı Yapılandırması {#database-configuration}

`connection` bir URL veya bir nesne kabul eder. Belirtilmediğinde PostgreSQL ve MySQL; `host`, `port`, `database`, `user`, `password` ve `ssl` değerlerini doğrudan `database` altından okur. Sağlanan bir bağlantı, uç nokta ve kimlik bilgileri için öncelik taşır. `DATABASE_URL` uç noktayı değiştirdiğinde MySQL yapılandırılmış güven ayarlarını korur.

### MySQL kimlik doğrulaması {#mysql-authentication}

mysql2 3.27 ile MySQL'in SHA-2 eklentileri ilk bağlantıda veya sunucu yeniden başlatıldıktan sonra tam kimlik doğrulama gerektirebilir. Uzak bir sunucu için TLS kullanın. Kysera, `ssl: true` veya bir TLS seçenekleri nesnesi ile sertifika ve ana bilgisayar adı doğrulamasını etkinleştirir. Özel bir sertifika otoritesi için `ca` değerini PEM biçimindeki güvenilir CA sertifikasının içeriğine ayarlayın.

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

Yapılandırılmış MySQL URL'si `?ssl=true` içeriyorsa, uç noktanın `DATABASE_URL` ile değiştirilmesi sertifika ve ana bilgisayar adı doğrulamasını korur.

Örneğin, `mysql://alice:p%40ss%23word@db.example.org/app?ssl=true` URL'si `p@ss#word` parolasını kullanır. Kullanıcı adını, parolayı ve veritabanı adını ayrı ayrı yüzde kodlamasıyla (percent-encode) kodlayın. Kysera her birini bir kez çözer. Anahtarları ve CA verilerini URL dışında tutun. Desteklenmeyen TLS parametreleri, devre dışı bırakılmış sertifika denetimleri ve otomatik açık anahtar alımı yapılandırma hatasına yol açar.

TLS olmayan yalıtılmış bir sunucu için RSA açık anahtarını güvenilir bir yöneticiden veya dağıtım sisteminden edinin. PEM metnini bir nesne içinde `database.serverPublicKey` veya `database.connection.serverPublicKey` olarak geçirin. Sabitleme (pinning) yalnızca parola alışverişini korur; SQL deyimleri ve sonuçlar şifrelenmeden kalır.

`kysera init` ile oluşturulan yeni MySQL projeleri varsayılan olarak doğrulanmış TLS kullanır. Oluşturulan CLI yapılandırmaları ve uygulama havuzları `MYSQL_SSL_CA` ve `MYSQL_SERVER_PUBLIC_KEY` değerlerini PEM içeriği olarak okur. TLS olmadan sabitlenmiş (pinned) kimlik doğrulama kullanmak için `MYSQL_TRANSPORT=pinned` ayarlayın, `MYSQL_SERVER_PUBLIC_KEY` sağlayın ve `MYSQL_SSL_CA` değişkenini tanımsız bırakın. Yalnızca anahtar sağlamak TLS'i etkin tutar. Mevcut projelerin kendi yapılandırmalarında bu ortam değişkenlerine açıkça atıfta bulunması gerekir.

### Bağlantı Dizesi {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

Ortam değişkenleri `${VAR}` veya `$VAR` sözdizimiyle yerleştirilir:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### Bağlantı Nesnesi {#connection-object}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: {
      host: 'localhost',
      port: 5432,
      database: 'myapp',
      user: 'postgres',
      password: process.env.DB_PASSWORD ?? '',
      ssl: true
    }
  }
}
```

### Yapılandırılmış Alanlar (PostgreSQL/MySQL) {#structured-fields-postgresqlmysql}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: 'localhost',
    port: 5432,
    database: 'myapp',
    user: 'postgres',
    password: process.env.DB_PASSWORD,
    ssl: true,
    schema: 'public', // Default schema for operations
    pool: { min: 2, max: 10 }
  }
}
```

### Şemalı PostgreSQL (Çok Kiracılı) {#postgresql-with-schema-multi-tenant}

Kiracı başına şema (schema-per-tenant) desenini kullanan çok kiracılı uygulamalar için:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="Şema Geçersiz Kılma"}
`--schema` CLI seçeneği her zaman yapılandırma dosyasındaki ayara göre önceliklidir. Bu sayede yapılandırmayı değiştirmeden farklı şemalar üzerinde işlem yapabilirsiniz:

```bash
# Run migrations on tenant schema
kysera migrate up --schema tenant_acme

# List tables in specific schema
kysera db tables --schema auth
```
:::

### MySQL {#mysql}

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'mysql',
  host: 'localhost',
  port: 3306,
  database: 'myapp',
  user: 'root',
  password: 'secret'
}
```

### SQLite {#sqlite}

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'sqlite',
  database: './data/app.db'
}
```

## Migrasyon Yapılandırması {#migrations-configuration}

<!-- doc-snippet: skip -->
```typescript
migrations: {
  directory: './migrations',        // Migration file location
  pattern: '{timestamp}_{name}.ts', // Filename pattern
  tableName: 'migrations',          // Tracking table (default: 'migrations')
  schema: 'public',                 // PostgreSQL schema for the tracking table
  lockTable: true,                  // Serialize concurrent runs via a database
                                    // advisory lock (postgres/mysql; sqlite is
                                    // single-writer anyway). false = unsafe
  lockTimeout: 10000,               // Max wait for the advisory lock, in ms
  templates: {
    create: './templates/migration.ts', // Optional custom templates
    table: './templates/table.ts'
  }
}
```

:::note
`kysera migrate create` varsayılan olarak `./migrations` dizinine yazar. Başka bir konum seçmek için `--dir` veya takma adı `--directory` seçeneğini belirleyin. Açıkça belirtilen `--dir` önceliklidir ve bu komut `migrations.directory` ayarını yok sayar. Diğer tüm migrate komutları yapılandırmaya uyar.
:::

## Kod Üretimi {#code-generation}

<!-- doc-snippet: skip -->
```typescript
generate: {
  repositories: './src/repositories', // Repository output directory
  models: './src/models',             // Model output directory
  schemas: './src/schemas',           // Zod schema output directory
  migrations: './migrations',         // Generated migration directory
  style: {
    quotes: 'single',
    semi: false,
    indent: 2,
    trailingComma: 'es5'
  },
  templates: {
    repository: './templates/repository.ts', // Optional custom templates
    model: './templates/model.ts',
    schema: './templates/schema.ts'
  }
}
```

## Test Yapılandırması {#testing-configuration}

<!-- doc-snippet: skip -->
```typescript
testing: {
  database: '${TEST_DATABASE_URL}', // Optional dedicated test database
  seeds: './tests/seeds',
  fixtures: './tests/fixtures',
  isolation: {
    useTransactions: true,            // Wrap tests in rolled-back transactions
    truncateTables: ['users', 'posts'], // Tables to truncate between tests
    resetSequences: true              // Reset auto-increment sequences
  }
}
```

## Eklenti Yapılandırması {#plugin-configuration}

Eklenti anahtarları `softDelete`, `timestamps`, `audit` ve `rls` şeklindedir.

### Geçici Silme {#soft-delete}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  softDelete: {
    enabled: true,
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']      // Only these tables
  }
}
```

### Zaman Damgaları {#timestamps}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  timestamps: {
    enabled: true,
    createdAtColumn: 'created_at',
    updatedAtColumn: 'updated_at',
    dateFormat: 'iso'               // iso | unix | date
  }
}
```

### Denetim {#audit}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  audit: {
    enabled: true,
    auditTable: 'audit_logs',
    excludeTables: ['audit_logs', 'sessions']
  }
}
```

### Satır Düzeyi Güvenlik {#row-level-security}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  rls: {
    enabled: true,
    bypassRoles: ['admin'],
    requireContext: true,
    defaultDeny: true
  }
}
```

## Günlükleme Yapılandırması {#logging-configuration}

<!-- doc-snippet: skip -->
```typescript
logging: {
  level: 'info',    // debug | info | warn | error
  format: 'pretty', // pretty | json
  destinations: [
    { type: 'console' },
    { type: 'file', path: './logs/kysera.log' }
  ],
  queries: {
    enabled: false,
    slowQueryThreshold: 100, // ms
    includeParams: false
  }
}
```

## Sağlık Yapılandırması {#health-configuration}

<!-- doc-snippet: skip -->
```typescript
health: {
  enabled: true,
  interval: 60000,          // Check interval in ms
  slowQueryThreshold: 100,  // ms
  collectMetrics: true,
  metricsRetention: 3600000 // ms
}
```

## Ortam Değişkenleri {#environment-variables}

Hassas veriler için ortam değişkenlerini kullanın — bunu TypeScript yapılandırmasında `process.env` aracılığıyla veya bağlantı dizelerinde `${VAR}` yerleştirmesiyle yapabilirsiniz:

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title=".env otomatik olarak yüklenir"}
Başlangıçta CLI, geçerli çalışma dizinindeki bir `.env` dosyasını (varsa) yükler; böylece hem `${VAR}` yerleştirmesi hem de TypeScript yapılandırmasındaki `process.env` bu değerleri görür. Gerçek ortamda halihazırda tanımlı olan değişkenlerin üzerine `.env` tarafından **asla yazılmaz** — CI tarafından sağlanan değerler her zaman önceliklidir.
:::

En hızlı sıfır yapılandırmalı kurulum genellikle dosyada hiç `connection` tanımlamamaktır:

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL`, yapılandırma dosyasında belirtilen bağlantıyı geçersiz kılar (bkz. [Öncelik Sırası](#precedence)).

## Birden Fazla Ortam {#multiple-environments}

Yerel veritabanı adlarını açıkça belirtin. Yapılandırmayı indekslemeden önce bilinmeyen bir `NODE_ENV` değerini reddedin ve üretim ana bilgisayarını (host) ve veritabanı adını yalnızca üretim ortamında zorunlu kılın.

```typescript example standalone
import { defineConfig } from '@kysera/cli'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error('Missing ' + name)
  return value
}

const env = process.env['NODE_ENV'] ?? 'development'
if (env !== 'development' && env !== 'test' && env !== 'production') {
  throw new Error('Unsupported NODE_ENV: ' + env)
}

const local = {
  development: { host: 'localhost', database: 'myapp_dev' },
  test: { host: 'localhost', database: 'myapp_test' }
}

export default defineConfig({
  database: {
    dialect: 'postgres',
    ...(env === 'production'
      ? { host: required('DB_HOST'), database: required('DB_NAME') }
      : local[env]),
    user: required('DB_USER'),
    password: required('DB_PASSWORD')
  }
})
```

## TypeScript Yapılandırması {#typescript-configuration}

Yapılandırma dosyası TypeScript kullanır. `tsconfig.json` dosyanızın bunu desteklediğinden emin olun:

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## CLI Geçersiz Kılmaları {#cli-overrides}

Komut satırı seçenekleri yapılandırma dosyasını geçersiz kılar:

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
