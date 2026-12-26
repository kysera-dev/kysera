---
title: "repository"
description: "Introspeksi dan pengelolaan repositori"
slug: "/id/docs/cli/repository"
locale: "id"
canonicalId: "cli/repository"
canonicalSha256: "50f71fc71e18541f"
---

# kysera repository {#kysera-repository}

Alat introspeksi dan pengelolaan repositori untuk menganalisis dan memvalidasi kelas repositori Anda.

## Perintah {#commands}

| Perintah   | Deskripsi                                            |
| ---------- | ---------------------------------------------------- |
| `list`     | Menampilkan daftar semua kelas repositori di proyek  |
| `inspect`  | Memeriksa repositori secara terperinci               |
| `validate` | Memvalidasi skema terhadap basis data                |
| `methods`  | Menampilkan metode repositori yang tersedia          |

## list {#list}

Menampilkan daftar semua kelas repositori yang ditemukan di proyek.

```bash
kysera repository list [options]
```

### Opsi {#options}

| Opsi                     | Deskripsi                                                   |
| ------------------------ | ----------------------------------------------------------- |
| `-d, --directory <path>` | Direktori yang akan dipindai (default: src)                 |
| `-p, --pattern <glob>`   | Pola file yang dicocokkan (default: \**/*Repository.ts)     |
| `--show-methods`         | Menampilkan metode repositori                               |
| `--show-schemas`         | Menampilkan skema entitas                                   |
| `--json`                 | Mengeluarkan hasil sebagai JSON                             |
| `--config <path>`        | Jalur ke file konfigurasi                                   |

### Contoh {#examples}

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

### Keluaran {#output}

**Tampilan Tabel (default):**

| Repositori     | Tabel | Jalur                       | Metode  | Fitur |
| -------------- | ----- | --------------------------- | ------- | ----- |
| UserRepository | users | src/repos/UserRepository.ts | 12      | V P S |

Indikator fitur:

- `V` - Memiliki validasi (Zod/Valibot)
- `P` - Memiliki paginasi
- `S` - Memiliki soft delete

**Tampilan Terperinci (dengan `--show-methods` atau `--show-schemas`):**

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

### Ringkasan {#summary}

Perintah ini menyediakan ringkasan yang menampilkan:

- Total repositori yang ditemukan
- Persentase dengan validasi
- Persentase dengan paginasi
- Persentase dengan soft delete

## inspect {#inspect}

Memeriksa repositori tertentu secara terperinci.

```bash
kysera repository inspect [options]
```

Repositori dipilih menggunakan `-f/--file` atau `-c/--className` — tidak ada argumen posisional.

### Opsi {#options-1}

| Opsi                     | Deskripsi                                |
| ------------------------ | ---------------------------------------- |
| `-f, --file <path>`      | File repositori yang akan diperiksa      |
| `-c, --className <name>` | Nama kelas repositori                    |
| `--show-ast`             | Menampilkan abstract syntax tree         |
| `--show-dependencies`    | Menampilkan grafik dependensi            |
| `--show-complexity`      | Menampilkan metrik kompleksitas          |
| `--show-database`        | Menampilkan informasi tabel basis data   |
| `--json`                 | Mengeluarkan hasil sebagai JSON          |
| `--config <path>`        | Jalur ke file konfigurasi                |

### Contoh {#examples-1}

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

### Keluaran {#output-1}

Pemeriksaan menyediakan:

- Jalur dan lokasi file
- Nama tabel
- Tipe entitas
- Semua metode beserta signature-nya
- Dependensi
- Plugin yang digunakan
- Detail skema validasi

## validate {#validate}

Memvalidasi skema repositori terhadap skema basis data yang sebenarnya.

```bash
kysera repository validate [options]
```

### Opsi {#options-2}

| Opsi                     | Deskripsi                                               |
| ------------------------ | ------------------------------------------------------- |
| `-d, --directory <path>` | Direktori yang akan dipindai (default: src)             |
| `-p, --pattern <glob>`   | Pola file yang dicocokkan (default: \**/*Repository.ts) |
| `--fix`                  | Mencoba memperbaiki masalah                             |
| `--force`                | Mengonfirmasi perbaikan otomatis tanpa meminta konfirmasi |
| `--strict`               | Validasi ketat (gagal jika ada peringatan)              |
| `--show-details`         | Menampilkan hasil validasi terperinci                   |
| `--json`                 | Mengeluarkan hasil sebagai JSON                         |
| `--config <path>`        | Jalur ke file konfigurasi                               |

