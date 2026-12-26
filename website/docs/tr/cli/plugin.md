---
title: "plugin"
description: "Eklenti yönetimi ve yapılandırması"
slug: "/tr/docs/cli/plugin"
locale: "tr"
canonicalId: "cli/plugin"
canonicalSha256: "928d011acd2df52a"
---

# kysera plugin {#kysera-plugin}

Kysera eklentilerini keşfetmek, etkinleştirmek ve yapılandırmak için eklenti yönetimi ve yapılandırma araçları.

## Komutlar {#commands}

| Komut     | Açıklama                                        |
| --------- | ----------------------------------------------- |
| `list`    | Kullanılabilir ve yüklü eklentileri listeler    |
| `enable`  | Bir eklentiyi etkinleştirir                     |
| `disable` | Bir eklentiyi devre dışı bırakır                |
| `config`  | Eklenti ayarlarını yapılandırır                 |

## list {#list}

Varsayılan liste, `node_modules/@kysera` altındaki yüklü paketleri ve yerel `plugins/` girdilerini inceler. `--available`, örnek sürümleri kayıt defterini (registry) yansıtmayan yerleşik bir katalog gösterir. Her iki bayrak da ayarlanmışsa `--installed` öncelik kazanır.

```bash
kysera plugin list [options]
```

### Seçenekler {#options}

| Seçenek                 | Açıklama                                       |
| ----------------------- | ---------------------------------------------- |
| `--installed`           | Yalnızca yüklü eklentileri gösterir            |
| `--available`           | Yerleşik kataloğu gösterir                     |
| `--enabled`             | Yalnızca etkin eklentileri gösterir            |
| `--disabled`            | Yalnızca devre dışı eklentileri gösterir       |
| `-c, --category <type>` | Kategoriye göre filtreler                      |
| `-s, --search <query>`  | Eklentileri ad veya açıklamaya göre arar       |
| `--show-details`        | Ayrıntılı eklenti bilgilerini gösterir         |
| `--json`                | JSON olarak çıktı verir                        |
| `--config <path>`       | Yapılandırma dosyasının yolu                   |

### Eklenti Kategorileri {#plugin-categories}

| Kategori     | Açıklama                         |
| ------------ | -------------------------------- |
| `database`   | Veritabanı düzeyinde eklentiler  |
| `schema`     | Şema değişikliği eklentileri     |
| `query`      | Sorgu geliştirme eklentileri     |
| `audit`      | Denetim ve günlükleme eklentileri|
| `cache`      | Önbellekleme eklentileri         |
| `validation` | Doğrulama eklentileri            |

### Örnekler {#examples}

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

### Çıktı {#output}

Yerel liste, adları ve sürümleri paket bildirimlerinden (manifest) türetir. Uygun olduğunda ek üst verileri görmek için `--show-details` kullanın. Belirtilen etkin durumu, yüklenen yapılandırmayı yansıtır. Çalışma zamanı davranışını doğrulamak için uygulamanın executor kurulumunu kontrol edin.

### Eklenti Durumu {#plugin-status}

| Durum          | Gösterge | Açıklama                                         |
| -------------- | -------- | ------------------------------------------------ |
| Etkin          | ●        | Yapılandırmada etkinleştirilmiş                  |
| Devre dışı     | ●        | Eklenti yüklü ancak etkin değil                  |
| Yüklü          | ●        | Eklenti yüklü, durumu bilinmiyor                 |
| Kullanılabilir | ◯        | Yerleşik katalogda listelenmiş                   |

## enable {#enable}

Yüklü bir eklentiyi etkinleştirin.

```bash
kysera plugin enable [name] [options]
```

### Argümanlar {#arguments}

| Argüman | Açıklama                                                        |
| ------- | --------------------------------------------------------------- |
| `name`  | Eklenti adı (örn. `@kysera/audit`); `--all` ile isteğe bağlıdır |

### Seçenekler {#options-1}

| Seçenek           | Açıklama                                    |
| ----------------- | ------------------------------------------- |
| `--all`           | Tüm yüklü eklentileri etkinleştirir         |
| `-f, --force`     | Kontroller olmadan zorla etkinleştirir      |
| `--configure`     | Etkinleştirdikten sonra eklentiyi yapılandırır |
| `--restart`       | Yeniden başlatma hatırlatıcısı gösterir     |
| `--json`          | JSON olarak çıktı verir                     |
| `--config <path>` | Yapılandırma dosyasının yolu                |

### Örnekler {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### Etki {#effect}

CLI eklentiyi doğrular ve etkin durumunu seçilen yapılandırmaya kaydeder. `--restart` bir hatırlatıcı yazdırır. Yeni yapılandırmayı uygulamanızda uygulayın ve gerektiğinde uygulamayı ayrıca yeniden başlatın.

## disable {#disable}

Etkin bir eklentiyi kaldırmadan devre dışı bırakın.

```bash
kysera plugin disable [name] [options]
```

