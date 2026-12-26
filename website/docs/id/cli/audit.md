---
title: "audit"
description: "Pencatatan audit dan pelacakan riwayat"
slug: "/id/docs/cli/audit"
locale: "id"
canonicalId: "cli/audit"
canonicalSha256: "c83c4689b58634d8"
---

# kysera audit {#kysera-audit}

Perintah pencatatan audit dan pelacakan riwayat untuk melihat, mengelola, dan menganalisis log audit.

## Perintah {#commands}

| Perintah  | Deskripsi                                                  |
| --------- | ---------------------------------------------------------- |
| `init`    | Menghasilkan migrasi yang membuat tabel audit              |
| `logs`    | Mengueri log audit dengan filter                           |
| `history` | Menampilkan linimasa riwayat entitas                       |
| `restore` | Memulihkan entitas dari log audit                          |
| `stats`   | Statistik log audit                                        |
| `cleanup` | Membersihkan log audit lama                                |
| `compare` | Membandingkan versi entitas                                |
| `diff`    | Menampilkan perbedaan antarversi                           |

## init {#init}

Menghasilkan migrasi yang membuat tabel log audit — alternatif yang dikelola skema daripada membiarkan [@kysera/audit](/id/docs/plugins/audit) membuat tabel secara otomatis saat pertama kali digunakan.

```bash
kysera audit init
```

### Opsi {#options}

| Opsi                  | Deskripsi                                                                  |
| --------------------- | -------------------------------------------------------------------------- |
| `--table <name>`      | Nama tabel audit (default: dari konfigurasi atau `audit_logs`)             |
| `--dialect-ddl`       | Menghasilkan DDL yang disesuaikan dengan dialek alih-alih skema portabel bawaan plugin |
| `-d, --dir <path>`    | Direktori migrasi (default: dari konfigurasi)                              |
| `-c, --config <path>` | Path ke file konfigurasi                                                   |

### DDL Portabel vs yang Disesuaikan Dialek {#portable-vs-dialect-tuned-ddl}

Secara default, migrasi mengikuti skema **portabel** yang dibuat otomatis oleh plugin: kolom `TEXT` di semua bagian, payload JSON disimpan sebagai teks terserialisasi, dan `changed_at` sebagai string ISO-8601. Pendekatan ini bekerja secara identik di PostgreSQL, MySQL, dan SQLite.

`--dialect-ddl` menukar portabilitas demi kemudahan kueri pada dialek yang dikonfigurasi:

| Dialek     | Tipe yang disesuaikan                                      | Tambahan                                              |
| ---------- | ---------------------------------------------------------- | ----------------------------------------------------- |
| PostgreSQL | Payload `JSONB`, `TIMESTAMPTZ`, primary key `IDENTITY`     | Indeks pada `(table_name, entity_id)` dan `changed_at` |
| MySQL      | Payload `JSON`, `DATETIME(3)`, `AUTO_INCREMENT`            | Indeks yang sama                                      |
| SQLite     | Tipe portabel (TEXT memang tipe native)                    | Indeks yang sama                                      |

Plugin menulis nilai yang sama pada kedua mode (string JSON dan timestamp ISO dikonversi oleh database) — namun migrasi yang disesuaikan dengan dialek terikat pada dialek tersebut. `--dialect-ddl` memerlukan `database.dialect` dalam konfigurasi Anda.

### Contoh {#example}

```bash
$ kysera audit init
Migration created: 20260802140538_create_audit_logs.ts
  /work/my-app/migrations/20260802140538_create_audit_logs.ts
Run 'kysera migrate up' to create the 'audit_logs' table
```

Perintah ini menghormati `--dry-run` global (melaporkan tanpa menulis) dan `--json` global (menghasilkan `{ file, table, mode, dialect }`, dengan `mode` bernilai `"portable"` atau `"dialect"`). Perintah ini menolak menimpa file migrasi yang sudah ada dengan nama yang sama.

## logs {#logs}

Mengueri log audit dengan opsi pemfilteran yang fleksibel.

```bash
kysera audit logs [options]
```

### Opsi {#options-1}

