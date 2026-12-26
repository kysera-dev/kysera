---
title: "debug"
description: "Alat debug dan analisis performa"
slug: "/id/docs/cli/debug"
locale: "id"
canonicalId: "cli/debug"
canonicalSha256: "099bcff09bb6c0d8"
---

# kysera debug {#kysera-debug}

Alat debug dan analisis performa untuk kueri SQL dan operasi database.

:::warning{title="Teruskan kueri dengan --query, bukan -q"}
Flag pendek `-q` digunakan oleh flag quiet global, sehingga `kysera debug profile -q "SELECT 1"` gagal dengan pesan "too many arguments". Selalu gunakan bentuk panjang `--query` (seperti pada contoh di bawah).
:::

## Perintah {#commands}

| Perintah          | Deskripsi                                           |
| ----------------- | --------------------------------------------------- |
| `sql`             | Pemantauan dan debugging kueri SQL secara real-time |
| `profile`         | Profiling kueri dan analisis performa               |
| `errors`          | Analisis error dan diagnostik                       |
| `circuit-breaker` | Status dan pengelolaan circuit breaker              |
| `analyzer`        | Penganalisis pola kueri                             |

## sql {#sql}

Pemantauan dan debugging kueri SQL secara real-time.

```bash
kysera debug sql [options]
```

### Opsi {#options}

| Opsi                        | Deskripsi                                              |
| --------------------------- | ------------------------------------------------------ |
| `-w, --watch`               | Mode watch - pantau kueri secara real-time             |
| `-f, --filter <pattern>`    | Filter kueri berdasarkan pola (regex)                  |
| `-h, --highlight <keyword>` | Sorot kata kunci tertentu                              |
| `--show-params`             | Tampilkan parameter kueri                              |
| `--show-duration`           | Tampilkan waktu eksekusi kueri                         |
| `-l, --limit <n>`           | Batasi jumlah kueri yang ditampilkan (default: 50)     |
| `-c, --config <path>`       | Path ke file konfigurasi                               |

### Contoh {#examples}

```bash
# Watch queries in real-time
kysera debug sql --watch

# Watch with duration display
kysera debug sql --watch --show-duration

# Filter queries by pattern
kysera debug sql --watch --filter "SELECT.*users"

# Highlight specific keywords
kysera debug sql --watch --highlight "JOIN"

# Show query parameters
kysera debug sql --watch --show-params

# Analyze recent queries from logs
kysera debug sql --limit 100
```

### Output {#output}

Dalam mode watch, setiap kueri ditampilkan dengan:

- Timestamp
- ID kueri dan status (✓ berhasil / ✗ error)
- Durasi (jika `--show-duration`)
- Jumlah baris
- SQL dengan penyorotan sintaks
- Parameter (jika `--show-params`)

Perintah ini juga menyediakan statistik ringkasan:

- Pola kueri teratas berdasarkan frekuensi
- Kueri lambat (>1s)
- Kueri yang gagal beserta error-nya
- Tingkat keberhasilan, durasi rata-rata, durasi P95

## profile {#profile}

Profiling kueri dan analisis performa dengan metrik statistik.

```bash
kysera debug profile [options]
```

### Opsi {#options-1}

| Opsi                     | Deskripsi                                     |
| ------------------------ | --------------------------------------------- |
| `-q, --query <sql>`      | Kueri SQL untuk di-profile                    |
| `-t, --table <name>`     | Profile kueri pada tabel tertentu             |
| `-o, --operation <type>` | Jenis operasi: select, insert, update, delete |
| `-i, --iterations <n>`   | Jumlah iterasi (default: 100)                 |
| `-w, --warmup <n>`       | Jumlah pemanasan/warmup (default: 10)         |
| `--show-plan`            | Tampilkan rencana eksekusi kueri              |
| `--compare <query>`      | Bandingkan dengan kueri lain                  |
| `--json`                 | Output sebagai JSON                           |
| `-c, --config <path>`    | Path ke file konfigurasi                      |

### Contoh {#examples-1}