### Argümanlar {#arguments-1}

| Argüman | Açıklama                                                        |
| ------- | --------------------------------------------------------------- |
| `name`  | Eklenti adı (örn. `@kysera/audit`); `--all` ile isteğe bağlıdır |

### Seçenekler {#options-2}

| Seçenek           | Açıklama                                            |
| ----------------- | --------------------------------------------------- |
| `--all`           | Tüm etkin eklentileri devre dışı bırakır            |
| `-f, --force`     | Bağımlılık kontrolleri olmadan zorla devre dışı bırakır |
| `--keep-config`   | Eklenti yapılandırmasını korur                      |
| `--restart`       | Yeniden başlatma hatırlatıcısı gösterir             |
| `--json`          | JSON olarak çıktı verir                             |
| `--config <path>` | Yapılandırma dosyasının yolu                        |

### Örnekler {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### Etki {#effect-1}

CLI `enabled: false` değerini kaydeder ve paketi yüklü bırakır. Ayarları korumak için `--keep-config` kullanın. Çalışan bir uygulama, yapılandırmayı yeniden yükleyene kadar mevcut eklentilerini kullanmaya devam eder.

## config {#config}

Eklenti ayarlarını yapılandırın.

```bash
kysera plugin config [name] [options]
```

### Argümanlar {#arguments-2}

| Argüman | Açıklama                              |
| ------- | ------------------------------------- |
| `name`  | Eklenti adı (örn. `@kysera/soft-delete`) |

### Seçenekler {#options-3}

| Seçenek           | Açıklama                                        |
| ----------------- | ----------------------------------------------- |
| `-g, --get <key>` | Bir yapılandırma değerini alır                  |
| `-s, --set <key>` | Bir yapılandırma anahtarını ayarlar             |
| `--value <value>` | `--set` ile verilen anahtarın değeri            |
| `--reset`         | Varsayılan yapılandırmaya sıfırlar              |
| `--force`         | Sormadan sıfırlamayı onaylar                    |
| `--show`          | Geçerli yapılandırmayı gösterir                 |
| `--edit`          | Yapılandırmayı etkileşimli olarak düzenler      |
| `--validate`      | Yapılandırmayı doğrular                         |
| `--export <file>` | Yapılandırmayı dosyaya dışa aktarır             |
| `--import <file>` | Yapılandırmayı dosyadan içe aktarır             |
| `--json`          | JSON olarak çıktı verir                         |
| `--config <path>` | Yapılandırma dosyasının yolu                    |

Değer ayarlamak için `--set <key> --value <value>` çifti kullanılır — her çağrıda bir anahtar; her ek anahtar için komutu yeniden çalıştırın.

### Örnekler {#examples-3}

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

### kysera.config.ts İçinde Yapılandırma {#configuration-in-kyseraconfigts}

Eklenti yapılandırması, yapılandırma dosyasında `softDelete`, `timestamps`, `audit` ve `rls` anahtarları altında saklanır:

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

## Resmi Eklentiler {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

Otomatik filtreleme ile geçici silme (soft delete) desteği.

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

Otomatik `created_at` ve `updated_at` zaman damgaları.

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

Kapsamlı denetim günlüğü (audit logging).

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

Çok kiracılı (multi-tenant) uygulamalar için Satır Düzeyinde Güvenlik (Row-Level Security).

```bash
kysera plugin enable @kysera/rls
```

## Özel Eklentiler {#custom-plugins}

Bir `plugins/` dizininde özel eklentiler oluşturabilirsiniz:

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

Özel eklentiler `kysera plugin list` tarafından otomatik olarak keşfedilir.

## Ayrıca Bakınız {#see-also}

- [Eklentilere Genel Bakış](/tr/docs/plugins/overview) - Eklenti mimarisi
- [@kysera/soft-delete](/tr/docs/plugins/soft-delete) - Geçici silme eklentisi
- [@kysera/audit](/tr/docs/plugins/audit) - Denetim eklentisi
- [@kysera/timestamps](/tr/docs/plugins/timestamps) - Zaman damgaları eklentisi
- [Eklenti Yazma Rehberi](/tr/docs/plugins/authoring-guide) - Özel eklentiler oluşturun

## Etkileşimsiz kullanım ve iptal {#non-interactive-use-and-cancellation}

`plugin enable --all`, `plugin disable --all` ve `plugin config --reset`
pozitif bir onay gerektirir. CI, pipe veya `--json` modunda `--force`
bayrağını açıkça ekleyin. `enable`/`disable` için `--force`, belgelenmiş
eklenti kontrollerini de atlar; yalnızca bir görüntüleme seçeneği değildir.
Bir eklenti seçmek ve alanlarını düzenlemek etkileşimli bir terminal
gerektirir. Otomasyonda açık bir ad ve `--set --value` kullanın. Herhangi
bir seçimi veya düzenlenen alanı iptal etmek, kısmi yapılandırmayı
kaydetmeden işlemi durdurur.

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
