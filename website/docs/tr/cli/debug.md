---
title: "debug"
description: "Hata ayıklama ve performans analizi araçları"
slug: "/tr/docs/cli/debug"
locale: "tr"
canonicalId: "cli/debug"
canonicalSha256: "099bcff09bb6c0d8"
---

# kysera debug {#kysera-debug}

SQL sorguları ve veritabanı işlemleri için hata ayıklama (debug) ve performans analizi araçları.

:::warning{title="Sorguları -q ile değil, --query ile iletin"}
Kısa `-q` seçeneği global sessiz (quiet) bayrağı tarafından tüketilir; bu nedenle `kysera debug profile -q "SELECT 1"` komutu "too many arguments" hatasıyla başarısız olur. Her zaman uzun biçim olan `--query` seçeneğini kullanın (aşağıdaki örneklerde olduğu gibi).
:::

## Komutlar {#commands}

| Komut             | Açıklama                                             |
| ----------------- | ---------------------------------------------------- |
| `sql`             | Gerçek zamanlı SQL sorgusu izleme ve hata ayıklama   |
| `profile`         | Sorgu profilleme ve performans analizi               |
| `errors`          | Hata analizi ve tanılama                             |
| `circuit-breaker` | Devre kesici (circuit breaker) durumu ve yönetimi    |
| `analyzer`        | Sorgu deseni analiz aracı                            |

## sql {#sql}

Gerçek zamanlı SQL sorgusu izleme ve hata ayıklama.

```bash
kysera debug sql [options]
```

### Seçenekler {#options}

| Seçenek                     | Açıklama                                                 |
| --------------------------- | -------------------------------------------------------- |
| `-w, --watch`               | İzleme modu - sorguları gerçek zamanlı olarak izle       |
| `-f, --filter <pattern>`    | Sorguları desene göre filtrele (regex)                   |
| `-h, --highlight <keyword>` | Belirli anahtar sözcükleri vurgula                       |
| `--show-params`             | Sorgu parametrelerini göster                             |
| `--show-duration`           | Sorgu yürütme süresini göster                            |
| `-l, --limit <n>`           | Gösterilecek sorgu sayısını sınırla (varsayılan: 50)     |
| `-c, --config <path>`       | Yapılandırma dosyasının yolu                             |

### Örnekler {#examples}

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

### Çıktı {#output}

İzleme modunda her sorgu şu bilgilerle görüntülenir:

- Zaman damgası
- Sorgu kimliği ve durumu (✓ başarılı / ✗ hatalı)
- Süre (`--show-duration` ile)
- Satır sayısı
- Söz dizimi vurgulu SQL
- Parametreler (`--show-params` ile)

Komut ayrıca özet istatistikler de sunar:

- Sıklığa göre en yaygın sorgu desenleri
- Yavaş sorgular (>1s)
- Hatalarıyla birlikte başarısız sorgular
- Başarı oranı, ortalama süre, P95 süresi

## profile {#profile}

İstatistiksel metriklerle sorgu profilleme ve performans analizi.

```bash
kysera debug profile [options]
```

### Seçenekler {#options-1}

| Seçenek                  | Açıklama                                       |
| ------------------------ | ---------------------------------------------- |
| `-q, --query <sql>`      | Profillenecek SQL sorgusu                      |
| `-t, --table <name>`     | Belirli bir tablodaki sorguları profille       |
| `-o, --operation <type>` | İşlem türü: select, insert, update, delete     |
| `-i, --iterations <n>`   | Yineleme sayısı (varsayılan: 100)              |
| `-w, --warmup <n>`       | Isınma çalıştırması sayısı (varsayılan: 10)    |
| `--show-plan`            | Sorgu yürütme planını göster                   |
| `--compare <query>`      | Başka bir sorguyla karşılaştır                 |
| `--json`                 | JSON olarak çıktı ver                          |
| `-c, --config <path>`    | Yapılandırma dosyasının yolu                   |

### Örnekler {#examples-1}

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

### Çıktı {#output-1}

Profil sonuçları şunları içerir:

**Performans Metrikleri:**

- Ortalama süre
- Minimum/Maksimum süre
- P50 (Medyan), P95, P99 yüzdelik dilimleri
- Standart sapma

**Yanıt Süresi Dağılımı:**

- Zamanlama dağılımını gösteren histogram

**Yürütme Planı** (`--show-plan` ile):

- PostgreSQL: EXPLAIN ANALYZE çıktısı
- MySQL: EXPLAIN çıktısı
- SQLite: EXPLAIN QUERY PLAN çıktısı

**Analiz:**

- Performans derecelendirmesi (Mükemmel/İyi/Orta/Zayıf)
- Standart sapmaya dayalı tutarlılık derecelendirmesi

## errors {#errors}

Hata analizi ve tanılama.

```bash
kysera debug errors [options]
```

### Seçenekler {#options-2}

| Seçenek                  | Açıklama                                                              |
| ------------------------ | --------------------------------------------------------------------- |
| `-s, --since <datetime>` | Belirtilen tarihten sonraki hataları göster (ISO 8601)                |
| `--until <datetime>`     | Belirtilen tarihe kadar olan hataları göster (ISO 8601)               |
| `-l, --limit <n>`        | Sonuç sayısını sınırla (varsayılan: 100)                              |
| `-p, --pattern <regex>`  | Hataları desene göre filtrele                                         |
| `-g, --group-by <field>` | Gruplama ölçütü: error, table, operation, user (varsayılan: error)    |
| `--show-queries`         | Başarısız sorguları göster                                            |
| `--json`                 | JSON olarak çıktı ver                                                 |
| `-c, --config <path>`    | Yapılandırma dosyasının yolu                                          |

