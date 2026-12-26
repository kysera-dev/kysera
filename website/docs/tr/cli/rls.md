---
title: "rls"
description: "Yerel PostgreSQL Satır Düzeyinde Güvenlik (RLS) politikaları oluşturun"
slug: "/tr/docs/cli/rls"
locale: "tr"
canonicalId: "cli/rls"
canonicalSha256: "b54ca5ce0cae21f7"
---

# kysera rls {#kysera-rls}

Yerel PostgreSQL politikaları için Satır Düzeyinde Güvenlik (Row-Level Security) yardımcı araçları. [@kysera/rls](/tr/docs/plugins/rls) paketinden `defineRLSSchema` ile politikalar tanımladığınızda eklenti bunları ORM katmanında uygulayabilir; ancak PostgreSQL de `CREATE POLICY` ile bu politikaları doğrudan veritabanının kendisinde uygulayabilir. Bu komutlar RLS şema modülünüzü bu yerel SQL'e dönüştürür: `rls generate` ham ifadeleri yazdırır (veya dosyaya yazar), `rls migration` ise bunları çalıştırılmaya hazır bir Kysely migration dosyası içine sarar.

İki komut da veritabanına bağlanmaz — yalnızca yapılandırmanızı (diyalektin PostgreSQL olduğunu doğrulamak için) ve şema modülünüzü yükler.

## Hızlı Başvuru {#quick-reference}

| Komut                          | Açıklama                                                              |
| ------------------------------ | --------------------------------------------------------------------- |
| `rls generate <schema-module>` | Bir RLS şema modülünden yerel PostgreSQL RLS ifadeleri oluşturur      |
| `rls migration <schema-module>`| Politikaları uygulayan bir Kysely migration dosyası oluşturur         |

:::warning{title="Yalnızca PostgreSQL"}
Yerel RLS, PostgreSQL'in satır güvenliği özelliklerini hedefler. Başka herhangi bir yapılandırılmış diyalektle her iki komut da en başta başarısız olur (`RLS_DIALECT_ERROR`). MySQL ve SQLite için bunun yerine `@kysera/rls` içindeki ORM düzeyinde çalışan `rlsPlugin()` eklentisini kullanın.
:::

## Şema Modülü {#the-schema-module}

Her iki komut da `defineRLSSchema(...)` sonucunu varsayılan olarak dışa aktaran (yedek olarak `rlsSchema` veya `schema` adlandırılmış dışa aktarımları da kabul edilir) bir modülün yolunu alır. Yalnızca `using` ve/veya `withCheck` içinde yerel SQL taşıyan politikalar `CREATE POLICY` ifadelerine dönüştürülür — yalnızca ORM'ye özgü politikalar (`filter`/`validate` veya SQL içermeyen fonksiyon koşulları) bir notla atlanır.

```typescript title="rls/schema.ts" example standalone
import { defineRLSSchema } from '@kysera/rls'

export default defineRLSSchema({
  posts: {
    policies: [
      {
        type: 'allow',
        operation: 'read',
        role: 'app_user',
        condition: '', // ORM-side rule; empty string for native-only policies
        using: "tenant_id = current_setting('app.tenant_id')::uuid"
      },
      {
        type: 'allow',
        operation: 'create',
        role: 'app_user',
        condition: '',
        withCheck: "tenant_id = current_setting('app.tenant_id')::uuid"
      }
    ]
  }
})
```

:::tip{title="condition zorunludur"}
`defineRLSSchema` her politikayı doğrular ve bir `condition` (ORM eklentisinin değerlendirdiği kural — bir fonksiyon veya dize) gerektirir. Yalnızca yerel SQL olarak var olan politikalar için `condition: ''` geçin ve SQL'i `using`/`withCheck` içine koyun.
:::

Modül yükleme kuralları:

- Derlenmiş `.js`/`.mjs`/`.cjs` modülleri her zaman yüklenir.
- `.ts`/`.mts` modülleri, çalışma zamanı TypeScript'i içe aktarabildiğinde yüklenir — Node.js >= 22.18 (silinebilir sözdizimi tür ayıklama) veya Bun. CLI'ın kendisi Node >= 22.18 gerektirdiğinden, düz tür açıklamalı modüller doğrudan çalışır; silinemeyen sözdizimi (enum'lar, namespace'ler) kullanan modüller önce derlenmelidir.
- Modülün kendi içe aktarımlarının çözümlenebilmesi gerekir — `@kysera/rls` projenizde kurulu olmalıdır.

## rls generate {#rls-generate}

Yerel SQL'i stdout'a yazdırın veya bir dosyaya yazın.

```bash
kysera rls generate ./rls/schema.ts
```

### Seçenekler {#options}