| Opsi                   | Deskripsi                                            |
| ---------------------- | ---------------------------------------------------- |
| `-t, --table <name>`   | Filter berdasarkan nama tabel                        |
| `-u, --user <id>`      | Filter berdasarkan ID pengguna                       |
| `-a, --action <type>`  | Filter berdasarkan aksi: INSERT, UPDATE, DELETE      |
| `-l, --limit <n>`      | Batasi jumlah hasil (default: 50)                    |
| `--since <datetime>`   | Tampilkan log sejak waktu tertentu (ISO 8601)        |
| `--until <datetime>`   | Tampilkan log hingga waktu tertentu (ISO 8601)       |
| `-e, --entity-id <id>` | Filter berdasarkan ID entitas                        |
| `--json`               | Keluarkan sebagai JSON                               |
| `-v, --verbose`        | Tampilkan informasi terperinci termasuk perubahan    |
| `-c, --config <path>`  | Path ke file konfigurasi                             |
| `-s, --schema <name>`  | Nama skema PostgreSQL (default: public)              |

### Contoh {#examples}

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

### Keluaran {#output}

**Tampilan Tabel (default):**

| ID  | Waktu              | Tabel  | Aksi | Entitas | Pengguna | Perubahan |
| --- | ------------------ | ------ | ---- | ------- | -------- | --------- |
| 123 | `2025-01-15 10:00` | users  | ~    | user-1  | admin    | 3         |
| 122 | `2025-01-15 09:45` | orders | +    | order-5 | system   | -         |

Simbol aksi:

- `+` INSERT (hijau)
- `~` UPDATE (kuning)
- `-` DELETE (merah)

**Tampilan Verbose (dengan `--verbose`):**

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

Menampilkan linimasa riwayat lengkap untuk entitas tertentu.

```bash
kysera audit history <table> <id> [options]
```

### Argumen {#arguments}

| Argumen | Deskripsi  |
| ------- | ---------- |
| `table` | Nama tabel |
| `id`    | ID entitas |

### Opsi {#options-2}

| Opsi                  | Deskripsi                                                                 |
| --------------------- | ------------------------------------------------------------------------- |
| `-l, --limit <n>`     | Batasi jumlah hasil (default: 20)                                         |
| `--show-values`       | Tampilkan nilai yang berubah                                              |
| `--json`              | Keluarkan sebagai JSON                                                    |
| `--reverse`           | Tampilkan dari yang terlama lebih dulu (default: terbaru lebih dulu)      |
| `-c, --config <path>` | Path ke file konfigurasi                                                  |
| `-s, --schema <name>` | Nama skema PostgreSQL (default: public)                                   |

### Contoh {#examples-1}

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

### Keluaran {#output-1}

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

Memulihkan entitas ke status sebelumnya dari log audit.

```bash
kysera audit restore <audit-id> [options]
```

### Argumen {#arguments-1}

| Argumen    | Deskripsi                               |
| ---------- | --------------------------------------- |
| `audit-id` | ID log audit sebagai sumber pemulihan   |

### Opsi {#options-3}

| Opsi                  | Deskripsi                             |
| --------------------- | ------------------------------------- |
| `--dry-run`           | Pratinjau pemulihan tanpa mengeksekusi |
| `--force`             | Lewati dialog konfirmasi              |
| `--json`              | Keluarkan sebagai JSON                |
| `-c, --config <path>` | Path ke file konfigurasi              |

### Contoh {#examples-2}

```bash
# Preview restore
kysera audit restore 123 --dry-run

# Restore with confirmation
kysera audit restore 123

# Force restore without confirmation
kysera audit restore 123 --force
```

### Keluaran {#output-2}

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

Menampilkan statistik dan wawasan log audit.

```bash
kysera audit stats [options]
```

### Opsi {#options-4}

| Opsi                      | Deskripsi                                              |
| ------------------------- | ------------------------------------------------------ |
| `-t, --table <name>`      | Filter statistik berdasarkan nama tabel                |
| `-u, --user <id>`         | Filter statistik berdasarkan ID pengguna               |
| `-p, --period <duration>` | Periode waktu: 1h, 1d, 1w, 1m (default: 1d)            |
| `-f, --format <type>`     | Format keluaran: table, json, chart (default: table)   |
| `-c, --config <path>`     | Path ke file konfigurasi                               |

### Contoh {#examples-3}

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

### Keluaran {#output-3}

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

Membersihkan log audit lama untuk mengelola penyimpanan.

