---
title: "Node.js, Bun ve Deno"
description: "Kysera'yı JavaScript çalışma zamanlarında çalıştırma — nelerin garanti edildiği, nelerin test edildiği ve çalışma zamanı başına kurulum"
slug: "/tr/docs/guides/runtimes"
locale: "tr"
canonicalId: "guides/runtimes"
canonicalSha256: "9f3b439b06d4415c"
---

# Node.js, Bun ve Deno {#node-js-bun-and-deno}

Kysera her üç sunucu tarafı JavaScript çalışma zamanını da hedefler. Bu kılavuz, bu paketler için "çapraz çalışma zamanı" (cross-runtime) kavramının somut olarak ne anlama geldiğini, hangi bölümlerin çalışma zamanına özgü olduğunu (çoğunlukla sürücüler) ve her çalışma zamanının nasıl başlatılacağını açıklar.

## Burada Çapraz Çalışma Zamanı Ne Anlama Gelir {#what-cross-runtime-means-here}

- **Yalnızca ESM.** Her paket yalnızca ESM dışa aktarımlarıyla `"type": "module"` sunar — CommonJS derlemeleri yoktur.
- **Platformdan bağımsız derlemeler.** Paketler, içine Node'a özgü yamalar veya CJS uyumluluk katmanları gömülmeden sade modern ESM olarak paketlenir; çalışma zamanına özgü olan her şey (Node yerleşik modülleri, veritabanı sürücüleri) paketin dışında tutulur.
- **Kysely, 13 kütüphanenin eş bağımlılığıdır (peer dependency).** Veritabanınız için gereken sürücüyle birlikte kurun. CLI, Kysely'yi ve desteklediği sürücüleri doğrudan tanımlar.
- **Node yerleşik modülleri ölçülü olarak ve `node:` ön ekiyle kullanılır**; Node, Bun ve Deno'nun tümü bu ön eki çözümler:
  - `node:crypto`, `@kysera/core/cursor-crypto` içinde imzalı cursor sayfalamayı ve CLI ile `@kysera/testing` içinde açık anahtar doğrulamasını destekler.
  - `node:async_hooks` — bağlam yayılımı için `@kysera/rls` içinde `AsyncLocalStorage`. Her üç çalışma zamanı tarafından da desteklenir.
- **Ortamın gerçekten farklılık gösterdiği yerlerde varsayımlar yerine çalışma zamanı algılama:** Ortam değişkenleri için `getEnv` (aşağıda) ve işlem sinyali desteğini yoklayıp mevcut olmadığında bir uyarı ile manuel kapatmaya (`createShutdownController`) geri dönen `@kysera/infra` kapatma yardımcıları.

Kütüphaneler **Node.js >= 22** ve **Bun >= 1.0** sürümlerini bildirir. CLI ve oluşturduğu projeler **Node.js >= 22.18.0** gerektirir. Deno'da `engines` eşdeğeri yoktur; `npm:` belirteci desteğine sahip güncel Deno sürümleri varsayılır.

### Test Edilenler ve Çalışması Beklenenler {#tested-vs-expected-to-work}

Garantiler konusunda kesin olmak gerekirse:

