---
title: "repository"
description: "Repository inceleme ve yönetimi"
slug: "/tr/docs/cli/repository"
locale: "tr"
canonicalId: "cli/repository"
canonicalSha256: "50f71fc71e18541f"
---

# kysera repository {#kysera-repository}

Repository sınıflarınızı analiz etmek ve doğrulamak için repository inceleme ve yönetim araçları.

## Komutlar {#commands}

| Komut      | Açıklama                                        |
| ---------- | ----------------------------------------------- |
| `list`     | Projedeki tüm repository sınıflarını listeler   |
| `inspect`  | Bir repository'yi ayrıntılı olarak inceler      |
| `validate` | Şemaları veritabanına göre doğrular             |
| `methods`  | Kullanılabilir repository metotlarını gösterir  |

## list {#list}

Projede bulunan tüm repository sınıflarını listeler.

```bash
kysera repository list [options]
```

### Seçenekler {#options}

| Seçenek                  | Açıklama                                                     |
| ------------------------ | ------------------------------------------------------------ |
| `-d, --directory <path>` | Taranacak dizin (varsayılan: src)                            |
| `-p, --pattern <glob>`   | Eşleştirilecek dosya deseni (varsayılan: \**/*Repository.ts) |
| `--show-methods`         | Repository metotlarını gösterir                              |
| `--show-schemas`         | Varlık (entity) şemalarını gösterir                          |
| `--json`                 | JSON olarak çıktı verir                                      |
| `--config <path>`        | Yapılandırma dosyasının yolu                                 |

### Örnekler {#examples}

```bash
# List all repositories
kysera repository list

# List with method details
kysera repository list --show-methods

# List with schema information
kysera repository list --show-schemas

# Scan a different directory
kysera repository list --directory lib

# Custom file pattern
kysera repository list --pattern "**/*Repo.ts"

# Output as JSON for scripting
kysera repository list --json
```

### Çıktı {#output}

**Tablo Görünümü (varsayılan):**

| Repository     | Tablo | Yol                         | Metotlar | Özellikler |
| -------------- | ----- | --------------------------- | -------- | ---------- |
| UserRepository | users | src/repos/UserRepository.ts | 12       | V P S      |

Özellik göstergeleri:

- `V` - Doğrulama içerir (Zod/Valibot)
- `P` - Sayfalama (pagination) içerir
- `S` - Geçici silme (soft delete) içerir

**Ayrıntılı Görünüm (`--show-methods` veya `--show-schemas` ile):**

```
UserRepository
  Path: src/repos/UserRepository.ts
  Table: users
  Entity: UserEntity
  Stats:
    Lines: 150
    Methods: 12
    [OK] Has validation
    [OK] Has pagination
    [OK] Has soft delete

  Methods:
    * findById()
    * findByEmail()
    * create()
    * update()
    ...
```

### Özet {#summary}

Komut şunları gösteren bir özet sunar:

- Bulunan toplam repository sayısı
- Doğrulama içerenlerin yüzdesi
- Sayfalama içerenlerin yüzdesi
- Geçici silme içerenlerin yüzdesi

## inspect {#inspect}

Belirli bir repository'yi ayrıntılı olarak inceler.

```bash
kysera repository inspect [options]
```

Repository `-f/--file` veya `-c/--className` ile seçilir — konumsal (positional) argüman yoktur.

### Seçenekler {#options-1}

| Seçenek                  | Açıklama                                |
| ------------------------ | --------------------------------------- |
| `-f, --file <path>`      | İncelenecek repository dosyası          |
| `-c, --className <name>` | Repository sınıf adı                    |
| `--show-ast`             | Soyut sözdizimi ağacını (AST) gösterir  |
| `--show-dependencies`    | Bağımlılık grafiğini gösterir           |
| `--show-complexity`      | Karmaşıklık metriklerini gösterir       |
| `--show-database`        | Veritabanı tablosu bilgilerini gösterir |
| `--json`                 | JSON olarak çıktı verir                 |
| `--config <path>`        | Yapılandırma dosyasının yolu            |

### Örnekler {#examples-1}

```bash
# Inspect by class name
kysera repository inspect -c UserRepository

# Inspect a specific file
kysera repository inspect -f src/repos/UserRepository.ts

# Include dependency graph and complexity metrics
kysera repository inspect -c UserRepository --show-dependencies --show-complexity

# Cross-check against the database table
kysera repository inspect -c UserRepository --show-database
```

### Çıktı {#output-1}

İnceleme şunları sağlar:

- Dosya yolu ve konumu
- Tablo adı
- Varlık (entity) türü
- İmzalarıyla birlikte tüm metotlar
- Bağımlılıklar
- Kullanılan eklentiler
- Doğrulama şeması ayrıntıları

## validate {#validate}

Repository şemalarını gerçek veritabanı şemasına göre doğrular.

```bash
kysera repository validate [options]
```

### Seçenekler {#options-2}

| Seçenek                  | Açıklama                                                     |
| ------------------------ | ------------------------------------------------------------ |
| `-d, --directory <path>` | Taranacak dizin (varsayılan: src)                            |
| `-p, --pattern <glob>`   | Eşleştirilecek dosya deseni (varsayılan: \**/*Repository.ts) |
| `--fix`                  | Sorunları düzeltmeyi dener                                   |
| `--force`                | Otomatik düzeltmeleri onay istemeden uygular                 |
| `--strict`               | Katı doğrulama (uyarılarda başarısız olur)                   |
| `--show-details`         | Ayrıntılı doğrulama sonuçlarını gösterir                     |
| `--json`                 | JSON olarak çıktı verir                                      |
| `--config <path>`        | Yapılandırma dosyasının yolu                                 |

### Örnekler {#examples-2}

```bash
# Validate all repositories
kysera repository validate

# Strict validation with details
kysera repository validate --strict --show-details

# Validate a different directory
kysera repository validate -d lib

# Attempt automatic fixes
kysera repository validate --fix
```

### Doğrulama Kontrolleri {#validation-checks}

Doğrulayıcı şunları kontrol eder:

| Kontrol                          | Açıklama                                                    |
| -------------------------------- | ----------------------------------------------------------- |
| Sütun varlığı                    | Şema özellikleri veritabanı sütunlarıyla eşleşir            |
| Tür uyumluluğu                   | TypeScript türleri SQL türleriyle eşleşir                   |
| Boş bırakılabilir alanlar        | İsteğe bağlı özellikler NULL kısıtlamalarıyla eşleşir       |
| Birincil anahtarlar              | ID alanları birincil anahtar tanımıyla eşleşir              |
| Yabancı anahtarlar               | Referanslar yabancı anahtar kısıtlamalarıyla eşleşir        |

### Çıktı {#output-2}

```
Validating repositories against database schema...

UserRepository → users
  [OK] All 8 columns match

OrderRepository → orders
  [WARN] Column 'shipping_address' is nullable in DB but required in schema
  [ERR] Column 'legacy_id' exists in DB but not in schema

ProductRepository → products
  [OK] All 12 columns match

Summary:
  Validated: 3 repositories
  Passed: 2
  Warnings: 1
  Errors: 1
```

## methods {#methods}

Tüm repository'lerdeki kullanılabilir metotları gösterir.

```bash
kysera repository methods [options]
```

### Seçenekler {#options-3}

| Seçenek                   | Açıklama                                                              |
| ------------------------- | --------------------------------------------------------------------- |
| `-r, --repository <name>` | Repository sınıf adı                                                  |
| `-f, --file <path>`       | Repository dosya yolu                                                 |
| `-g, --group-by <type>`   | Gruplama ölçütü: visibility, type, category (varsayılan: visibility)  |
| `--filter <pattern>`      | Metotları ad desenine göre filtreler                                  |
| `--show-signatures`       | Tam metot imzalarını gösterir                                         |
| `--show-examples`         | Kullanım örneklerini gösterir                                         |
| `--show-complexity`       | Karmaşıklık metriklerini gösterir                                     |
| `--markdown`              | Markdown belgesi olarak çıktı verir                                   |
| `--json`                  | JSON olarak çıktı verir                                               |
| `--config <path>`         | Yapılandırma dosyasının yolu                                          |

### Örnekler {#examples-3}

```bash
# List all methods
kysera repository methods

# Show full signatures
kysera repository methods --show-signatures

# Filter by pattern
kysera repository methods --filter "find*"

# Group by method type
kysera repository methods --group-by type

# Methods of a single repository, as markdown docs
kysera repository methods -r UserRepository --markdown
```

### Çıktı {#output-3}

**Varsayılan görünüm:**

```
Repository Methods

UserRepository:
  • findById
  • findByEmail
  • findActive
  • create
  • update
  • delete
  • softDelete

OrderRepository:
  • findById
  • findByUser
  • findByStatus
  • create
  • updateStatus
  ...
```

**İmzalarla birlikte:**

```
UserRepository:
  • findById(id: string): Promise<User | null>
  • findByEmail(email: string): Promise<User | null>
  • create(data: CreateUserInput): Promise<User>
  ...
```

## Kullanım Senaryoları {#use-cases}

### Kod İncelemesi {#code-review}

```bash
# Check repository coverage
kysera repository list

# Verify validation is in place
kysera repository list --show-schemas
```

### Veritabanı Senkronizasyonu {#database-sync}

```bash
# Check for schema drift
kysera repository validate

# Get fix suggestions after migration
kysera repository validate --fix
```

### Dokümantasyon {#documentation}

```bash
# Generate method inventory
kysera repository methods --file src/repositories/UserRepository.ts --json > repository-methods.json

# Export repository details
kysera repository list --json --show-methods > repositories.json
```

### Ekibe Katılım (Onboarding) {#onboarding}

```bash
# Understand available queries
kysera repository methods --filter "find*"

# Inspect specific repository
kysera repository inspect -c UserRepository
```

## Yapılandırma {#configuration}

Repository komutları, `-d/--directory` ile verilen dizini (varsayılan: `src`) `-p/--pattern` glob deseniyle (varsayılan: `**/*Repository.ts`) tarar. Üretilen kodun çıktı konumları `kysera.config.ts` dosyasının `generate` bölümünden alınır:

```typescript example
export default {
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

## Ayrıca Bakınız {#see-also}

- [Generate Komutları](/tr/docs/cli/generate) - Repository kodu üretin
- [@kysera/repository](/tr/docs/api/repository) - Repository API'si
- [Repository Deseni](/tr/docs/core-concepts/repository-pattern) - Repository kavramları