```bash
# Profile a specific query
kysera debug profile --query "SELECT * FROM users WHERE status = 'active'"

# Profile table operations
kysera debug profile --table users --operation select

# Profile with execution plan
kysera debug profile --query "SELECT * FROM orders" --show-plan

# Compare two queries
kysera debug profile \
  --query "SELECT * FROM users WHERE id = 1" \
  --compare "SELECT * FROM users WHERE email = 'test@example.com'"

# Custom iterations
kysera debug profile --query "SELECT 1" --iterations 1000 --warmup 50
```

### Output {#output-1}

Hasil profile mencakup:

**Metrik Performa:**

- Durasi rata-rata
- Durasi minimum/maksimum
- Persentil P50 (Median), P95, P99
- Standar deviasi

**Distribusi Waktu Respons:**

- Histogram yang menampilkan distribusi waktu

**Rencana Eksekusi** (dengan `--show-plan`):

- PostgreSQL: output EXPLAIN ANALYZE
- MySQL: output EXPLAIN
- SQLite: output EXPLAIN QUERY PLAN

**Analisis:**

- Peringkat performa (Excellent/Good/Moderate/Poor)
- Peringkat konsistensi berdasarkan standar deviasi

## errors {#errors}

Analisis error dan diagnostik.

```bash
kysera debug errors [options]
```

### Opsi {#options-2}

| Opsi                     | Deskripsi                                                          |
| ------------------------ | ------------------------------------------------------------------ |
| `-s, --since <datetime>` | Tampilkan error sejak waktu tertentu (ISO 8601)                    |
| `--until <datetime>`     | Tampilkan error hingga waktu tertentu (ISO 8601)                   |
| `-l, --limit <n>`        | Batasi jumlah hasil (default: 100)                                 |
| `-p, --pattern <regex>`  | Filter error berdasarkan pola                                      |
| `-g, --group-by <field>` | Kelompokkan menurut: error, table, operation, user (default: error) |
| `--show-queries`         | Tampilkan kueri yang gagal                                         |
| `--json`                 | Output sebagai JSON                                                |
| `-c, --config <path>`    | Path ke file konfigurasi                                           |

### Contoh {#examples-2}

```bash
# Show recent errors
kysera debug errors

# Show errors in a time window
kysera debug errors --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by pattern and show the failing queries
kysera debug errors --pattern "unique" --show-queries

# Group errors by table
kysera debug errors --group-by table
```

## circuit-breaker {#circuit-breaker}

Status dan pengelolaan circuit breaker.

```bash
kysera debug circuit-breaker [options]
```

### Opsi {#options-3}

| Opsi                   | Deskripsi                                          |
| ---------------------- | -------------------------------------------------- |
| `-a, --action <type>`  | Aksi: status, reset, open, close (default: status) |
| `-s, --service <name>` | Nama layanan: database, cache, api                 |
| `-w, --watch`          | Mode watch - pantau secara real-time               |
| `--force`              | Konfirmasi reset tanpa prompt                      |
| `--json`               | Output sebagai JSON                                |
| `-c, --config <path>`  | Path ke file konfigurasi                           |

### Contoh {#examples-3}

```bash
# Check circuit breaker status
kysera debug circuit-breaker --action status

# Check specific service
kysera debug circuit-breaker --service database

# Reset circuit breaker
kysera debug circuit-breaker --action reset

# Manually open circuit breaker
kysera debug circuit-breaker --action open --service database

# Close circuit breaker
kysera debug circuit-breaker --action close --service database

# Watch mode - real-time monitoring
kysera debug circuit-breaker --watch

# Configure threshold and timeout
kysera debug circuit-breaker --threshold 10 --timeout 60000
```

### Status Circuit Breaker {#circuit-breaker-states}

| Status      | Deskripsi                                  |
| ----------- | ------------------------------------------ |
| `CLOSED`    | Operasi normal, permintaan diteruskan      |
| `OPEN`      | Sirkuit terbuka, permintaan langsung gagal |
| `HALF_OPEN` | Menguji apakah layanan telah pulih         |

Reset memerlukan `--force` secara eksplisit dalam mode non-interaktif atau JSON. Pembacaan dan penulisan menggunakan database `--config` yang sama; hanya layanan yang dipilih yang diubah. Keberhasilan dilaporkan setelah proses persistensi selesai. State yang tidak ada dilaporkan sebagai observasi kosong, dan error koneksi atau penulisan akan menggagalkan perintah alih-alih membuat nilai default yang tampak sehat.