- Tam test paketi (birim + PostgreSQL, MySQL ve SQLite'a karşı çoklu veritabanı entegrasyon testleri) **Node.js** altında çalışır; CI, Node 22.x ve 24.x kullanır.
- **Bun** ve **Deno**, aynı duman testi (`test/runtime-compatibility.mjs`) ile doğrulanır. Bu test, her çalışma zamanı altında 13 paketin tümünü içe aktarır ve çalışma zamanına duyarlı özellikleri (`node:crypto` cursor imzalama, `node:async_hooks` RLS bağlamı) çalıştırır:

  ```bash
  pnpm exec xec run test:bun
  pnpm exec xec run test:deno
  ```

- Veritabanı **sürücüleri**, otomatik test paketi tarafından yalnızca Node üzerinde çalıştırılır. Bun ve Deno'da aşağıda listelenen sürücülerin kendi çalışma zamanı destekleri doğrultusunda çalışması beklenir, ancak bu deponun otomatik test matrisinin bir parçası değildirler.

## Ortam Değişkenleri: `getEnv` {#environment-variables-getenv}

`@kysera/core` içindeki `getEnv`, her çalışma zamanında ortam değişkenlerini okur — Node.js ve Bun'da `process.env`, Deno'da `Deno.env.get()` — ve tarayıcılarda veya Deno `--allow-env` olmadan çalıştırıldığında hata fırlatmak yerine `undefined` döndürür:

```typescript standalone
import { getEnv } from '@kysera/core'

const databaseUrl = getEnv('DATABASE_URL')
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}
```

## Çalışma Zamanına Özgü Kısım Sürücülerdir {#drivers-are-the-runtime-specific-part}

Kysera'nın kendisi diyalekt bağımsızdır; çalışma zamanı kısıtlamaları Kysely'nin diyalektlerinden ve bunların temel aldığı sürücülerden kaynaklanır. Kysely 0.29; `PostgresDialect` (`pg`), `MysqlDialect` (`mysql2`), `SqliteDialect` (`better-sqlite3` uyumlu tanıtıcılar) ve `MssqlDialect` (`tedious` + `tarn`) ile birlikte gelir.

| Diyalekt / sürücü                  | Node.js ≥ 22         | Bun ≥ 1.0                       | Deno                                   |
| ---------------------------------- | -------------------- | ------------------------------- | -------------------------------------- |
| `PostgresDialect` + `pg`           | Bu depoda test edildi | Çalışması beklenir              | `npm:pg` üzerinden çalışması beklenir  |
| `SqliteDialect` + `better-sqlite3` | Bu depoda test edildi | Çalışması beklenir (Node-API)   | Önerilmez (yerel eklenti)              |
| `MysqlDialect` + `mysql2`          | Bu depoda test edildi | Çalışması beklenir              | Burada kapsanmaz                       |
| `MssqlDialect` + `tedious`         | Desteklenir          | Burada kapsanmaz                | Burada kapsanmaz                       |

:::tip

Bun'da SQLite için `better-sqlite3` sürücüsünü tercih edin — bu deponun kendi test paketlerinin kullandığı sürücü budur ve Bun bunu sıradan bir Node-API modülü olarak yükler. Bun'ın yerleşik `bun:sqlite` modülü, bu projenin ne kullandığı ne de test ettiği üçüncü taraf bir Kysely diyalekti gerektirir; birini benimsemeyi seçerseniz, kendi iş yükünüze karşı kendiniz doğrulayın.

:::

Deno'da yerel eklentilerden kaçının: SQLite yerine bir ağ veritabanı seçin (`npm:pg` üzerinden PostgreSQL en doğrudan yoldur).

## Çalışma Zamanı Başına Başlangıç Kurulumu {#per-runtime-bootstrap}

Aynı Kysera kodu her yerde çalışır; yalnızca sürücü içe aktarımı ve bağlantı kurulumu farklılık gösterir.

### Node.js (PostgreSQL) {#nodejs-postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { getEnv } from '@kysera/core'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

### Bun (better-sqlite3 üzerinden SQLite) {#bun-sqlite-via-better-sqlite3}

```typescript standalone
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'
import { createExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new SqliteDialect({ database: new SQLite('app.db') })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

`bun run app.ts` ile çalıştırın — derleme adımına gerek yoktur; Bun, TypeScript'i doğrudan çalıştırır.

### Deno (npm: belirteçleri üzerinden PostgreSQL) {#deno-postgresql-via-npm-specifiers}

`npm:` içe aktarımlarını çözümlemeden önce projenizin `.npmrc` dosyasını [Omnitron kayıt defterine](/tr/docs/getting-started#prerequisites) yönlendirin. Oluşan Deno kilit dosyasını (lockfile) commit edin.

```typescript
// app.ts — run with: deno run --allow-env --allow-net app.ts
import { Kysely, PostgresDialect } from 'npm:kysely@^0.29.10'
import pg from 'npm:pg@^8.23.1'
import { createExecutor } from 'npm:@kysera/executor@0.10.7'
import { getEnv } from 'npm:@kysera/core@0.10.7'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

Daha büyük projelerde, kaynak dosyaların yalın `kysely` / `@kysera/*` içe aktarımlarını kullanması ve çalışma zamanları arasında taşınabilir kalması için `npm:` belirteçlerini `deno.json` dosyasındaki `imports` eşlemesine taşıyın.

İki Deno notu:

- `getEnv` için `--allow-env` gereklidir; bu bayrak olmadan hata fırlatmak yerine `undefined` döndürür.
- Deno, yerleşik modül içe aktarımlarında `node:` ön ekini zorunlu kılar. Kysera'nın yayımlanan derlemeleri bunu zaten garanti eder — derleme sonrası (post-build) bir adım, paketleyicinin kaldırdığı ön ekleri geri yükler — böylece `@kysera/core/cursor-crypto` ve `@kysera/rls` Deno altında sorunsuz yüklenir.

## İlgili Sayfalar {#related}

- [Başlangıç](/tr/docs/getting-started)
- [Çoklu Veritabanı Yapılandırması](/tr/docs/guides/multi-database) — diyalekt başına ayrıntılı bağlantı kurulumu
- [Üretim Operasyonları](/tr/docs/guides/production) — sağlık kontrolleri, dayanıklılık, kapatma
- [Sorun Giderme](/tr/docs/guides/troubleshooting)
