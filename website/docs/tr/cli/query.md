---
title: "query"
description: "Veritabanı sorgu yardımcı programları ve araçları"
slug: "/tr/docs/cli/query"
locale: "tr"
canonicalId: "cli/query"
canonicalSha256: "11a9634594461de0"
---

# kysera query {#kysera-query}

Zaman damgası tabanlı sorgular, geçici olarak silinmiş (soft-deleted) kayıtlar ve sorgu analizi için veritabanı sorgu yardımcı araçları.

## Komutlar {#commands}

| Komut          | Açıklama                                           |
| -------------- | -------------------------------------------------- |
| `by-timestamp` | Zaman damgası aralıklarına göre kayıtları sorgular |
| `soft-deleted` | Geçici olarak silinmiş kayıtları yönetir           |
| `analyze`      | Sorgu performansını analiz eder                    |
| `explain`      | Sorgu yürütme planını gösterir                     |

## by-timestamp {#by-timestamp}

Esnek tarih aralıklarıyla kayıtları zaman damgasına göre sorgular.

```bash
kysera query by-timestamp [options]
```

### Seçenekler {#options}

| Seçenek               | Açıklama                                                |
| --------------------- | ------------------------------------------------------- |
| `-t, --table <name>`  | Sorgulanacak tablo adı (zorunlu)                        |
| `-c, --column <name>` | Zaman damgası sütun adı (varsayılan: created_at)        |
| `--from <date>`       | Başlangıç tarihi (ISO biçimi)                           |
| `--to <date>`         | Bitiş tarihi (ISO biçimi)                               |
| `--last <duration>`   | Son N saat/gün/hafta/ay (örn. 24h, 7d, 2w, 1m)          |
| `--order <dir>`       | Sıralama yönü: asc veya desc (varsayılan: desc)         |
| `-l, --limit <n>`     | Sonuçları sınırlar (varsayılan: 100)                    |
| `--json`              | JSON olarak çıktı verir                                 |
| `--config <path>`     | Yapılandırma dosyasının yolu                            |

### Süre Biçimi {#duration-format}

`--last` seçeneği şu biçimleri kabul eder:

- `Nh` - Son N saat (örn. `24h`)
- `Nd` - Son N gün (örn. `7d`)
- `Nw` - Son N hafta (örn. `2w`)
- `Nm` - Son N ay (örn. `1m`)

### Örnekler {#examples}

```bash
# Query users created in the last 24 hours
kysera query by-timestamp --table users --last 24h

# Query orders from last 7 days
kysera query by-timestamp --table orders --last 7d

# Query with specific date range
kysera query by-timestamp --table posts \
  --from "2025-01-01" \
  --to "2025-01-31"

# Query by updated_at column
kysera query by-timestamp --table products \
  --column updated_at \
  --last 1w

# Query oldest first
kysera query by-timestamp --table logs --last 24h --order asc

# Output as JSON
kysera query by-timestamp --table events --last 1h --json
```

### Çıktı {#output}

Sonuçlar, sorgulanan tablodaki tüm sütunları gösteren biçimlendirilmiş bir tabloda görüntülenir. NULL değerler gri renkte gösterilir, tarihler ISO dizeleri (string) olarak biçimlendirilir.

## soft-deleted {#soft-deleted}

@kysera/soft-delete eklentisini kullanarak tablolardaki geçici olarak silinmiş kayıtları yönetin.

```bash
kysera query soft-deleted [options]
```

### Seçenekler {#options-1}

| Seçenek               | Açıklama                                              |
| --------------------- | ----------------------------------------------------- |
| `-t, --table <name>`  | Sorgulanacak tablo adı (zorunlu)                      |
| `-c, --column <name>` | Geçici silme sütun adı (varsayılan: deleted_at)       |
| `-r, --restore <id>`  | Geçici olarak silinmiş bir kaydı ID ile geri yükler   |
| `--purge`             | Geçici olarak silinmiş tüm kayıtları kalıcı olarak siler |
| `--force`             | Kalıcı silme için onayı atlar                         |
| `-l, --limit <n>`     | Sonuçları sınırlar (varsayılan: 100)                  |
| `--json`              | JSON olarak çıktı verir                               |
| `--config <path>`     | Yapılandırma dosyasının yolu                          |
| `-s, --schema <name>` | PostgreSQL şema adı (varsayılan: public)              |

### Örnekler {#examples-1}

```bash
# List soft-deleted users
kysera query soft-deleted -t users

# List soft-deleted records with custom column
kysera query soft-deleted -t users -c deleted_at

# Restore a specific record
kysera query soft-deleted -t users --restore 123

# Purge all soft-deleted records (with confirmation)
kysera query soft-deleted -t users --purge

# Purge without confirmation
kysera query soft-deleted -t users --purge --force
```

## analyze {#analyze}

Sorgu performansını analiz eder ve iyileştirme fırsatlarını belirler.

```bash
kysera query analyze [options]
```

Sorgu `-q/--query` ile verilir veya `-f/--file` ile bir dosyadan okunur — konumsal (positional) argüman yoktur.

### Seçenekler {#options-2}

