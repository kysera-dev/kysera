---
title: "query"
description: "Utilitas dan alat bantu kueri basis data"
slug: "/id/docs/cli/query"
locale: "id"
canonicalId: "cli/query"
canonicalSha256: "11a9634594461de0"
---

# kysera query {#kysera-query}

Utilitas kueri basis data untuk kueri berbasis timestamp, rekaman yang di-soft-delete, dan analisis kueri.

## Perintah {#commands}

| Perintah       | Deskripsi                                        |
| -------------- | ------------------------------------------------ |
| `by-timestamp` | Mengkueri rekaman berdasarkan rentang timestamp  |
| `soft-deleted` | Mengelola rekaman yang di-soft-delete            |
| `analyze`      | Menganalisis performa kueri                      |
| `explain`      | Menampilkan rencana eksekusi kueri               |

## by-timestamp {#by-timestamp}

Mengkueri rekaman berdasarkan timestamp dengan rentang tanggal yang fleksibel.

```bash
kysera query by-timestamp [options]
```

### Opsi {#options}

| Opsi                  | Deskripsi                                                 |
| --------------------- | --------------------------------------------------------- |
| `-t, --table <name>`  | Nama tabel yang akan dikueri (wajib)                      |
| `-c, --column <name>` | Nama kolom timestamp (default: created_at)                |
| `--from <date>`       | Tanggal mulai (format ISO)                                |
| `--to <date>`         | Tanggal selesai (format ISO)                              |
| `--last <duration>`   | N jam/hari/minggu/bulan terakhir (misalnya, 24h, 7d, 2w, 1m) |
| `--order <dir>`       | Urutan penyortiran: asc atau desc (default: desc)         |
| `-l, --limit <n>`     | Batasi hasil (default: 100)                               |
| `--json`              | Mengeluarkan hasil sebagai JSON                           |
| `--config <path>`     | Jalur ke file konfigurasi                                 |

### Format Durasi {#duration-format}

Opsi `--last` menerima format berikut:

- `Nh` - N jam terakhir (misalnya, `24h`)
- `Nd` - N hari terakhir (misalnya, `7d`)
- `Nw` - N minggu terakhir (misalnya, `2w`)
- `Nm` - N bulan terakhir (misalnya, `1m`)

### Contoh {#examples}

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

### Keluaran {#output}

Hasil ditampilkan dalam tabel terformat yang menunjukkan semua kolom dari tabel yang dikueri. Nilai NULL ditampilkan dengan warna abu-abu, dan tanggal diformat sebagai string ISO.

## soft-deleted {#soft-deleted}

Kelola rekaman yang di-soft-delete dalam tabel yang menggunakan plugin @kysera/soft-delete.

```bash
kysera query soft-deleted [options]
```

### Opsi {#options-1}

| Opsi                  | Deskripsi                                              |
| --------------------- | ------------------------------------------------------ |
| `-t, --table <name>`  | Nama tabel yang akan dikueri (wajib)                   |
| `-c, --column <name>` | Nama kolom soft delete (default: deleted_at)           |
| `-r, --restore <id>`  | Memulihkan rekaman yang di-soft-delete berdasarkan ID  |
| `--purge`             | Menghapus permanen semua rekaman yang di-soft-delete   |
| `--force`             | Lewati konfirmasi untuk penghapusan permanen (purge)   |
| `-l, --limit <n>`     | Batasi hasil (default: 100)                            |
| `--json`              | Mengeluarkan hasil sebagai JSON                        |
| `--config <path>`     | Jalur ke file konfigurasi                              |
| `-s, --schema <name>` | Nama skema PostgreSQL (default: public)                |

### Contoh {#examples-1}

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

Menganalisis performa kueri dan mengidentifikasi peluang optimasi.

```bash
kysera query analyze [options]
```

Kueri diteruskan melalui `-q/--query` atau dibaca dari file menggunakan `-f/--file` — tidak ada argumen posisional.

### Opsi {#options-2}