### Örnekler {#examples-2}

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

Devre kesici (circuit breaker) durumu ve yönetimi.

```bash
kysera debug circuit-breaker [options]
```

### Seçenekler {#options-3}

| Seçenek                | Açıklama                                            |
| ---------------------- | --------------------------------------------------- |
| `-a, --action <type>`  | İşlem: status, reset, open, close (varsayılan: status) |
| `-s, --service <name>` | Servis adı: database, cache, api                    |
| `-w, --watch`          | İzleme modu - gerçek zamanlı izle                   |
| `--force`              | Onay istemeden sıfırlamayı doğrula                  |
| `--json`               | JSON olarak çıktı ver                               |
| `-c, --config <path>`  | Yapılandırma dosyasının yolu                        |

### Örnekler {#examples-3}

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

### Devre Kesici Durumları {#circuit-breaker-states}

| Durum       | Açıklama                                     |
| ----------- | -------------------------------------------- |
| `CLOSED`    | Normal çalışma, istekler geçer               |
| `OPEN`      | Devre açık, istekler hızlıca başarısız olur  |
| `HALF_OPEN` | Servisin kurtarılıp kurtarılmadığı test edilir |

Etkileşimsiz veya JSON modunda sıfırlama için açıkça `--force` gerekir. Okuma ve
yazma işlemleri aynı `--config` veritabanını kullanır; yalnızca seçili servisler değiştirilir.
Başarı, kalıcılaştırma tamamlandıktan sonra raporlanır. Eksik durum boş bir
gözlem olarak bildirilir; bağlantı veya yazma hataları ise sağlıklı varsayılan değerler
üretmek yerine komutun başarısız olmasına yol açar.

`--watch`, etkileşimli bir durum görünümüdür. Tamamlanan her yenilemeden bir saniye
sonra seçili veritabanını yeniden okur; böylece sorgular hiçbir zaman çakışmaz ve yavaş ya da
başarısız bir okuma, güncel ve sağlıklı bir anlık görüntü olarak gösterilemez. Ctrl+C veya SIGTERM,
devam eden bir okuma temizlendikten sonra görünümü durdurur. JSON otomasyonu tekil `--json`
anlık görüntülerini kullanır; JSON'ı veya bir mutasyonu `--watch` ile birleştirmek
bağlanmadan önce reddedilir. Hata eşikleri ve yeniden deneme aralıkları kalıcı çalışma zamanı
durumundan gözlemlenir; bu komut bunları yapılandırmaz.

## analyzer {#analyzer}

Optimizasyon fırsatlarını, indeks kullanımını ve performans içgörülerini belirlemek için sorgu analiz aracı.

```bash
kysera debug analyzer [options]
```

### Seçenekler {#options-4}

| Seçenek               | Açıklama                                        |
| --------------------- | ----------------------------------------------- |
| `-q, --query <sql>`   | Analiz edilecek SQL sorgusu                     |
| `-t, --table <name>`  | Belirli bir tablo için sorguları analiz et      |
| `-e, --explain`       | Yürütme planını göster                          |
| `-s, --suggestions`   | Optimizasyon önerilerini göster (varsayılan: true) |
| `-i, --indexes`       | İndeks kullanımını analiz et                    |
| `--statistics`        | Tablo istatistiklerini göster                   |
| `--json`              | JSON olarak çıktı ver                           |
| `-c, --config <path>` | Yapılandırma dosyasının yolu                    |

### Örnekler {#examples-4}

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

### Çıktı {#output-2}

**Sorgu Analizi:**

- Tahmini maliyet ve satır sayısı
- İndeks önerileri
- Eksik indeks tespiti
- Sorgu karmaşıklık puanı

**İndeks Analizi (`--indexes` ile):**

- İndeks kullanım istatistikleri
- Kullanılmayan indeksler
- Yinelenen indeksler
- Önerilen indeksler

**Tablo İstatistikleri (`--statistics` ile):**

- Satır sayısı
- Tablo boyutu
- İndeks boyutu
- Ortalama satır boyutu

## Yapılandırma {#configuration}

Hata ayıklama komutları `kysera.config.ts` içindeki veritabanı yapılandırmasını kullanır:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Gereksinimler {#requirements}

Bazı hata ayıklama özellikleri ek kurulum gerektirir:

### Sorgu Günlükleme Tablosu {#query-logging-table}

İzleme modu olmadan `debug sql` için:

```sql
CREATE TABLE query_logs (
  id SERIAL PRIMARY KEY,
  query_text TEXT NOT NULL,
  duration_ms INTEGER,
  error TEXT,
  executed_at TIMESTAMP DEFAULT NOW()
);
```

### Kysera Debug Eklentisi {#kysera-debug-plugin}

Otomatik sorgu günlükleme için veritabanınızı `@kysera/debug` paketindeki `withDebug` ile sarmalayın:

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

Çıktıyı kendi günlükleme sisteminize yönlendirmek için özel bir `logger` da sağlanabilir.

## Ayrıca Bakınız {#see-also}

- [Sağlık Komutları](/tr/docs/cli/health) - Veritabanı sağlığı izleme
- [@kysera/debug](/tr/docs/api/debug) - Debug eklentisi API'si
- [@kysera/infra](/tr/docs/api/infra) - Devre kesici ve dayanıklılık