| Seçenek                  | Açıklama                                                          |
| ------------------------ | ----------------------------------------------------------------- |
| `-q, --query <sql>`      | Analiz edilecek SQL sorgusu                                       |
| `-f, --file <path>`      | Sorguyu dosyadan okur                                             |
| `--format <type>`        | Çıktı biçimi: simple, detailed, json (varsayılan: simple)         |
| `-i, --show-indexes`     | Dizin (index) kullanım bilgilerini gösterir                       |
| `-s, --show-statistics`  | Tablo istatistiklerini gösterir                                   |
| `--suggestions`          | İyileştirme önerilerini gösterir (varsayılan: true)               |
| `-b, --benchmark <n>`    | Sorguyu N kez kıyaslar (benchmark) (varsayılan: 1)                |
| `--json`                 | Sonuçları JSON olarak çıktı verir (`--format json` ile aynı)      |
| `-c, --config <path>`    | Yapılandırma dosyasının yolu                                      |

### Örnekler {#examples-2}

```bash
# Analyze a SELECT query
kysera query analyze -q "SELECT * FROM users WHERE status = 'active'"

# Analyze a query stored in a file
kysera query analyze -f ./queries/dashboard.sql

# Detailed report with index usage and statistics
kysera query analyze -q "SELECT * FROM orders" --format detailed -i -s

# Benchmark the query 10 times
kysera query analyze -q "SELECT * FROM users" -b 10

# Machine-readable output
kysera query analyze -q "SELECT * FROM users" --format json
```

### Çıktı {#output-1}

Analiz şunları içerir:

- Sorgu türü tespiti
- Tablo referansları
- Dizin (index) kullanım önerileri
- Olası performans sorunları
- İyileştirme önerileri

## explain {#explain}

Veritabanından sorgu yürütme planını gösterir.

```bash
kysera query explain [options]
```

`analyze` gibi, sorgu `-q/--query` ile verilir veya `-f/--file` ile alınır — konumsal (positional) argüman yoktur.

### Seçenekler {#options-3}

| Seçenek               | Açıklama                                                             |
| --------------------- | -------------------------------------------------------------------- |
| `-q, --query <sql>`   | Açıklanacak (explain) SQL sorgusu                                    |
| `-f, --file <path>`   | Sorguyu dosyadan okur                                                |
| `-a, --analyze`       | Sorguyu çalıştırır ve gerçek süreleri gösterir (EXPLAIN ANALYZE)     |
| `-v, --verbose`       | Ayrıntılı çıktı gösterir                                             |
| `--format <type>`     | Çıktı biçimi: text, json, tree, yaml (varsayılan: text)              |
| `--buffers`           | Tampon (buffer) kullanımını gösterir (PostgreSQL)                    |
| `--costs`             | Maliyet tahminlerini gösterir (varsayılan: true)                     |
| `--timing`            | Zamanlama bilgilerini gösterir (varsayılan: true)                    |
| `--summary`           | Sonda bir özet gösterir (varsayılan: true)                           |
| `--json`              | Sonuçları JSON olarak çıktı verir (`--format json` ile aynı)         |
| `-c, --config <path>` | Yapılandırma dosyasının yolu                                         |
| `-s, --schema <name>` | PostgreSQL şema adı (varsayılan: public)                             |

### Örnekler {#examples-3}

```bash
# Basic execution plan
kysera query explain --query "SELECT * FROM users WHERE id = 1"

# With analyze (runs the query)
kysera query explain --query "SELECT * FROM orders WHERE user_id = 5" --analyze

# Tree format with buffer usage
kysera query explain --query "SELECT * FROM products" --format tree --buffers
```

### Veritabanına Özgü Planlar {#database-specific-plans}

**PostgreSQL:**

```
EXPLAIN [ANALYZE] <query>
```

**MySQL:**

```
EXPLAIN <query>
```

**SQLite:**

```
EXPLAIN QUERY PLAN <query>
```

## Kullanım Senaryoları {#use-cases}

### Son Etkinlikleri Denetleme {#auditing-recent-activity}

```bash
# Find all changes in the last hour
kysera query by-timestamp --table audit_logs --last 1h

# Find records modified today
kysera query by-timestamp --table users --column updated_at --last 24h
```

### Geçici Silmeleri Yönetme {#managing-soft-deletes}

```bash
# Review soft-deleted records
kysera query soft-deleted -t orders

# Restore a specific record
kysera query soft-deleted -t orders --restore 123

# Permanently delete all soft-deleted records
kysera query soft-deleted -t orders --purge --force
```

### Performans Sorunlarını Giderme {#performance-troubleshooting}

```bash
# Check if a slow query uses indexes
kysera query explain --query "SELECT * FROM orders WHERE status = 'pending'" --analyze

# Analyze query patterns
kysera query analyze --query "SELECT * FROM users WHERE email LIKE '%@gmail.com'"
```

## Yapılandırma {#configuration}

Sorgu komutları `kysera.config.ts` dosyasındaki veritabanı yapılandırmasını kullanır:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Ayrıca Bakınız {#see-also}

- [Debug Komutları](/tr/docs/cli/debug) - Sorgu hata ayıklama ve profilleme
- [@kysera/soft-delete](/tr/docs/plugins/soft-delete) - Geçici silme eklentisi
- [Sayfalama Rehberi](/tr/docs/guides/pagination) - İmleç (cursor) ve ofset (offset) sayfalama