| Opsi                    | Deskripsi                                                   |
| ----------------------- | ----------------------------------------------------------- |
| `-q, --query <sql>`     | Kueri SQL yang akan dianalisis                              |
| `-f, --file <path>`     | Membaca kueri dari file                                     |
| `--format <type>`       | Format keluaran: simple, detailed, json (default: simple)   |
| `-i, --show-indexes`    | Menampilkan informasi penggunaan indeks                     |
| `-s, --show-statistics` | Menampilkan statistik tabel                                 |
| `--suggestions`         | Menampilkan saran optimasi (default: true)                  |
| `-b, --benchmark <n>`   | Melakukan benchmark kueri sebanyak N kali (default: 1)      |
| `--json`                | Mengeluarkan hasil sebagai JSON (sama dengan `--format json`) |
| `-c, --config <path>`   | Jalur ke file konfigurasi                                   |

### Contoh {#examples-2}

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

### Keluaran {#output-1}

Analisis mencakup:

- Deteksi tipe kueri
- Referensi tabel
- Rekomendasi penggunaan indeks
- Potensi masalah performa
- Saran optimasi

## explain {#explain}

Menampilkan rencana eksekusi kueri dari basis data.

```bash
kysera query explain [options]
```

Seperti `analyze`, kueri berasal dari `-q/--query` atau `-f/--file` — tidak ada argumen posisional.

### Opsi {#options-3}

| Opsi                  | Deskripsi                                                   |
| --------------------- | ----------------------------------------------------------- |
| `-q, --query <sql>`   | Kueri SQL yang akan dijelaskan                              |
| `-f, --file <path>`   | Membaca kueri dari file                                     |
| `-a, --analyze`       | Menjalankan kueri dan menampilkan waktu aktual (EXPLAIN ANALYZE) |
| `-v, --verbose`       | Menampilkan keluaran terperinci (verbose)                   |
| `--format <type>`     | Format keluaran: text, json, tree, yaml (default: text)     |
| `--buffers`           | Menampilkan penggunaan buffer (PostgreSQL)                  |
| `--costs`             | Menampilkan estimasi biaya (default: true)                  |
| `--timing`            | Menampilkan informasi waktu eksekusi (default: true)        |
| `--summary`           | Menampilkan ringkasan di akhir (default: true)              |
| `--json`              | Mengeluarkan hasil sebagai JSON (sama dengan `--format json`) |
| `-c, --config <path>` | Jalur ke file konfigurasi                                   |
| `-s, --schema <name>` | Nama skema PostgreSQL (default: public)                     |

### Contoh {#examples-3}

```bash
# Basic execution plan
kysera query explain --query "SELECT * FROM users WHERE id = 1"

# With analyze (runs the query)
kysera query explain --query "SELECT * FROM orders WHERE user_id = 5" --analyze

# Tree format with buffer usage
kysera query explain --query "SELECT * FROM products" --format tree --buffers
```

### Rencana Eksekusi Spesifik Basis Data {#database-specific-plans}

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

## Kasus Penggunaan {#use-cases}

### Mengaudit Aktivitas Terbaru {#auditing-recent-activity}

```bash
# Find all changes in the last hour
kysera query by-timestamp --table audit_logs --last 1h

# Find records modified today
kysera query by-timestamp --table users --column updated_at --last 24h
```

### Mengelola Soft Delete {#managing-soft-deletes}

```bash
# Review soft-deleted records
kysera query soft-deleted -t orders

# Restore a specific record
kysera query soft-deleted -t orders --restore 123

# Permanently delete all soft-deleted records
kysera query soft-deleted -t orders --purge --force
```

### Pemecahan Masalah Performa {#performance-troubleshooting}

```bash
# Check if a slow query uses indexes
kysera query explain --query "SELECT * FROM orders WHERE status = 'pending'" --analyze

# Analyze query patterns
kysera query analyze --query "SELECT * FROM users WHERE email LIKE '%@gmail.com'"
```

## Konfigurasi {#configuration}

Perintah kueri menggunakan konfigurasi basis data dari `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Lihat Juga {#see-also}

- [Perintah Debug](/id/docs/cli/debug) - Debugging dan profiling kueri
- [@kysera/soft-delete](/id/docs/plugins/soft-delete) - Plugin soft delete
- [Panduan Paginasi](/id/docs/guides/pagination) - Paginasi cursor dan offset
