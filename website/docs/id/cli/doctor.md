---
title: "doctor"
description: "Mendiagnosis kesehatan lingkungan, konfigurasi, driver, dan basis data"
slug: "/id/docs/cli/doctor"
locale: "id"
canonicalId: "cli/doctor"
canonicalSha256: "9db813c09c9f2259"
---

# kysera doctor {#kysera-doctor}

Pemeriksaan kewajaran lingkungan sekali jalan. Gunakan `kysera doctor` saat ada yang terasa janggal — CLI tidak dapat menemukan konfigurasi Anda, driver tidak mau dimuat, migrasi berperilaku tidak terduga — atau sebagai langkah pertama di pipeline CI untuk gagal lebih cepat sebelum menjalankan migrasi. Perintah ini memeriksa runtime, penemuan dan validasi konfigurasi, driver basis data, konektivitas basis data, status migrasi, serta versi paket `@kysera/*` yang terpasang, lalu mencetak laporan pass/warn/fail.

```bash
kysera doctor
```

## Opsi {#options}

| Opsi                  | Deskripsi                    |
| --------------------- | ---------------------------- |
| `--json`              | Keluaran dalam format JSON   |
| `-c, --config <path>` | Jalur ke berkas konfigurasi  |

## Apa yang Diperiksa {#what-gets-checked}

Pemeriksaan diberi namespace `<section>.<name>` dan dikelompokkan ke dalam lima bagian:

| Bagian     | Pemeriksaan                                                                                                                                                                            |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime`  | Versi Node terhadap batasan `engines` CLI (`>=22.18.0`); platform/arsitektur (melaporkan Bun saat berjalan di bawah Bun)                                                               |
| `config`   | Berkas konfigurasi mana yang terpilih dalam penemuan (`--config` > `KYSERA_CONFIG` > pencarian ke atas); input lingkungan yang terlihat (`DATABASE_URL`, `.env`); validasi              |
| `drivers`  | Apakah driver untuk dialek yang dikonfigurasi (`pg`, `mysql2`, atau `better-sqlite3`) dapat diimpor, dan versi mana yang terselesaikan                                                 |
| `database` | Konektivitas beserta latensi (`SELECT 1`); status migrasi (keberadaan tabel pelacakan, jumlah yang sudah dijalankan vs tertunda)                                                        |
| `versions` | Versi CLI itu sendiri ditambah setiap paket `@kysera/*` yang ditemukan di `node_modules`, dengan peringatan saat versinya menyimpang dari versi CLI                                    |

Setiap pemeriksaan melaporkan hasil alih-alih membatalkan proses: lingkungan yang bermasalah adalah masukan yang memang diantisipasi di sini, sehingga pemeriksaan yang gagal menjadi status `fail` dan bagian lainnya tetap berjalan. Pemeriksaan yang bergantung pada prasyarat yang tidak ada (tidak ada basis data yang dikonfigurasi, basis data tidak dapat dijangkau) dilaporkan sebagai peringatan yang dilewati, bukan kegagalan.

## Kode Keluar {#exit-code}

`kysera doctor` keluar dengan kode `0` saat tidak ada pemeriksaan yang gagal — peringatan diperbolehkan — dan `1` jika sebaliknya. Hal ini membuatnya dapat langsung digunakan sebagai gerbang CI.

## Contoh {#example}

```bash
$ kysera doctor

Kysera Doctor

Runtime
  [OK] node: v24.13.0 (satisfies >=22.18.0)
  [OK] platform: darwin arm64 (node v24.13.0)

Configuration
  [OK] discovery: /work/my-app/kysera.config.ts
  [OK] env: DATABASE_URL not set; .env present; --config not given
  [OK] validation: valid (dialect: postgres)

Drivers
  [OK] pg: v8.23.1 (dialect: postgres)

Database
  [OK] connect: connected in 4ms (dialect: postgres)
  [WARN] migrations: 12 executed, 2 pending (directory: migrations) - run 'kysera migrate up'

Versions
  [OK] cli: @kysera/cli v0.10.7
  [OK] packages: 4 package(s) at v0.10.7: core@0.10.7, dal@0.10.7, executor@0.10.7, repository@0.10.7

Summary: 9 pass, 1 warn, 0 fail
```

## Keluaran JSON {#json-output}

Dengan `--json`, laporan berupa satu objek — `checks` adalah array `{ id, status, detail }` dan `summary` mengagregasi jumlahnya, dengan `summary.status` bernilai status individu terburuk:

```bash
kysera doctor --json
```

```json
{
  "checks": [
    { "id": "runtime.node", "status": "pass", "detail": "v24.13.0 (satisfies >=22.18.0)" },
    { "id": "config.validation", "status": "pass", "detail": "valid (dialect: postgres)" },
    { "id": "database.connect", "status": "pass", "detail": "connected in 4ms (dialect: postgres)" },
    { "id": "database.migrations", "status": "warn", "detail": "12 executed, 2 pending (directory: migrations) - run 'kysera migrate up'" }
  ],
  "summary": { "pass": 9, "warn": 1, "fail": 0, "status": "warn" }
}
```

## Resep CI {#ci-recipes}

```bash
# Gate a pipeline on the environment being sane (exit 1 on any failure)
kysera doctor

# Fail the build even on warnings
kysera doctor --json | jq -e '.summary.status == "pass"'

# Extract just the failing checks for a build annotation
kysera doctor --json | jq '[.checks[] | select(.status == "fail")]'
```

:::tip{title="Peringatan bersifat informasional"}
Migrasi yang tertunda, berkas konfigurasi yang hilang (nilai bawaan digunakan), atau penyimpangan versi `@kysera/*` semuanya muncul sebagai `warn`, bukan `fail` — kode keluar tetap `0`. Gunakan bentuk yang lebih ketat `jq -e '.summary.status == "pass"'` bila Anda ingin peringatan juga menggagalkan build.
:::

## Lihat Juga {#see-also}

- [health](/id/docs/cli/health) — pemeriksaan kesehatan berkala dan metrik setelah lingkungan dipastikan baik
- [migrate](/id/docs/cli/migrate) — tindak lanjuti peringatan migrasi yang tertunda
- [Konfigurasi](/id/docs/cli/configuration) — cara kerja penemuan dan prioritas konfigurasi
