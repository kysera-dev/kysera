---
title: "audit"
description: "Denetim günlüklemesi ve geçmiş takibi"
slug: "/tr/docs/cli/audit"
locale: "tr"
canonicalId: "cli/audit"
canonicalSha256: "c83c4689b58634d8"
---

# kysera audit {#kysera-audit}

Denetim günlüklerini görüntülemek, yönetmek ve analiz etmek için denetim günlüklemesi ve geçmiş izleme komutları.

## Komutlar {#commands}

| Komut     | Açıklama                                           |
| --------- | -------------------------------------------------- |
| `init`    | Denetim tablosunu oluşturan bir migration üretir   |
| `logs`    | Denetim günlüklerini filtrelerle sorgular          |
| `history` | Varlık geçmişi zaman çizelgesini gösterir          |
| `restore` | Varlığı denetim günlüğünden geri yükler            |
| `stats`   | Denetim günlüğü istatistikleri                     |
| `cleanup` | Eski denetim günlüklerini temizler                 |
| `compare` | Varlık sürümlerini karşılaştırır                   |
| `diff`    | Sürümler arasındaki farkları gösterir              |

## init {#init}

Denetim günlüğü tablosunu oluşturan bir migration üretir — tablonun ilk kullanımda [@kysera/audit](/tr/docs/plugins/audit) tarafından otomatik olarak oluşturulması yerine şema üzerinden yönetilen alternatiftir.

```bash
kysera audit init
```

### Seçenekler {#options}

| Seçenek               | Açıklama                                                                       |
| --------------------- | ------------------------------------------------------------------------------ |
| `--table <name>`      | Denetim tablosu adı (varsayılan: yapılandırmadan veya `audit_logs`)            |
| `--dialect-ddl`       | Eklentinin taşınabilir şeması yerine lehçeye göre ayarlanmış DDL üretir        |
| `-d, --dir <path>`    | Migration dizini (varsayılan: yapılandırmadan)                                 |
| `-c, --config <path>` | Yapılandırma dosyasının yolu                                                   |

### Taşınabilir ve Lehçeye Göre Ayarlanmış DDL {#portable-vs-dialect-tuned-ddl}

Varsayılan olarak migration, eklentinin otomatik oluşturduğu **taşınabilir** şemayla eşleşir: her yerde `TEXT` sütunları, serileştirilmiş metin olarak saklanan JSON yükleri ve ISO-8601 dizesi olarak `changed_at`. Bu yapı PostgreSQL, MySQL ve SQLite üzerinde birebir aynı şekilde çalışır.

`--dialect-ddl`, taşınabilirlikten ödün vererek yapılandırılan lehçede sorgulanabilirliği artırır:

| Lehçe      | Ayarlanmış türler                                      | Ekler                                                         |
| ---------- | ------------------------------------------------------ | ------------------------------------------------------------- |
| PostgreSQL | `JSONB` yükleri, `TIMESTAMPTZ`, `IDENTITY` birincil anahtar | `(table_name, entity_id)` ve `changed_at` üzerinde indeksler |
| MySQL      | `JSON` yükleri, `DATETIME(3)`, `AUTO_INCREMENT`        | Aynı indeksler                                                |
| SQLite     | Taşınabilir türler (TEXT zaten yereldir)               | Aynı indeksler                                                |

Eklenti her iki durumda da aynı değerleri yazar (JSON dizeleri ve ISO zaman damgaları veritabanı tarafından dönüştürülür) — ancak lehçeye göre ayarlanmış bir migration o lehçeye bağımlıdır. `--dialect-ddl`, yapılandırmanızda `database.dialect` değerinin tanımlı olmasını gerektirir.

### Örnek {#example}

```bash
$ kysera audit init
Migration created: 20260802140538_create_audit_logs.ts
  /work/my-app/migrations/20260802140538_create_audit_logs.ts
Run 'kysera migrate up' to create the 'audit_logs' table
```

Komut, genel `--dry-run` (yazmadan raporlar) ve genel `--json` (`mode` değerinin `"portable"` veya `"dialect"` olduğu `{ file, table, mode, dialect }` çıktısını üretir) bayraklarını dikkate alır. Aynı ada sahip mevcut bir migration dosyasının üzerine yazmayı reddeder.

## logs {#logs}

Esnek filtreleme seçenekleriyle denetim günlüklerini sorgular.

```bash
kysera audit logs [options]
```

### Seçenekler {#options-1}

