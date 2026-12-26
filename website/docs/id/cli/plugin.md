---
title: "plugin"
description: "Manajemen dan konfigurasi plugin"
slug: "/id/docs/cli/plugin"
locale: "id"
canonicalId: "cli/plugin"
canonicalSha256: "928d011acd2df52a"
---

# kysera plugin {#kysera-plugin}

Alat manajemen dan konfigurasi plugin untuk menemukan, mengaktifkan, dan mengonfigurasi plugin Kysera.

## Perintah {#commands}

| Perintah  | Deskripsi                                    |
| --------- | -------------------------------------------- |
| `list`    | Menampilkan daftar plugin yang tersedia dan terpasang |
| `enable`  | Mengaktifkan plugin                          |
| `disable` | Menonaktifkan plugin                         |
| `config`  | Mengonfigurasi pengaturan plugin             |

## list {#list}

Daftar default memeriksa paket yang terpasang di bawah `node_modules/@kysera` dan entri lokal `plugins/`. `--available` menampilkan katalog bawaan yang versi contohnya tidak mencerminkan registry. Jika kedua flag disetel, `--installed` lebih diutamakan.

```bash
kysera plugin list [options]
```

### Opsi {#options}

| Opsi                    | Deskripsi                                     |
| ----------------------- | --------------------------------------------- |
| `--installed`           | Tampilkan hanya plugin yang terpasang         |
| `--available`           | Tampilkan katalog bawaan                      |
| `--enabled`             | Tampilkan hanya plugin yang aktif             |
| `--disabled`            | Tampilkan hanya plugin yang nonaktif          |
| `-c, --category <type>` | Filter berdasarkan kategori                   |
| `-s, --search <query>`  | Cari plugin berdasarkan nama atau deskripsi   |
| `--show-details`        | Tampilkan informasi detail plugin             |
| `--json`                | Keluarkan sebagai JSON                        |
| `--config <path>`       | Path ke berkas konfigurasi                    |

### Kategori Plugin {#plugin-categories}

| Kategori     | Deskripsi                    |
| ------------ | ---------------------------- |
| `database`   | Plugin tingkat basis data    |
| `schema`     | Plugin modifikasi skema      |
| `query`      | Plugin peningkatan kueri     |
| `audit`      | Plugin audit dan logging     |
| `cache`      | Plugin caching               |
| `validation` | Plugin validasi              |

### Contoh {#examples}

```bash
# List local plugins
kysera plugin list

# List installed plugins only
kysera plugin list --installed

# Show the built-in catalog
kysera plugin list --available

# Filter by category
kysera plugin list --category audit

# Search plugins
kysera plugin list --search "soft delete"

# Show detailed information
kysera plugin list --show-details

# Show only enabled plugins
kysera plugin list --enabled
```

### Output {#output}

Daftar lokal mengambil nama dan versi dari manifes paket. Gunakan `--show-details` untuk melihat metadata tambahan jika tersedia. Status aktif yang ditampilkan mencerminkan konfigurasi yang dimuat. Periksa pengaturan executor aplikasi untuk memverifikasi perilaku runtime.

### Status Plugin {#plugin-status}

| Status    | Indikator | Deskripsi                              |
| --------- | --------- | -------------------------------------- |
| Aktif     | ●         | Diaktifkan di konfigurasi              |
| Nonaktif  | ●         | Plugin terpasang tetapi tidak aktif    |
| Terpasang | ●         | Plugin terpasang, status tidak diketahui |
| Tersedia  | ◯         | Tercantum dalam katalog bawaan         |

## enable {#enable}

Mengaktifkan plugin yang terpasang.

```bash
kysera plugin enable [name] [options]
```

### Argumen {#arguments}

| Argumen | Deskripsi                                                |
| ------- | -------------------------------------------------------- |
| `name`  | Nama plugin (mis., @kysera/audit); opsional dengan `--all` |

### Opsi {#options-1}

| Opsi              | Deskripsi                              |
| ----------------- | -------------------------------------- |
| `--all`           | Aktifkan semua plugin yang terpasang   |
| `-f, --force`     | Paksa aktifkan tanpa pemeriksaan       |
| `--configure`     | Konfigurasi plugin setelah diaktifkan  |
| `--restart`       | Tampilkan pengingat restart            |
| `--json`          | Keluarkan sebagai JSON                 |
| `--config <path>` | Path ke berkas konfigurasi             |

### Contoh {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### Efek {#effect}

CLI memvalidasi plugin dan menyimpan status aktifnya di konfigurasi yang dipilih. `--restart` mencetak pengingat. Terapkan konfigurasi baru di aplikasi Anda dan mulai ulang secara terpisah bila diperlukan.

## disable {#disable}

Menonaktifkan plugin yang aktif tanpa menghapus pemasangannya.

```bash
kysera plugin disable [name] [options]
```

### Argumen {#arguments-1}

| Argumen | Deskripsi                                                |
| ------- | -------------------------------------------------------- |
| `name`  | Nama plugin (mis., @kysera/audit); opsional dengan `--all` |

### Opsi {#options-2}

