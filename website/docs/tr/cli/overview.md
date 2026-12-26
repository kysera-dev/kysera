---
title: "CLI Genel Bakış"
description: "Kysera CLI aracına genel bakış ve kurulum"
slug: "/tr/docs/cli/overview"
locale: "tr"
canonicalId: "cli/overview"
canonicalSha256: "caf87be05c025e6a"
---

# Kysera CLI {#kysera-cli}

Kysera için komut satırı arayüzü — veritabanı yönetimi, migrasyonlar, kod üretimi ve daha fazlası.

## Kurulum {#installation}

CLI için Node.js 22.18 veya sonraki bir sürümünü kullanın. Proje kök dizininde [Omnitron kayıt defterini](/tr/docs/getting-started#prerequisites) yapılandırın. Bu kayıt defteri `@xec-sh/kit` paketini de sağlar ve üçüncü taraf bağımlılıkları vekil (proxy) olarak sunar. Paketleri okumak için oturum açmanız gerekmez.

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.7
npm exec -- kysera --version
npm exec -- kysera --help
```

## Hızlı Başlangıç {#quick-start}

Bu komutları yapılandırılmış projeden çalıştırın. Başlangıç şablonu kendi kayıt defteri ayarlarını oluşturur. Yeni bir dizin ve boş bir geliştirme veritabanı kullanın. Bağımlılıkları yüklemeden önce dosyaları incelemek için `--no-install` bayrağını ekleyin ve ardından oluşturulan projede `npm install` komutunu çalıştırın.

```bash
npm exec -- kysera init my-app --database postgres --package-manager npm --no-git
cd my-app
cp .env.example .env
# Set credentials and DB_NAME in .env for an existing PostgreSQL database.
npm exec -- kysera doctor

npm exec -- kysera migrate create add_users_table
# Implement up and down in the generated migration to create and drop users.
npm exec -- kysera migrate up

# Generate database types, then CRUD operations for the users table.
npm exec -- kysera generate database
npm exec -- kysera generate crud users
npm exec -- kysera health check
```

## Genel Seçenekler {#global-options}

```
--version              Show CLI version
--verbose              Detailed output
--quiet                Minimal output
--dry-run              Preview when the selected command supports it
--config <path>        Custom configuration file
--json                 Output as JSON
--no-color             Disable colors
--env <environment>    Set environment (default: development)
-h, --help             Display help
```

Genel bayraklar alt komutun **hem önünde hem de arkasında** tanınır — `kysera --json migrate status` ve `kysera migrate status --json` aynı şekilde davranır. Bir alt komut aynı bayrağı kendisi tanımladığında, alt komutta verilen değer geçerli olur.

Kök komut, `-v` ve `-q` gibi tek harfli kısaltmaların her zaman çağırdığınız alt komuta ait olabilmesi için `--version` ve `--quiet` bayraklarını bilerek yalnızca uzun biçimli bayrak olarak kaydeder: `kysera migrate status -v` ayrıntılı çıktıyı etkinleştirir ve `kysera query analyze -q "SELECT 1"` sorguyu iletir.

## CLI Sözleşmeleri {#cli-contracts}

Bunlar her komutta geçerlidir — bunlara güvenerek betikler yazabilirsiniz:

- **stdout veridir, stderr tanılamadır.** Sonuçlar (JSON, tablolar, üretilen SQL) stdout'a gider; ilerleme notları, uyarılar ve hatalar stderr'e gider. `kysera migrate list --json > list.json` asla yükleme göstergesi (spinner) gürültüsünü yakalamaz.
- **JSON bir çıktı biçimidir, onay değildir.** JSON sonucu döndüren komutlar bunu stdout üzerinden verir; hatalar ise stderr üzerinde bir JSON belgesi (`{ "error": { name, message, code, suggestions } }`) kullanır. Etkileşimli düzenleme JSON modunda çalışamaz; `init --json` proje iskelesi oluşturmanın JSON sonuç sözleşmesi olmadığı için yazma işleminden önce başarısız olur.
- **Çıkış kodları.** Başarıda `0`, herhangi bir hatada `1`. `--help` ve `--version` `0` ile çıkar. `kysera doctor` hiçbir kontrol başarısız olmadığında `0` ile çıkar (uyarılara izin verilir).
- **Onay açıktır.** Korumalı şema oluşturma/klonlama, temizleme (purge), denetim (audit) geri yükleme, toplu eklenti değişiklikleri, yapılandırma sıfırlamaları ve otomatik düzeltmeler açık bir onay gerektirir. Her iki TTY akışı olmadan veya JSON modunda, `--force` verilmediği sürece `CONFIRMATION_REQUIRED` hatasıyla başarısız olurlar. Reddetme ve istem iptali hiçbir zaman onay yerine geçmez.
- **Deneme çalıştırması (dry-run) desteği beyan edilir.** Seçilen komut yardım çıktısında `--dry-run` seçeneğini listelemelidir; aksi halde `DRY_RUN_UNSUPPORTED` yürütmeyi eyleminden önce durdurur. Migrasyonlar ve audit/RLS üreticileri yazma işlemi olmadan önizlemeler uygular.
- **Başlangıç.** Komut ağacı hemen (eagerly) kaydedilir ve ağır bağımlılıklar gerektiğinde (lazily) yüklenir.
- **Paketten sürüm bilgisi.** `kysera --version` `@kysera/cli` paket sürümünü raporlar.

## Komut Grupları {#command-groups}

### [init](/tr/docs/cli/init) {#init}

Etkileşimli kurulumu başlatmak için adı atlayın veya betik tabanlı çalıştırma için bir ad ve seçenekler iletin.

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/tr/docs/cli/doctor) {#doctor}

Ortam, yapılandırma, sürücü ve veritabanı sağlığını tanılar.

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/tr/docs/cli/migrate) {#migrate}

`@kysera/migrations` üzerine kurulu veritabanı migrasyon yönetimi (danışma kilitli, sağlama toplamı doğrulamalı).

```bash
kysera migrate create <name>
kysera migrate up
kysera migrate down              # rolls back the most recent migration
kysera migrate status --json
kysera migrate list
kysera migrate baseline --all    # adopt an existing schema
kysera migrate verify            # detect drift in executed migrations
kysera migrate reset             # rollback everything (dangerous)
kysera migrate fresh             # drop all tables and re-run (dangerous)
```

### [generate](/tr/docs/cli/generate) {#generate}

Veritabanı şemasından kod üretimi (takma ad: `kysera g`).

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/tr/docs/cli/db) {#db}

Veritabanı yardımcı araçları.

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/tr/docs/cli/schema) {#schema}

Çok kiracılı (multi-tenant) mimariler için PostgreSQL şema yönetimi.

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/tr/docs/cli/health) {#health}

Sağlık izleme.

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/tr/docs/cli/test) {#test}

Test ortamı yönetimi.

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/tr/docs/cli/audit) {#audit}

Denetim günlüğü ve geçmiş takibi.

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/tr/docs/cli/rls) {#rls}

Bir `defineRLSSchema` modülünden yerel PostgreSQL Satır Düzeyinde Güvenlik (Row-Level Security).

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/tr/docs/cli/debug) {#debug}

Hata ayıklama ve performans analizi araçları.

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/tr/docs/cli/query) {#query}

Veritabanı sorgu yardımcı araçları.

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/tr/docs/cli/repository) {#repository}

Repository inceleme ve yönetimi.

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/tr/docs/cli/plugin) {#plugin}

Eklenti yönetimi ve yapılandırması.

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## Yapılandırma {#configuration}

Proje kök dizininizde `kysera.config.ts` oluşturun. Düz bir nesne dışa aktarın veya tip denetimi için [`defineConfig`](/tr/docs/cli/configuration#configuration-file) kullanın.

```typescript example
export default {
  database: {
    dialect: 'postgres',
    // Connection string or object; ${VAR} is interpolated from the environment
    connection: '${DATABASE_URL}'
    // Alternatively for postgres/mysql: host, port, database, user, password, ssl
  },
  migrations: {
    directory: './migrations'
  },
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

Ayarlar **bayraklar > ortam değişkenleri > `.env` > yapılandırma dosyası > varsayılanlar** öncelik sırasıyla çözümlenir: çalışma dizinindeki `.env` dosyası otomatik olarak yüklenir (ortamda zaten ayarlanmış değişkenleri asla geçersiz kılmaz), `DATABASE_URL` yapılandırılmış bağlantıyı geçersiz kılar ve `--config` verilmediğinde `KYSERA_CONFIG` yapılandırma dosyasını belirtir. Tam referans için [Yapılandırma](/tr/docs/cli/configuration) sayfasına bakın.

## Kabuk Tamamlamaları {#shell-completions}

bash, zsh ve fish için sekme tamamlama betikleri gerçek komut ağacından (alt komut başına seçenekler ve enum değerleri dahil tüm 15 üst düzey komut ve 61 alt komut) üretilir. Bunlar Kysera deposunda [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions) altında bulunur — kabuğunuz için uygun dosyayı alın:

```bash
# Bash — add to ~/.bashrc or ~/.bash_profile
source /path/to/kysera.bash

# Zsh
mkdir -p ~/.zsh/completions
cp kysera.zsh ~/.zsh/completions/_kysera
echo 'fpath=(~/.zsh/completions $fpath)' >> ~/.zshrc
echo 'autoload -U compinit && compinit' >> ~/.zshrc

# Fish
cp kysera.fish ~/.config/fish/completions/
```

Tamamlama, numaralandırılmış seçenek değerlerini de kapsar; örneğin `kysera init --database <TAB>` komutu `postgres mysql sqlite` seçeneklerini sunar.

## Ortam Desteği {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **Veritabanı**: PostgreSQL, MySQL, SQLite