| Seçenek                    | Açıklama                                                              |
| -------------------------- | --------------------------------------------------------------------- |
| `-o, --output <file>`      | SQL'i stdout yerine bir dosyaya yazar                                 |
| `--drop`                   | CREATE/ENABLE yerine DROP/DISABLE ifadeleri oluşturur                 |
| `--functions`              | RLS bağlam yardımcı fonksiyonlarını (`rls_current_user_id`, ...) başa ekler |
| `-s, --schema <name>`      | PostgreSQL şema adı (varsayılan: `public`)                            |
| `--policy-prefix <prefix>` | Oluşturulan politika adları için ön ek (varsayılan: `rls`)            |
| `--no-force`               | `FORCE ROW LEVEL SECURITY` ifadesini atlar (tablo sahipleri RLS'yi atlar) |
| `--json`                   | `{ statements: [...] }` çıktısını JSON olarak verir                   |
| `-c, --config <path>`      | Yapılandırma dosyasının yolu                                          |

### Örnek {#example}

```bash
$ kysera rls generate ./rls/schema.ts
ALTER TABLE "public"."posts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."posts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "rls_posts_allow_0"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR SELECT
  USING (tenant_id = current_setting('app.tenant_id')::uuid);

CREATE POLICY "rls_posts_allow_1"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR INSERT
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

Bir politika kendi `name` değerini belirlemedikçe politika adları `<prefix>_<table>_<type>_<index>` biçimini izler.

Birden fazla komut için ilk politika temel adını korur. Sonraki komutlar `_update` gibi bir son ek ekler. Dört farklı komutun tamamı tek bir `FOR ALL` politikası üretir.

Geri alma (rollback) için aynı şema ve seçenekleri kullanın. `--drop` komutu yalnızca açık adlar da dahil olmak üzere o şemadan oluşturulan politika adlarını hedefler. Tabloda başka herhangi bir politika kalırsa satır güvenliği etkin kalır.

```bash
kysera rls generate ./rls/schema.ts --drop -o drop-rls.sql
```

`--functions`, politikaların üzerine inşa edilebileceği `STABLE` SQL yardımcı fonksiyonlarını (`rls_current_user_id()`, `rls_current_tenant_id()`, `rls_current_roles()`, `rls_has_role()`, `rls_current_permissions()`, `rls_has_permission()`) başa ekler; her biri bir `app.*` oturum değişkenini okur. `--drop` ile birlikte kullanılamaz.

`-o/--output` ile hedef dizin gerektiğinde oluşturulur ve stdout'a bir özet yazdırılır; genel `--dry-run` bayrağı dosyaya dokunmadan nelerin yazılacağını raporlar.

:::warning{title="FORCE varsayılan olarak etkindir"}
Oluşturulan SQL `FORCE ROW LEVEL SECURITY` içerir; bu nedenle tablo sahibi bile politikalara tabi olur. Uygulamanız sahip rol olarak bağlanıyorsa ve RLS'yi atlaması gerekiyorsa `--no-force` geçin — ve bunun uygulama güvenliği açısından ne anlama geldiğini göz önünde bulundurun.
:::

## rls migration {#rls-migration}

Ham SQL yerine bir Kysely migration dosyası oluşturun — aynı ifadeler `up()`/`down()` içine sarılır ve diğer migration dosyalarınızın yanındaki migrations dizininize yazılır.

```bash
kysera rls migration ./rls/schema.ts
```

### Seçenekler {#options-1}

| Seçenek                    | Açıklama                                                              |
| -------------------------- | --------------------------------------------------------------------- |
| `-d, --dir <path>`         | Migrations dizini (varsayılan: yapılandırmadan alınır)                |
| `-n, --name <name>`        | Migration adı (varsayılan: `rls_policies`)                            |
| `-s, --schema <name>`      | PostgreSQL şema adı (varsayılan: `public`)                            |
| `--policy-prefix <prefix>` | Oluşturulan politika adları için ön ek (varsayılan: `rls`)            |
| `--no-force`               | `FORCE ROW LEVEL SECURITY` ifadesini atlar (tablo sahipleri RLS'yi atlar) |
| `--no-functions`           | RLS bağlam yardımcı fonksiyonlarını migration dosyasından çıkarır      |
| `-c, --config <path>`      | Yapılandırma dosyasının yolu                                          |

### Örnek {#example-1}

```bash
$ kysera rls migration ./rls/schema.ts -n enable_rls
Migration created: 20260802140351_enable_rls.ts
  /work/my-app/migrations/20260802140351_enable_rls.ts
Run 'kysera migrate up' to apply the RLS policies
```

Dosya, `kysera migrate create` dosya adlarıyla eşleşecek şekilde `<timestamp>_<name>.ts` olarak adlandırılır; böylece [`kysera migrate up`](/tr/docs/cli/migrate) onu sırasıyla alır. Dosyanın `up()` metodu bağlam fonksiyonlarını oluşturur (`--no-functions` verilmediyse), satır güvenliğini etkinleştirir ve politikaları oluşturur; `down()` ise bunları tekrar kaldırır. Aynı ada sahip bir dosya zaten varsa komut üzerine yazmak yerine başarısız olur; genel `--dry-run` bayrağı yazmadan önizleme yapar.

Varsayılanların kasıtlı olarak farklı olduğuna dikkat edin: `rls generate`, `--functions` geçmediğiniz sürece yardımcı fonksiyonları atlar; oysa `rls migration`, `--no-functions` geçmediğiniz sürece bunları dahil eder — bir migration dosyası kendi kendine yeterli olmalıdır.

## Tipik İş Akışı {#typical-workflow}

```bash
# 1. Define policies once, in code
#    (rls/schema.ts default-exporting defineRLSSchema({...}))

# 2. Emit a migration and apply it
kysera rls migration ./rls/schema.ts -n enable_rls
kysera migrate up

# 3. In the application, set the session variables the policies read
#    (app.tenant_id etc.) — the @kysera/rls plugin does this for you
#    when configured with the same schema.
```

## Ayrıca Bakınız {#see-also}

- [@kysera/rls eklentisi](/tr/docs/plugins/rls) — aynı şemanın ORM düzeyinde uygulanması ve oturum bağlamının nasıl ayarlandığı
- [migrate](/tr/docs/cli/migrate) — oluşturulan migration dosyasının uygulanması
- [schema](/tr/docs/cli/schema) — alternatif bir izolasyon stratejisi olan çok kiracılı kiracı başına şema (schema-per-tenant) yönetimi