### Contoh {#examples-2}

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

### Pemeriksaan Validasi {#validation-checks}

Validator memeriksa:

| Pemeriksaan        | Deskripsi                                               |
| ------------------ | ------------------------------------------------------- |
| Keberadaan kolom   | Properti skema cocok dengan kolom basis data            |
| Kompatibilitas tipe | Tipe TypeScript cocok dengan tipe SQL                  |
| Field nullable     | Properti opsional cocok dengan batasan NULL             |
| Primary key        | Field ID cocok dengan definisi primary key              |
| Foreign key        | Referensi cocok dengan batasan foreign key              |

### Keluaran {#output-2}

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

Menampilkan metode yang tersedia di seluruh repositori.

```bash
kysera repository methods [options]
```

### Opsi {#options-3}

| Opsi                      | Deskripsi                                                         |
| ------------------------- | ----------------------------------------------------------------- |
| `-r, --repository <name>` | Nama kelas repositori                                             |
| `-f, --file <path>`       | Jalur file repositori                                             |
| `-g, --group-by <type>`   | Kelompokkan berdasarkan: visibility, type, category (default: visibility) |
| `--filter <pattern>`      | Saring metode berdasarkan pola nama                               |
| `--show-signatures`       | Menampilkan signature metode lengkap                              |
| `--show-examples`         | Menampilkan contoh penggunaan                                     |
| `--show-complexity`       | Menampilkan metrik kompleksitas                                   |
| `--markdown`              | Mengeluarkan hasil sebagai dokumentasi markdown                   |
| `--json`                  | Mengeluarkan hasil sebagai JSON                                   |
| `--config <path>`         | Jalur ke file konfigurasi                                         |

### Contoh {#examples-3}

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

### Keluaran {#output-3}

**Tampilan default:**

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

**Dengan signature:**

```
UserRepository:
  • findById(id: string): Promise<User | null>
  • findByEmail(email: string): Promise<User | null>
  • create(data: CreateUserInput): Promise<User>
  ...
```

## Kasus Penggunaan {#use-cases}

### Tinjauan Kode {#code-review}

```bash
# Check repository coverage
kysera repository list

# Verify validation is in place
kysera repository list --show-schemas
```

### Sinkronisasi Basis Data {#database-sync}

```bash
# Check for schema drift
kysera repository validate

# Get fix suggestions after migration
kysera repository validate --fix
```

### Dokumentasi {#documentation}

```bash
# Generate method inventory
kysera repository methods --file src/repositories/UserRepository.ts --json > repository-methods.json

# Export repository details
kysera repository list --json --show-methods > repositories.json
```

### Onboarding Tim {#onboarding}

```bash
# Understand available queries
kysera repository methods --filter "find*"

# Inspect specific repository
kysera repository inspect -c UserRepository
```

## Konfigurasi {#configuration}

Perintah repositori memindai direktori yang ditentukan oleh `-d/--directory` (default: `src`) dengan glob `-p/--pattern` (default: `**/*Repository.ts`). Lokasi keluaran untuk kode yang dihasilkan berasal dari bagian `generate` pada `kysera.config.ts`:

```typescript example
export default {
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

## Lihat Juga {#see-also}

- [Perintah Generate](/id/docs/cli/generate) - Menghasilkan kode repositori
- [@kysera/repository](/id/docs/api/repository) - API Repositori
- [Pola Repository](/id/docs/core-concepts/repository-pattern) - Konsep repositori