| Seçenek                  | Açıklama                                           |
| ------------------------ | -------------------------------------------------- |
| `-t, --table <name>`     | Tablo adına göre filtrele                          |
| `-u, --user <id>`        | Kullanıcı kimliğine göre filtrele                  |
| `-a, --action <type>`    | Eyleme göre filtrele: INSERT, UPDATE, DELETE       |
| `-l, --limit <n>`        | Sonuç sayısını sınırla (varsayılan: 50)            |
| `--since <datetime>`     | Belirtilen tarihten itibaren günlükleri göster (ISO 8601) |
| `--until <datetime>`     | Belirtilen tarihe kadar olan günlükleri göster (ISO 8601) |
| `-e, --entity-id <id>`   | Varlık kimliğine göre filtrele                     |
| `--json`                 | JSON olarak çıktı ver                              |
| `-v, --verbose`          | Değişiklikler dahil ayrıntılı bilgi göster         |
| `-c, --config <path>`    | Yapılandırma dosyasının yolu                       |
| `-s, --schema <name>`    | PostgreSQL şema adı (varsayılan: public)           |

### Örnekler {#examples}

```bash
# View recent audit logs
kysera audit logs

# Filter by table
kysera audit logs --table users

# Filter by action type
kysera audit logs --action UPDATE

# Filter by user
kysera audit logs --user "admin-123"

# Filter by time range
kysera audit logs --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by entity
kysera audit logs --table orders --entity-id "order-456"

# Verbose output with change details
kysera audit logs --table users --verbose

# Output as JSON
kysera audit logs --json
```

### Çıktı {#output}

**Tablo Görünümü (varsayılan):**

| ID  | Zaman            | Tablo  | Eylem | Varlık  | Kullanıcı | Değişiklikler |
| --- | ---------------- | ------ | ----- | ------- | --------- | ------------- |
| 123 | `2025-01-15 10:00` | users  | ~     | user-1  | admin     | 3             |
| 122 | `2025-01-15 09:45` | orders | +     | order-5 | system    | -             |

Eylem sembolleri:

- `+` INSERT (yeşil)
- `~` UPDATE (sarı)
- `-` DELETE (kırmızı)

**Ayrıntılı Görünüm (`--verbose` ile):**

```
Audit Log #123
--------------------------------------------------
  Timestamp: 2025-01-15 10:00:00
  Table: users
  Action: UPDATE
  Entity ID: user-1
  User: admin

  Changes:
      email: "old@example.com" -> "new@example.com"
      name: "Old Name" -> "New Name"
      updated_at: 2025-01-14... -> 2025-01-15...
```

## history {#history}

Belirli bir varlık için eksiksiz geçmiş zaman çizelgesini gösterir.

```bash
kysera audit history <table> <id> [options]
```

### Argümanlar {#arguments}

| Argüman | Açıklama       |
| ------- | -------------- |
| `table` | Tablo adı      |
| `id`    | Varlık kimliği |

### Seçenekler {#options-2}

| Seçenek               | Açıklama                                         |
| --------------------- | ------------------------------------------------ |
| `-l, --limit <n>`     | Sonuç sayısını sınırla (varsayılan: 20)          |
| `--show-values`       | Değiştirilen değerleri göster                    |
| `--json`              | JSON olarak çıktı ver                            |
| `--reverse`           | Önce en eskiyi göster (varsayılan: önce en yeni) |
| `-c, --config <path>` | Yapılandırma dosyasının yolu                     |
| `-s, --schema <name>` | PostgreSQL şema adı (varsayılan: public)         |

### Örnekler {#examples-1}

```bash
# View entity history
kysera audit history users user-123

# Show with change details
kysera audit history users user-123 --show-values

# Show more history
kysera audit history orders order-456 --limit 50

# Chronological order
kysera audit history users user-123 --reverse
```

### Çıktı {#output-1}

```
Entity History: users #user-123

Current State
  {"id": "user-123", "email": "current@example.com", ...}

|- 2025-01-15 10:00:00 | UPDATE | admin
|   Audit #123
|   Changed fields:
|     email: "old@example.com" -> "current@example.com"
|
|- 2025-01-10 14:30:00 | UPDATE | system
|   Audit #120
|   Changed fields:
|     last_login: NULL -> 2025-01-10...
|
+- 2025-01-01 09:00:00 | INSERT | admin
    Audit #100
    Created with:
      id: "user-123"
      email: "original@example.com"
      ...

--------------------------------------------------
Summary:
  Total Changes: 3
  Time Span: 14 days, 1 hours
  Actions: INSERT (1), UPDATE (2)
  Top Users: admin (2), system (1)
```