```bash
kysera audit cleanup [options]
```

### Opsi {#options-5}

| Opsi                      | Deskripsi                                          |
| ------------------------- | -------------------------------------------------- |
| `--older-than <duration>` | Hapus log yang lebih lama dari durasi (30d, 3m, 1y) |
| `-t, --table <name>`      | Bersihkan tabel tertentu saja                      |
| `--dry-run`               | Pratinjau pembersihan tanpa menghapus              |
| `--force`                 | Lewati dialog konfirmasi                           |
| `--batch-size <n>`        | Hapus secara bertahap (default: 1000)              |
| `-c, --config <path>`     | Path ke file konfigurasi                           |

### Contoh {#examples-4}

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

### Keluaran {#output-4}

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

Membandingkan dua versi entitas.

```bash
kysera audit compare <id1> <id2> [options]
```

### Argumen {#arguments-2}

| Argumen | Deskripsi           |
| ------- | ------------------- |
| `id1`   | ID log audit pertama |
| `id2`   | ID log audit kedua   |

### Opsi {#options-6}

| Opsi                  | Deskripsi                        |
| --------------------- | -------------------------------- |
| `--json`              | Keluarkan sebagai JSON           |
| `--show-values`       | Tampilkan nilai field secara lengkap |
| `-c, --config <path>` | Path ke file konfigurasi         |

### Contoh {#examples-5}

```bash
# Compare two audit entries
kysera audit compare 100 123

# Compare with full values
kysera audit compare 100 123 --show-values

# Output as JSON
kysera audit compare 100 123 --json
```

## diff {#diff}

Menampilkan perbedaan antarversi entitas.

```bash
kysera audit diff <table> <id> [from] [to] [options]
```

### Argumen {#arguments-3}

| Argumen | Deskripsi                                                           |
| ------- | ------------------------------------------------------------------- |
| `table` | Nama tabel                                                          |
| `id`    | ID entitas                                                          |
| `from`  | ID log audit atau timestamp awal (opsional)                         |
| `to`    | ID log audit atau timestamp akhir (opsional, default: saat ini)     |

### Opsi {#options-7}

| Opsi                  | Deskripsi                        |
| --------------------- | -------------------------------- |
| `--json`              | Keluarkan sebagai JSON           |
| `-u, --unified`       | Tampilkan format unified diff    |
| `--no-color`          | Nonaktifkan keluaran berwarna    |
| `-c, --config <path>` | Path ke file konfigurasi         |

### Contoh {#examples-6}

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

## Persyaratan {#requirements}

Perintah kueri (`logs`, `history`, `restore`, `stats`, `cleanup`, `compare`, `diff`) bekerja pada tabel yang ditulis oleh `@kysera/audit` — kolom `operation`, `changed_by`, dan `changed_at`, dengan payload JSON disimpan sebagai teks — di **PostgreSQL, MySQL, dan SQLite** (keberadaan tabel diperiksa melalui introspeksi database, bukan `information_schema`). Nama tabel mengikuti `plugins.audit.auditTable` dari konfigurasi Anda (default `audit_logs`). Jika tabel tidak ada, Anda akan melihat petunjuk penyiapan singkat alih-alih galat.

Untuk menyiapkan tabel, hasilkan dan jalankan migrasinya:

```bash
kysera audit init
kysera migrate up
```

:::note{title="Tabel audit dari versi Kysera sebelum 0.9"}
Tabel audit yang sangat lama menggunakan kolom `action`, `user_id`, dan `created_at`. Perintah kueri kini menggunakan skema plugin terbaru (`operation` / `changed_by` / `changed_at`); terhadap tabel warisan pra-0.9, perintah tersebut akan gagal dengan galat kolom tidak dikenal. Migrasikan tabel tersebut dengan mengganti nama kolomnya (misalnya `ALTER TABLE audit_logs RENAME COLUMN action TO operation`, dan demikian pula `user_id` → `changed_by`, `created_at` → `changed_at`).
:::

## Lihat Juga {#see-also}

- [@kysera/audit](/id/docs/plugins/audit) - Konfigurasi plugin audit
- [Perintah Riwayat](/id/docs/cli/query) - Kueri berdasarkan timestamp
- [Perintah Debug](/id/docs/cli/debug) - Analisis galat
