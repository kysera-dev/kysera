---
title: "Merilis Kysera"
description: "Siapkan batch Kysera bertag, wajibkan CI, serta verifikasi registri dan GitHub Release melalui Xec."
slug: "/id/docs/guides/releasing"
locale: "id"
canonicalId: "guides/releasing"
canonicalSha256: "030ea3539e7870f1"
---

# Merilis Kysera {#releasing-kysera}

Kysera menerbitkan pustaka-pustakanya beserta `@kysera/cli` secara
bersamaan. Satu versi, satu commit, dan satu set arsip menandai rilis
tersebut. Simpan arsip tersebut hingga Xec mengonfirmasi registri maupun
GitHub.

## Prasyarat {#private-registry-release}

Bekerjalah dari checkout `main` yang bersih dengan riwayat Git lengkap,
Node.js 22.18 atau yang lebih baru, versi pnpm yang di-pin di
`package.json`, npm, dan `tar`. Pastikan `origin` mengarah ke repositori
Kysera dan Anda dapat melakukan push ke branch serta tag tersebut.
Autentikasi `gh` dengan izin untuk membaca workflow run dan membuat rilis.

Tetapkan `VERSION` ke versi stabil dalam format `MAJOR.MINOR.PATCH` tanpa
awalan `v`. Gunakan pengontrol Omnitron lokal untuk publikasi, di luar CI.
[Instalasi paket](/id/docs/getting-started#prerequisites) dan verifikasi
registri menggunakan akses publik.

```bash
pnpm install --frozen-lockfile
pnpm exec xec release --list-packages
```

Periksa inventaris untuk seluruh 13 pustaka dan CLI. Tinjau setiap
`--dry-run` sebelum menggunakan `--yes`. Pratinjau hanya memeriksa rencana
lokal. Pratinjau tidak membuat perubahan apa pun dan tidak dapat
mengonfirmasi tag jarak jauh, CI, isi registri, atau GitHub Release.

## Rilis dengan perubahan Git jarak jauh {#release-with-remote-git-changes}

**1. Siapkan secara lokal.** Commit perubahan yang dimaksud dan catatan
rilis sebelum memulai. Xec meng-commit perubahan versi, memvalidasi
snapshot yang bersih, dan membuat tag rilis lokal setelah arsip lolos
verifikasi.

```bash
pnpm exec xec release "$VERSION" --prepare --dry-run
pnpm exec xec release "$VERSION" --prepare --yes
```

Tinjau commit, tag `v$VERSION`, dan `release.json` di
`.release-artifacts/<version>/<commit>/`. Cadangkan direktori tersebut
beserta arsipnya. Jaga agar checkout tetap bersih dan berada pada commit
rilis.

**2. Push commit dan tag yang telah ditinjau.** Tetap berada di `main`.
Xec melakukan push branch dan tag yang dipilih ke `origin` secara atomik.
Langkah ini tidak menerbitkan paket maupun GitHub Release.

```bash
pnpm exec xec release "$VERSION" --push --dry-run
pnpm exec xec release "$VERSION" --push --yes
```

Tunggu hingga eksekusi `push` terbaru dari `.github/workflows/ci.yml` pada
`main` di commit yang persis sama tersebut berhasil. Pemeriksaan pull
request, build tag, atau eksekusi yang berhasil pada commit berbeda tidak
dapat memenuhi persyaratan ini.

**3. Terbitkan dan verifikasi kedua tujuan.** Gunakan checkout asli dan
arsip yang tersimpan.

```bash
pnpm exec xec release "$VERSION" --ship --managed-registry --dry-run
pnpm exec xec release "$VERSION" --ship --managed-registry --yes
```

Periksa JSON akhir untuk memastikan versi dan commit yang ditinjau, jumlah
paket yang diharapkan, `sources` yang berisi `registry` dan `github`,
serta URL GitHub Release. Push tag yang berhasil saja belum menyelesaikan
rilis.

## Batasan rilis {#release-boundaries}

- **Persiapan.** Perintah bersama `workspaceRelease` memperbarui versi
  paket publik dan menyelesaikan entri changelog yang berlaku. Perintah
  ini menggunakan lockfile beku (frozen lockfile) untuk workspace dan
  salinan terisolasi dari commit tersebut. Perintah `xec run release:check`
  milik Kysera menjalankan `pnpm -r --include-workspace-root rebuild --pending`,
  mem-build dengan Turbo, mengaudit versi yang dikunci, memeriksa contoh
  README, dan menjalankan pengujian paket dengan maksimal dua tugas Turbo
  secara paralel. Audit tersebut menghubungi OSV. Flag opsional `--offline`
  pada `--prepare` membatasi instalasi pnpm ke store lokal.
- **Penerimaan CLI.** Xec memeriksa berkas yang dipaketkan. Konsumer
  terisolasi membongkar kandidat CLI, menjalankan executable-nya dengan
  `--version`, mengimpor API publik, dan memeriksa tipe konfigurasi serta
  seed terhadap deklarasi yang dipaketkan. Pemeriksaan yang gagal akan
  memblokir tag lokal.
- **Publikasi.** Xec membandingkan objek tag lokal, jarak jauh, dan
  GitHub, memeriksa repositori dan rilis yang ada, lalu mewajibkan CI yang
  berhasil. Hanya unggahan yang belum ada yang memerlukan sesi penerbit.
  Xec memverifikasi metadata, saluran distribusi, dan SHA-512 dari unduhan
  publik baru untuk seluruh batch. Tag `latest` yang lebih baru tetap
  dipertahankan.
- **GitHub.** Setelah verifikasi registri, Xec membuat rilis yang belum ada
  dan membacanya kembali untuk memeriksa tag, URL, status publikasi, jenis
  rilis, dan catatannya. Draf yang sudah ada atau isi catatan yang berbeda
  memerlukan peninjauan. Xec membiarkannya tidak tersentuh.

Catatan GitHub mencakup daftar paket dan riwayat commit. Untuk
mendeskripsikan hanya perubahan sejak ancestor terpublikasi yang
terverifikasi, tambahkan `--notes-from` dengan ID commit huruf kecil
lengkapnya ke kedua perintah pengiriman. Gunakan dasar yang sama untuk
setiap percobaan ulang dan pemulihan GitHub.

GitHub Release stabil terbaru memicu deployment Pages terpisah.
Konfirmasikan job **verify** pada eksekusi **Deploy Documentation** di
`main` dan buka URL Pages-nya. Untuk mencoba ulang atau menyertakan
perubahan dokumentasi, ikuti
[panduan penerbitan situs web](https://github.com/kysera-dev/kysera/blob/main/website/README.md#publish).

Untuk mem-build image CLI, picu `cli-image.yml` secara manual pada tag
rilis stabil `v$VERSION`. Alur kerja ini memeriksa rilis yang telah
diterbitkan dan manifes CLI, lalu melakukan push
`ghcr.io/kysera-dev/cli:$VERSION` tanpa membuat GitHub Release lain.

## Memulihkan rilis parsial {#recover-a-partial-release}

Pertama, pastikan langkah mana yang sudah selesai. Pertahankan
`release.json`, arsip yang persis sama, dan tanda terima `publication.jsonl`
apa pun. Jangan pernah memindahkan tag yang sudah diterbitkan atau
mengganti versi yang sudah diterbitkan.

| Hasil terakhir yang diketahui | Tindakan selanjutnya |
| --- | --- |
| Persiapan gagal sebelum pemberian tag | Periksa commit lokal dan pemeriksaan pertama yang gagal. Perbaiki penyebabnya lalu tinjau persiapan kembali. |
| Hasil push tidak jelas | Bandingkan branch dan tag dengan `origin`. Ulangi `--push` pada commit yang sama jika diperlukan. |
| CI masih tertunda atau gagal | Tunggu eksekusi push yang berhasil pada commit yang persis sama. Perubahan kode sumber memerlukan kandidat baru. |
| Unggahan atau permintaan GitHub kehilangan responsnya | Ulangi operasi `--ship --managed-registry` yang sama. `--resume --managed-registry` memilih jalur yang sama. |
| Arsip tersimpan tidak ada atau digest-nya berbeda | Pulihkan batch asli dari cadangan. Jika byte yang diterbitkan berkonflik, hentikan dan selidiki sebelum memilih versi baru. |

Unggahan terlihat satu per satu. Saat percobaan ulang, Xec memeriksa
paket yang sudah ada dan unggahan yang tercatat sebelum mengirim yang
belum ada. Jika registri masih mengindeks unggahan, simpan tanda
terimanya dan coba verifikasi ulang nanti.

**Pemulihan khusus GitHub.** Gunakan ini ketika tag jarak jauh sudah ada
dan seluruh set paket telah diterbitkan. Tinjau rencana lokal terlebih
dahulu.

```bash
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --yes
```

Perintah yang telah dikonfirmasi dapat membuat GitHub Release yang belum
ada. Perintah ini memeriksa ulang batch yang diterbitkan secara anonim
tanpa mengunggah, meminta sesi penerbit, memindahkan tag, atau mewajibkan
eksekusi CI baru. Paket yang hilang akan memblokir pemulihan. Gunakan
jalur pengiriman normal untuk menyelesaikan unggahan yang belum tuntas.

Untuk memulihkan rilis yang lebih lama menggunakan perkakas yang lebih
baru, tambahkan `--workspace /path/to/clean-tagged-checkout` pada kedua
perintah khusus GitHub tersebut. Checkout historis harus memuat tag asli,
commit, dan batch yang tersimpan. Opsi ini hanya berlaku untuk
`--github-only`.

## Verifikasi perkakas {#verify-the-tooling}

```bash
pnpm exec xec verify --dry-run
pnpm exec xec verify
pnpm exec xec verify --level tests
```

Pemeriksaan lokal mencakup perintah proyek dan contoh README. Grup
pengujian juga menjalankan rangkaian pengujian workspace. Untuk lingkungan
integrasi terpisah, lihat
[pengujian lintas basis data](/id/docs/guides/multi-database#testing-across-databases).