| Opsi              | Deskripsi                                       |
| ----------------- | ----------------------------------------------- |
| `--all`           | Nonaktifkan semua plugin yang aktif             |
| `-f, --force`     | Paksa nonaktifkan tanpa pemeriksaan dependensi  |
| `--keep-config`   | Pertahankan konfigurasi plugin                  |
| `--restart`       | Tampilkan pengingat restart                     |
| `--json`          | Keluarkan sebagai JSON                          |
| `--config <path>` | Path ke berkas konfigurasi                      |

### Contoh {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### Efek {#effect-1}

CLI menyimpan `enabled: false` dan membiarkan paket tetap terpasang. Gunakan `--keep-config` untuk mempertahankan pengaturan. Aplikasi yang sedang berjalan akan terus menggunakan plugin yang ada hingga memuat ulang konfigurasinya.

## config {#config}

Mengonfigurasi pengaturan plugin.

```bash
kysera plugin config [name] [options]
```

### Argumen {#arguments-2}

| Argumen | Deskripsi                               |
| ------- | --------------------------------------- |
| `name`  | Nama plugin (mis., @kysera/soft-delete) |

### Opsi {#options-3}

| Opsi              | Deskripsi                                       |
| ----------------- | ----------------------------------------------- |
| `-g, --get <key>` | Ambil nilai konfigurasi                         |
| `-s, --set <key>` | Setel kunci konfigurasi                         |
| `--value <value>` | Nilai untuk kunci yang diberikan lewat `--set`  |
| `--reset`         | Atur ulang ke konfigurasi default               |
| `--force`         | Konfirmasi pengaturan ulang tanpa prompt        |
| `--show`          | Tampilkan konfigurasi saat ini                  |
| `--edit`          | Sunting konfigurasi secara interaktif           |
| `--validate`      | Validasi konfigurasi                            |
| `--export <file>` | Ekspor konfigurasi ke berkas                    |
| `--import <file>` | Impor konfigurasi dari berkas                   |
| `--json`          | Keluarkan sebagai JSON                          |
| `--config <path>` | Path ke berkas konfigurasi                      |

Menyetel nilai menggunakan pasangan `--set <key> --value <value>` — satu kunci per pemanggilan; jalankan perintah lagi untuk setiap kunci tambahan.

### Contoh {#examples-3}

```bash
# Show current configuration
kysera plugin config @kysera/soft-delete --show

# Set a configuration value (one key per invocation)
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at

# Get a specific value
kysera plugin config @kysera/soft-delete --get deletedAtColumn

# Edit interactively
kysera plugin config @kysera/audit --edit

# Reset to defaults
kysera plugin config @kysera/soft-delete --reset
```

### Konfigurasi di kysera.config.ts {#configuration-in-kyseraconfigts}

Konfigurasi plugin disimpan di berkas konfigurasi di bawah kunci `softDelete`, `timestamps`, `audit`, dan `rls`:

```typescript example
export default {
  plugins: {
    softDelete: {
      enabled: true,
      deletedAtColumn: 'deleted_at',
      includeDeleted: false
    },
    timestamps: {
      enabled: true,
      createdAtColumn: 'created_at',
      updatedAtColumn: 'updated_at'
    },
    audit: {
      enabled: true,
      auditTable: 'audit_logs'
    }
  }
}
```

## Plugin Resmi {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

Dukungan soft delete dengan pemfilteran otomatis.

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

Timestamp `created_at` dan `updated_at` otomatis.

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

Logging audit yang komprehensif.

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

Row-Level Security untuk aplikasi multi-tenant.

```bash
kysera plugin enable @kysera/rls
```

## Plugin Kustom {#custom-plugins}

Anda dapat membuat plugin kustom di direktori `plugins/`:

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

Plugin kustom ditemukan secara otomatis oleh `kysera plugin list`.

## Lihat Juga {#see-also}

- [Ringkasan Plugin](/id/docs/plugins/overview) - Arsitektur plugin
- [@kysera/soft-delete](/id/docs/plugins/soft-delete) - Plugin soft delete
- [@kysera/audit](/id/docs/plugins/audit) - Plugin audit
- [@kysera/timestamps](/id/docs/plugins/timestamps) - Plugin timestamps
- [Membuat Plugin](/id/docs/plugins/authoring-guide) - Membuat plugin kustom

## Penggunaan non-interaktif dan pembatalan {#non-interactive-use-and-cancellation}

`plugin enable --all`, `plugin disable --all`, dan `plugin config --reset`
memerlukan konfirmasi positif. Di CI, pipe, atau mode `--json`, tambahkan `--force`
secara eksplisit. Untuk enable/disable, `--force` juga melewati pemeriksaan plugin
yang terdokumentasi; opsi ini bukan sekadar opsi tampilan. Memilih plugin dan
menyunting bidangnya memerlukan terminal interaktif. Gunakan nama eksplisit dan
`--set --value` dalam otomatisasi. Membatalkan pilihan atau bidang yang sedang
disunting akan berhenti tanpa menyimpan konfigurasi parsial.

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