`--watch` adalah tampilan status interaktif. Perintah ini membaca ulang database yang dipilih satu detik setelah setiap pembaruan selesai, sehingga kueri tidak pernah tumpang tindih dan pembacaan yang lambat atau gagal tidak dapat ditampilkan sebagai snapshot sehat yang baru. Ctrl+C atau SIGTERM menghentikan tampilan setelah pembacaan yang sedang berjalan selesai dibersihkan. Otomatisasi JSON menggunakan snapshot `--json` terpisah; menggabungkan JSON atau mutasi dengan `--watch` akan ditolak sebelum terhubung. Ambang batas error dan interval percobaan ulang diamati dari runtime state yang tersimpan; perintah ini tidak mengonfigurasinya.

## analyzer {#analyzer}

Penganalisis kueri untuk mengidentifikasi peluang optimasi, penggunaan indeks, dan wawasan performa.

```bash
kysera debug analyzer [options]
```

### Opsi {#options-4}

| Opsi                  | Deskripsi                                |
| --------------------- | ---------------------------------------- |
| `-q, --query <sql>`   | Kueri SQL yang akan dianalisis           |
| `-t, --table <name>`  | Analisis kueri untuk tabel tertentu      |
| `-e, --explain`       | Tampilkan rencana eksekusi               |
| `-s, --suggestions`   | Tampilkan saran optimasi (default: true) |
| `-i, --indexes`       | Analisis penggunaan indeks               |
| `--statistics`        | Tampilkan statistik tabel                |
| `--json`              | Output sebagai JSON                      |
| `-c, --config <path>` | Path ke file konfigurasi                 |

### Contoh {#examples-4}

```bash
# Analyze a specific query
kysera debug analyzer --query "SELECT * FROM users WHERE email = 'test@example.com'"

# Analyze with execution plan
kysera debug analyzer --query "SELECT * FROM orders" --explain

# Analyze table indexes
kysera debug analyzer --table users --indexes

# Show table statistics
kysera debug analyzer --table orders --statistics

# Get optimization suggestions
kysera debug analyzer --query "SELECT * FROM users" --suggestions

# Full analysis with all features
kysera debug analyzer --table users --indexes --statistics --suggestions

# Output as JSON
kysera debug analyzer --table users --json
```

### Output {#output-2}

**Analisis Kueri:**

- Estimasi biaya dan jumlah baris
- Rekomendasi indeks
- Deteksi indeks yang hilang
- Skor kompleksitas kueri

**Analisis Indeks (dengan `--indexes`):**

- Statistik penggunaan indeks
- Indeks yang tidak terpakai
- Indeks duplikat
- Indeks yang direkomendasikan

**Statistik Tabel (dengan `--statistics`):**

- Jumlah baris
- Ukuran tabel
- Ukuran indeks
- Ukuran baris rata-rata

## Konfigurasi {#configuration}

Perintah debug menggunakan konfigurasi database dari `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Persyaratan {#requirements}

Beberapa fitur debug memerlukan pengaturan tambahan:

### Tabel Logging Kueri {#query-logging-table}

Untuk `debug sql` tanpa mode watch:

```sql
CREATE TABLE query_logs (
  id SERIAL PRIMARY KEY,
  query_text TEXT NOT NULL,
  duration_ms INTEGER,
  error TEXT,
  executed_at TIMESTAMP DEFAULT NOW()
);
```

### Plugin Debug Kysera {#kysera-debug-plugin}

Untuk logging kueri otomatis, bungkus database Anda dengan `withDebug` dari `@kysera/debug`:

```typescript
import { withDebug } from '@kysera/debug'

const db = withDebug(baseDb, {
  logQuery: true, // Log every query (default: true)
  logParams: false, // Include bound parameters
  slowQueryThreshold: 1000, // ms; slower queries are flagged
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms): ${sql}`)
  },
  maxMetrics: 1000 // Metrics buffer size
})
```

`logger` kustom juga dapat diberikan untuk mengarahkan output melalui sistem logging Anda sendiri.

## Lihat Juga {#see-also}

- [Perintah Health](/id/docs/cli/health) - Pemantauan kesehatan database
- [@kysera/debug](/id/docs/api/debug) - API plugin debug
- [@kysera/infra](/id/docs/api/infra) - Circuit breaker dan ketahanan
