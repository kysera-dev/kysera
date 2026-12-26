---
title: "Ikhtisar CLI"
description: "Ikhtisar dan instalasi alat CLI Kysera"
slug: "/id/docs/cli/overview"
locale: "id"
canonicalId: "cli/overview"
canonicalSha256: "caf87be05c025e6a"
---

# Kysera CLI {#kysera-cli}

Antarmuka baris perintah untuk Kysera - manajemen database, migrasi, pembuatan kode, dan lainnya.

## Instalasi {#installation}

Gunakan Node.js 22.18 atau yang lebih baru untuk CLI. Konfigurasikan [registri Omnitron](/id/docs/getting-started#prerequisites) di root proyek. Registri tersebut juga menyediakan `@xec-sh/kit` dan menjadi proxy untuk dependensi pihak ketiga. Membaca paket tidak memerlukan login.

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.7
npm exec -- kysera --version
npm exec -- kysera --help
```

## Mulai Cepat {#quick-start}

Jalankan perintah-perintah ini dari proyek yang telah dikonfigurasi. Starter membuat pengaturan registrinya sendiri. Gunakan direktori baru dan database pengembangan yang kosong. Untuk memeriksa file sebelum menginstal dependensi, tambahkan `--no-install` dan jalankan `npm install` di proyek yang dihasilkan setelahnya.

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

## Opsi Global {#global-options}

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

Flag global dikenali **baik sebelum maupun sesudah** subperintah — `kysera --json migrate status` dan `kysera migrate status --json` berperilaku identik. Ketika sebuah subperintah mendefinisikan flag yang sama, nilai yang diberikan pada subperintah tersebut yang berlaku.

Perintah root secara sengaja mendaftarkan `--version` dan `--quiet` hanya sebagai flag panjang (long-only), sehingga singkatan satu huruf seperti `-v` dan `-q` selalu menjadi milik subperintah yang Anda jalankan: `kysera migrate status -v` mengaktifkan output verbose, dan `kysera query analyze -q "SELECT 1"` meneruskan kueri tersebut.

## Kontrak CLI {#cli-contracts}

Aturan berikut berlaku di setiap perintah — buatlah skrip berdasarkan kontrak ini dengan yakin:

- **stdout adalah data, stderr adalah diagnostik.** Hasil (JSON, tabel, SQL yang dihasilkan) masuk ke stdout; catatan progres, peringatan, dan error masuk ke stderr. `kysera migrate list --json > list.json` tidak akan pernah menangkap noise spinner.
- **JSON adalah format output, bukan persetujuan.** Perintah dengan hasil JSON mengeluarkannya di stdout; error menggunakan dokumen JSON (`{ "error": { name, message, code, suggestions } }`) di stderr. Pengeditan interaktif tidak dapat berjalan dalam mode JSON; `init --json` gagal sebelum menulis karena scaffolding proyek tidak memiliki kontrak hasil JSON.
- **Kode keluar (exit code).** `0` jika berhasil, `1` jika terjadi kegagalan apa pun. `--help` dan `--version` keluar dengan `0`. `kysera doctor` keluar dengan `0` ketika tidak ada pemeriksaan yang gagal (peringatan diperbolehkan).
- **Konfirmasi bersifat eksplisit.** Pembuatan/kloning skema yang dijaga, pembersihan (purge), pemulihan audit, perubahan plugin massal, reset konfigurasi, dan perbaikan otomatis memerlukan konfirmasi positif. Tanpa kedua stream TTY, atau dalam mode JSON, perintah akan gagal dengan `CONFIRMATION_REQUIRED` kecuali `--force` diberikan. Penolakan dan pembatalan prompt tidak pernah dianggap sebagai persetujuan.
- **Dukungan dry-run dideklarasikan.** Perintah yang dipilih harus mencantumkan `--dry-run` di bantuannya; jika tidak, `DRY_RUN_UNSUPPORTED` menghentikan eksekusi sebelum aksinya berjalan. Migrasi serta generator audit/RLS mengimplementasikan pratinjau tanpa penulisan.
- **Startup.** Pohon perintah didaftarkan secara eager dan dependensi berat dimuat secara lazy.
- **Versi dari paket.** `kysera --version` melaporkan versi paket `@kysera/cli`.

## Grup Perintah {#command-groups}

### [init](/id/docs/cli/init) {#init}

Hilangkan nama untuk memulai penyiapan interaktif, atau berikan nama dan opsi untuk eksekusi berskrip.

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/id/docs/cli/doctor) {#doctor}

Mendiagnosis kesehatan lingkungan, konfigurasi, driver, dan database.

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/id/docs/cli/migrate) {#migrate}

Manajemen migrasi database, dibangun di atas `@kysera/migrations` (dengan advisory-lock dan terverifikasi checksum).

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

### [generate](/id/docs/cli/generate) {#generate}

Pembuatan kode dari skema database (alias: `kysera g`).

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/id/docs/cli/db) {#db}

Utilitas database.

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/id/docs/cli/schema) {#schema}

Manajemen skema PostgreSQL untuk arsitektur multi-tenant.

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/id/docs/cli/health) {#health}

Pemantauan kesehatan.

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/id/docs/cli/test) {#test}

Manajemen lingkungan pengujian.

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/id/docs/cli/audit) {#audit}

Pencatatan audit dan pelacakan riwayat.

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/id/docs/cli/rls) {#rls}

Row-Level Security PostgreSQL native dari modul `defineRLSSchema`.

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/id/docs/cli/debug) {#debug}

Alat debugging dan analisis performa.

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/id/docs/cli/query) {#query}

Utilitas kueri database.

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/id/docs/cli/repository) {#repository}

Introspeksi dan manajemen repositori.

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/id/docs/cli/plugin) {#plugin}

Manajemen dan konfigurasi plugin.

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## Konfigurasi {#configuration}

Buat `kysera.config.ts` di root proyek Anda. Ekspor objek biasa atau gunakan [`defineConfig`](/id/docs/cli/configuration#configuration-file) untuk pemeriksaan tipe.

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

Pengaturan diselesaikan dengan urutan prioritas **flags > environment > `.env` > file konfigurasi > default**: file `.env` di direktori kerja dimuat secara otomatis (tidak pernah menimpa variabel yang sudah diatur di lingkungan), `DATABASE_URL` menimpa koneksi yang dikonfigurasi, dan `KYSERA_CONFIG` menentukan nama file konfigurasi ketika `--config` tidak diberikan. Lihat [Konfigurasi](/id/docs/cli/configuration) untuk referensi lengkap.

## Pelengkapan Shell {#shell-completions}

Skrip tab-completion untuk bash, zsh, dan fish dibuat dari pohon perintah aktual (seluruh 15 perintah tingkat atas dan 61 subperintah, termasuk opsi per subperintah dan nilai enum). Skrip tersebut tersedia di repositori Kysera di bawah [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions) — ambil file untuk shell Anda:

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

Pelengkapan juga mencakup nilai opsi enumerasi, misalnya `kysera init --database <TAB>` menawarkan `postgres mysql sqlite`.

## Dukungan Lingkungan {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **Database**: PostgreSQL, MySQL, SQLite