## restore {#restore}

Bir varlığı denetim günlüğünden önceki bir duruma geri yükler.

```bash
kysera audit restore <audit-id> [options]
```

### Argümanlar {#arguments-1}

| Argüman    | Açıklama                                |
| ---------- | --------------------------------------- |
| `audit-id` | Geri yüklenecek denetim günlüğü kimliği |

### Seçenekler {#options-3}

| Seçenek               | Açıklama                               |
| --------------------- | -------------------------------------- |
| `--dry-run`           | Çalıştırmadan geri yüklemeyi önizle    |
| `--force`             | Onay istemini atla                     |
| `--json`              | JSON olarak çıktı ver                  |
| `-c, --config <path>` | Yapılandırma dosyasının yolu           |

### Örnekler {#examples-2}

```bash
# Preview restore
kysera audit restore 123 --dry-run

# Restore with confirmation
kysera audit restore 123

# Force restore without confirmation
kysera audit restore 123 --force
```

### Çıktı {#output-2}

```
Restoring from Audit Log #123

Table: users
Entity ID: user-123
Restore Point: 2025-01-15 10:00:00

Changes to apply:
  email: "current@example.com" -> "old@example.com"
  name: "Current Name" -> "Old Name"

? Proceed with restore? (y/N)
```

## stats {#stats}

Denetim günlüğü istatistiklerini ve içgörülerini gösterir.

```bash
kysera audit stats [options]
```

### Seçenekler {#options-4}

| Seçenek                   | Açıklama                                            |
| ------------------------- | --------------------------------------------------- |
| `-t, --table <name>`      | İstatistikleri tablo adına göre filtrele            |
| `-u, --user <id>`         | İstatistikleri kullanıcı kimliğine göre filtrele    |
| `-p, --period <duration>` | Zaman aralığı: 1h, 1d, 1w, 1m (varsayılan: 1d)      |
| `-f, --format <type>`     | Çıktı biçimi: table, json, chart (varsayılan: table) |
| `-c, --config <path>`     | Yapılandırma dosyasının yolu                        |

### Örnekler {#examples-3}

```bash
# Overall statistics for last day
kysera audit stats

# Statistics for last week
kysera audit stats --period 1w

# Statistics for specific table
kysera audit stats --table users

# Statistics for specific user
kysera audit stats --user "admin-123"

# Output as JSON
kysera audit stats --format json

# Statistics for last month as chart
kysera audit stats --period 1m --format chart
```

### Çıktı {#output-3}

```
Audit Log Statistics
──────────────────────────────────────────────────

Time Range: 2025-01-01 to 2025-01-15

Total Entries: 15,432

By Action:
  INSERT: 5,234 (33.9%)
  UPDATE: 8,456 (54.8%)
  DELETE: 1,742 (11.3%)

By Table:
  orders:    8,234 (53.4%)
  users:     4,567 (29.6%)
  products:  2,631 (17.0%)

By User:
  system:    9,000 (58.3%)
  admin:     4,432 (28.7%)
  api-user:  2,000 (13.0%)

Peak Activity:
  Day: Monday (3,456 entries)
  Hour: 14:00-15:00 (1,234 entries)

Storage:
  Total Size: 45.2 MB
  Avg Entry Size: 2.9 KB
```

## cleanup {#cleanup}

Depolama alanını yönetmek için eski denetim günlüklerini temizler.

```bash
kysera audit cleanup [options]
```

### Seçenekler {#options-5}

| Seçenek                   | Açıklama                                          |
| ------------------------- | ------------------------------------------------- |
| `--older-than <duration>` | Belirtilen süreden eski günlükleri sil (30d, 3m, 1y) |
| `-t, --table <name>`      | Yalnızca belirli bir tabloyu temizle              |
| `--dry-run`               | Silmeden temizlemeyi önizle                       |
| `--force`                 | Onay istemini atla                                |
| `--batch-size <n>`        | Gruplar halinde sil (varsayılan: 1000)            |
| `-c, --config <path>`     | Yapılandırma dosyasının yolu                      |

### Örnekler {#examples-4}

```bash
# Preview cleanup of logs older than 90 days
kysera audit cleanup --older-than 90d --dry-run

# Clean logs older than 3 months
kysera audit cleanup --older-than 3m

# Clean specific table
kysera audit cleanup --table users --older-than 30d

# Force cleanup without confirmation
kysera audit cleanup --older-than 90d --force

# Cleanup in smaller batches
kysera audit cleanup --older-than 1y --batch-size 500
```

### Çıktı {#output-4}

