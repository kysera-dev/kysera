---
title: "init"
description: "Yeni bir Kysera projesi başlatın"
slug: "/tr/docs/cli/init"
locale: "tr"
canonicalId: "cli/init"
canonicalSha256: "af4ea65386270f6e"
---

# kysera init {#kysera-init}

Etkileşimli istemler veya komut satırı seçenekleri kullanarak [Kysera CLI](/tr/docs/cli/overview#installation) ile bir başlangıç projesi oluşturun. CLI, [Omnitron kayıt defteri URL'sini](/tr/docs/getting-started#prerequisites) yeni projenin `.npmrc` dosyasına yazar. Ayrıca pnpm için `pnpm-workspace.yaml` veya Yarn için `.yarnrc.yml` dosyası oluşturur. Oluşturulan ayarlar kimlik bilgisi içermez ve kullanıcı yapılandırmanıza dokunmaz.

Başlangıç projesi Node.js 22.18.0 veya daha yeni bir sürüm gerektirir. Kysera paketlerini CLI sürümüne sabitler ve Kysely ile seçilen sürücü için CLI'ın bağımlılık aralıklarını kullanır. PostgreSQL ve SQLite TypeScript şablonları kendi sürücü türlerini içerir.

Oluşturulan `checkConnection()` işlevi ilk migrasyondan önce de çalışan `SELECT 1` sorgusunu yürütür. Başarısız bir sorgu temel başlangıç projesinin sıfır olmayan bir çıkış koduyla sonlanmasına, REST sağlık (health) rotasının HTTP 503 döndürmesine ve GraphQL sağlık çözümleyicisinin `unhealthy` bildirmesine neden olur.

## Kullanım {#usage}

```bash
kysera init [project-name]
```

Bir terminalde etkileşimli kurulum için proje adını boş bırakın. Bir betikte proje adını ve seçenekleri açıkça iletin. `--json` desteklenmez ve dosyalar yazılmadan önce başarısız olur.

:::caution{title="Mevcut dizin"}
Adlandırılmış bir dizin yeni veya boş olmalıdır. `kysera init .` ilgisiz dosyalarla bir arada bulunabilir. Yazmadan önce planlanan yolları kontrol eder ve mevcut dosyaların üzerine yazmayı reddeder. Bir paket yöneticisi yapılandırması, kilit dosyası (lockfile) veya `node_modules` bulunması `REGISTRY_CONFLICT` hatasına yol açabilir. Bu durumda yeni bir dizin seçin.

Git etkinken mevcut bir `.git` dizini veya ortamdaki açık bir Git hedefi `GIT_TARGET_CONFLICT` hatasına neden olur. Başlatma işlemi yalnızca oluşturulan dosyaları commit etmeyi dener. Her iki adımı çalıştırmadan önce dosyaları incelemek için `--no-git --no-install` kullanın. Yükleyici başarısız olursa bildirilen sorunu düzeltin ve oluşturulan projede seçilen paket yöneticisinin yükleme komutunu çalıştırın.
:::

## Seçenekler {#options}

```
-t, --template <name>         Project template (default: basic)
                              Options: basic, api, graphql, monorepo
-d, --database <dialect>      Database dialect (default: postgres)
                              Options: postgres, mysql, sqlite
-p, --plugins <list>          Comma-separated plugin names
                              Default: timestamps,soft-delete
--package-manager <pm>        Package manager (npm/pnpm/yarn/bun)
--typescript                  Use TypeScript (default: true)
--no-typescript               Use JavaScript
--git                         Initialize git repository (default: true)
--no-git                      Skip git initialization
--install                     Install dependencies (default: true)
--no-install                  Skip dependency installation
```

## Şablonlar {#templates}

Aşağıdaki ağaçlar TypeScript şablonlarını gösterir. Tüm şablonlar bir veritabanı modülü ve örnek bir ortam dosyası içerir. PostgreSQL ve MySQL projeleri ayrıca `SECURITY.md` içerir.

### basic {#basic}

Çekirdek paketlerle minimal kurulum:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   └── repositories/
├── migrations/
├── tests/
├── package.json
├── tsconfig.json
├── kysera.config.ts
├── .env.example
├── .npmrc
├── .gitignore
├── README.md
└── SECURITY.md
```

### api {#api}

Express.js REST API kurulumu:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── repositories/
│   └── middleware/
├── migrations/
└── ...
```

### graphql {#graphql}

Apollo GraphQL sunucusu:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── schema/
│   ├── dataloaders/
│   ├── resolvers/
│   └── repositories/
└── ...
```

### monorepo {#monorepo}

Monorepo dizin yapısı:

```text
my-app/
├── apps/
│   ├── api/
│   └── worker/
├── packages/
│   ├── database/
│   ├── repositories/
│   └── schemas/
└── ...
```

`monorepo` şablonu için `--package-manager pnpm` seçeneği `pnpm-workspace.yaml` dosyasına `apps/*` ve `packages/*` ekler. Diğer pnpm şablonları `.` kullanır. Görev orkestrasyonu istiyorsanız kendi Turbo yapılandırmanızı ekleyin.

## Kullanılabilir Eklentiler {#available-plugins}

Seçilen paketler bağımlılık olarak eklenir ve CLI yapılandırmasında etkin olarak işaretlenir. Başlangıç projesinin `database` modülü bir Kysely örneği oluşturur. Çalışma zamanı davranışlarını etkinleştirmek için eklentileri [`createExecutor`](/tr/docs/api/executor) veya [`createORM`](/tr/docs/api/repository) ile kaydedin.

- `timestamps` - Otomatik created_at/updated_at
- `soft-delete` - Geçici silme (soft delete) işlevselliği
- `audit` - Denetim günlüğü (audit logging)
- `rls` - Satır düzeyinde güvenlik (row-level security)

## Örnekler {#examples}

### Etkileşimli Mod {#interactive-mode}

```bash
kysera init
```

### Etkileşimsiz {#non-interactive}

```bash
# API with PostgreSQL
kysera init my-app -d postgres -t api

# GraphQL with MySQL
kysera init my-app -d mysql -t graphql

# With specific plugins
kysera init my-app -p timestamps,audit,rls

# Current directory (empty)
kysera init . -d postgres --no-git
```

### JavaScript projeleri {#javascript-projects}

Kysera 0.10.7'de `--no-typescript` seçeneği ESM JavaScript kaynak dosyaları, `kysera.config.js` ve `eslint.config.js` oluşturur. `tsconfig.json` dosyasını, TypeScript derleme ve tür denetimi betiklerini ve yalnızca TypeScript'e özgü geliştirme bağımlılıklarını hariç tutar. Oluşturulan migrasyonlar `{timestamp}_{name}.js` desenini kullanır.

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

Oluşturulan `migrate:create` betiği `--no-ts` bayrağını iletir. Doğrudan CLI çağrısı için `kysera migrate create create_users --no-ts` kullanın. Uygulama `src/index.js` dosyasından çalışır ve `npm run dev` Node'un izleme (watch) modunu kullanır.

## Oluşturulan Dosyalar {#generated-files}

### kysera.config.ts {#kyseraconfigts}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'my-app',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || ''
  },
  migrations: {
    directory: './migrations'
  },
  plugins: {
    timestamps: { enabled: true },
    softDelete: { enabled: true }
  }
}
```

Migrasyon durumu varsayılan `migrations` tablosunda izlenir; yalnızca farklı bir tablo adına ihtiyacınız varsa `migrations.tableName` ayarını yapın.

### .env.example {#envexample}

```
# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=my-app
DB_USER=postgres
DB_PASSWORD=

# Application
NODE_ENV=development
PORT=3000
```

Dosyayı `.env` olarak kopyalayın ve mevcut bir veritabanı için kimlik bilgilerini ayarlayın. CLI, çalışma dizinindeki `.env` dosyasını okur ve ortamda halihazırda ayarlanmış değişkenleri korur. Bağımsız başlangıç projesi `process.env` okur. Derlenmiş bir TypeScript başlangıç projesi için Node çalıştırılırken dosyayı açıkça yükleyin.

```bash
npm run build
node --env-file=.env dist/index.js
```
