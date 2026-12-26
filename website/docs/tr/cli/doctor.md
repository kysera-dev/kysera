---
title: "doctor"
description: "Ortam, yapılandırma, sürücü ve veritabanı sağlığını tanılayın"
slug: "/tr/docs/cli/doctor"
locale: "tr"
canonicalId: "cli/doctor"
canonicalSha256: "9db813c09c9f2259"
---

# kysera doctor {#kysera-doctor}

Tek seferlik ortam doğrulama kontrolü. Bir şeyler ters gittiğinde — CLI yapılandırmanızı bulamadığında, bir sürücü yüklenemediğinde, migration'lar beklenmedik şekilde davrandığında — ya da migration'ları çalıştırmadan önce hızlıca hata vermek için bir CI pipeline'ının ilk adımı olarak `kysera doctor` komutuna başvurun. Çalışma zamanını (runtime), yapılandırma keşfini ve doğrulamasını, veritabanı sürücüsünü, veritabanı bağlantısını, migration durumunu ve yüklü `@kysera/*` paket sürümlerini inceler; ardından pass/warn/fail (başarılı/uyarı/başarısız) raporu yazdırır.

```bash
kysera doctor
```

## Seçenekler {#options}

| Seçenek               | Açıklama                      |
| --------------------- | ----------------------------- |
| `--json`              | JSON biçiminde çıktı üretir   |
| `-c, --config <path>` | Yapılandırma dosyasının yolu  |

## Neler Kontrol Edilir {#what-gets-checked}

Kontroller `<section>.<name>` ad alanında tanımlanır ve beş bölümde gruplanır:

| Bölüm      | Kontroller                                                                                                                                                       |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime`  | CLI'nın `engines` kısıtlamasına (`>=22.18.0`) göre Node sürümü; platform/mimari (Bun altında çalışırken Bun olarak raporlanır)                                   |
| `config`   | Keşifte hangi yapılandırma dosyasının seçildiği (`--config` > `KYSERA_CONFIG` > yukarı yönlü arama); görünür ortam girdileri (`DATABASE_URL`, `.env`); doğrulama |
| `drivers`  | Yapılandırılan diyalekt (`pg`, `mysql2` veya `better-sqlite3`) için sürücünün içe aktarılabilir olup olmadığı ve hangi sürümün çözümlendiği                      |
| `database` | Gecikme süresiyle bağlantı kontrolü (`SELECT 1`); migration durumu (izleme tablosunun varlığı, çalıştırılan ve bekleyen sayıları)                                |
| `versions` | CLI'nın kendi sürümü ile `node_modules` içinde bulunan her `@kysera/*` paketi; sürümler CLI sürümünden farklılaştığında uyarı verir                             |

Her inceleme yarıda kesmek yerine kontrolleri raporlar: burada beklenen girdi zaten sorunlu bir ortamdır; bu nedenle başarısız bir inceleme `fail` kontrolü olarak işaretlenir ve kalan bölümler yine de çalıştırılır. Eksik bir ön koşula bağlı kontroller (veritabanı yapılandırılmamış, veritabanına ulaşılamıyor) hata yerine atlanmış uyarılar olarak raporlanır.

## Çıkış Kodu {#exit-code}

`kysera doctor`, hiçbir kontrol başarısız olmadığında `0` çıkış koduyla sonlanır — uyarılara izin verilir — aksi durumda `1` döner. Bu da onu doğrudan bir CI kapısı (gate) olarak kullanılabilir kılar.

## Örnek {#example}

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

## JSON Çıktısı {#json-output}

`--json` ile rapor tek bir nesne olarak döndürülür — `checks` bir `{ id, status, detail }` dizisidir ve `summary` sayıları toplar; `summary.status` ise en kötü tekil durum değeridir:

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

## CI Tarifleri {#ci-recipes}

```bash
# Gate a pipeline on the environment being sane (exit 1 on any failure)
kysera doctor

# Fail the build even on warnings
kysera doctor --json | jq -e '.summary.status == "pass"'

# Extract just the failing checks for a build annotation
kysera doctor --json | jq '[.checks[] | select(.status == "fail")]'
```

:::tip{title="Uyarılar bilgilendirme amaçlıdır"}
Bekleyen migration'lar, eksik bir yapılandırma dosyası (varsayılanlar kullanılır) veya `@kysera/*` sürüm sapması `fail` yerine `warn` olarak görünür — çıkış kodu `0` olarak kalır. Uyarıların da derlemeyi durdurmasını istiyorsanız daha katı olan `jq -e '.summary.status == "pass"'` biçimini kullanın.
:::

## Ayrıca Bakınız {#see-also}

- [health](/tr/docs/cli/health) — ortamın sorunsuz olduğu bilindikten sonra yinelenen sağlık kontrolleri ve metrikler
- [migrate](/tr/docs/cli/migrate) — bekleyen migration'lar uyarısına göre işlem yapma
- [Yapılandırma](/tr/docs/cli/configuration) — yapılandırma keşfi ve öncelik sırasının nasıl çalıştığı