```
Audit Log Cleanup Preview
──────────────────────────────────────────────────

Criteria: Logs older than 90 days (before 2024-10-15)

Entries to delete:
  users:    2,345 entries
  orders:   5,678 entries
  products: 1,234 entries

  Total: 9,257 entries
  Storage freed: ~26.8 MB

? Proceed with cleanup? (y/N)
```

## compare {#compare}

Bir varlığın iki sürümünü karşılaştırır.

```bash
kysera audit compare <id1> <id2> [options]
```

### Argümanlar {#arguments-2}

| Argüman | Açıklama                      |
| ------- | ----------------------------- |
| `id1`   | İlk denetim günlüğü kimliği   |
| `id2`   | İkinci denetim günlüğü kimliği |

### Seçenekler {#options-6}

| Seçenek               | Açıklama                     |
| --------------------- | ---------------------------- |
| `--json`              | JSON olarak çıktı ver        |
| `--show-values`       | Tam alan değerlerini göster  |
| `-c, --config <path>` | Yapılandırma dosyasının yolu |

### Örnekler {#examples-5}

```bash
# Compare two audit entries
kysera audit compare 100 123

# Compare with full values
kysera audit compare 100 123 --show-values

# Output as JSON
kysera audit compare 100 123 --json
```

## diff {#diff}

Varlık sürümleri arasındaki farkları gösterir.

```bash
kysera audit diff <table> <id> [from] [to] [options]
```

### Argümanlar {#arguments-3}

| Argüman | Açıklama                                                                |
| ------- | ----------------------------------------------------------------------- |
| `table` | Tablo adı                                                               |
| `id`    | Varlık kimliği                                                          |
| `from`  | Başlangıç denetim günlüğü kimliği veya zaman damgası (isteğe bağlı)     |
| `to`    | Bitiş denetim günlüğü kimliği veya zaman damgası (isteğe bağlı, varsayılan: mevcut) |

### Seçenekler {#options-7}

| Seçenek               | Açıklama                           |
| --------------------- | ---------------------------------- |
| `--json`              | JSON olarak çıktı ver              |
| `-u, --unified`       | Birleştirilmiş diff biçimini göster |
| `--no-color`          | Renkli çıktıyı devre dışı bırak    |
| `-c, --config <path>` | Yapılandırma dosyasının yolu       |

### Örnekler {#examples-6}

```bash
# Diff from specific audit to current
kysera audit diff users user-123 100

# Diff between two versions
kysera audit diff users user-123 100 123

# Unified diff format
kysera audit diff users user-123 100 --unified

# Output as JSON
kysera audit diff users user-123 100 123 --json
```

## Gereksinimler {#requirements}

Sorgu komutları (`logs`, `history`, `restore`, `stats`, `cleanup`, `compare`, `diff`), **PostgreSQL, MySQL ve SQLite** üzerinde `@kysera/audit` eklentisinin yazdığı tabloyla (JSON yüklerinin metin olarak saklandığı `operation`, `changed_by` ve `changed_at` sütunları) çalışır (tablonun varlığı `information_schema` yerine veritabanı içgözlemi ile kontrol edilir). Tablo adı, yapılandırmanızdaki `plugins.audit.auditTable` değerini izler (varsayılan `audit_logs`). Tablo eksikse hata yerine kısa bir kurulum ipucu görürsünüz.

Tabloyu oluşturmak için migration dosyasını üretin ve çalıştırın:

```bash
kysera audit init
kysera migrate up
```

:::note{title="0.9 öncesi Kysera sürümlerinden kalan denetim tabloları"}
Çok eski denetim tablolarında `action`, `user_id` ve `created_at` sütunları kullanılıyordu. Sorgu komutları artık güncel eklenti şemasıyla (`operation` / `changed_by` / `changed_at`) çalışmaktadır; 0.9 öncesi eski bir tabloya karşı bilinmeyen sütun hatalarıyla başarısız olurlar. Bu tür tabloları sütunları yeniden adlandırarak taşıyın (örneğin `ALTER TABLE audit_logs RENAME COLUMN action TO operation`, aynı şekilde `user_id` → `changed_by`, `created_at` → `changed_at`).
:::

## Ayrıca Bakınız {#see-also}

- [@kysera/audit](/tr/docs/plugins/audit) - Denetim eklentisi yapılandırması
- [Geçmiş Komutları](/tr/docs/cli/query) - Zaman damgasına göre sorgulama
- [Hata Ayıklama Komutları](/tr/docs/cli/debug) - Hata analizi
