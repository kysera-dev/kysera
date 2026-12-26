---
title: "Kysera Sürümü Yayınlama"
description: "Etiketlenmiş bir Kysera sürüm grubu hazırlayın, CI gereksinimini sağlayın ve Xec aracılığıyla kayıt defteri ile GitHub Release'i doğrulayın."
slug: "/tr/docs/guides/releasing"
locale: "tr"
canonicalId: "guides/releasing"
canonicalSha256: "030ea3539e7870f1"
---

# Kysera Sürümü Yayınlama {#releasing-kysera}

Kysera, kütüphanelerini ve `@kysera/cli` paketini birlikte yayınlar. Tek bir sürüm,
tek bir commit ve tek bir arşiv seti sürümü tanımlar. Xec hem kayıt defterini (registry)
hem de GitHub'ı onaylayana kadar bu arşivleri saklayın.

## Ön Koşullar {#private-registry-release}

Tam Git geçmişine sahip temiz bir `main` çalışma kopyası (checkout), Node.js
22.18 veya daha yeni bir sürüm, `package.json` içinde sabitlenmiş pnpm sürümü, npm ve `tar` ile çalışın.
`origin` uzak deposunun Kysera deposunu gösterdiğinden ve dal ile etiketi (tag)
pushlayabildiğinizden emin olun. İş akışı (workflow) çalıştırmalarını okuma ve
sürüm (release) oluşturma izniyle `gh` kimlik doğrulamasını yapın.

`VERSION` değişkenini `v` öneki olmadan `MAJOR.MINOR.PATCH` biçimindeki kararlı
sürüme ayarlayın. Yayınlama için CI dışında yerel Omnitron denetleyicisini
kullanın. [Paket kurulumu](/tr/docs/getting-started#prerequisites) ve
kayıt defteri doğrulaması genel erişimi kullanır.

```bash
pnpm install --frozen-lockfile
pnpm exec xec release --list-packages
```

13 kütüphanenin tamamı ve CLI için envanteri kontrol edin. `--yes` kullanmadan
önce her bir `--dry-run` çıktısını inceleyin. Önizleme yalnızca yerel planı kontrol eder.
Herhangi bir değişiklik yapmaz ve uzak etiketleri, CI durumunu, kayıt defteri içeriğini
veya bir GitHub Release'i doğrulayamaz.

## Uzak Git Değişiklikleriyle Sürüm Yayınlama {#release-with-remote-git-changes}

**1. Yerel olarak hazırlayın.** Başlamadan önce hedeflenen değişiklikleri ve sürüm notlarını
commit edin. Xec sürüm değişikliklerini commit eder, temiz bir anlık görüntüyü (snapshot)
doğrular ve arşivler doğrulamadan geçtikten sonra yerel sürüm etiketini oluşturur.

```bash
pnpm exec xec release "$VERSION" --prepare --dry-run
pnpm exec xec release "$VERSION" --prepare --yes
```

`.release-artifacts/<version>/<commit>/` içindeki commit'i, `v$VERSION` etiketini
ve `release.json` dosyasını inceleyin. Bu dizini arşivlerle birlikte yedekleyin.
Çalışma kopyasını temiz ve sürüm commit'i üzerinde tutun.

**2. İncelenen commit'i ve etiketi pushlayın.** `main` dalında kalın. Xec dalı ve
seçilen etiketi `origin` üzerine atomik olarak pushlar. Bu adım ne paketleri
ne de bir GitHub Release'i yayınlar.

```bash
pnpm exec xec release "$VERSION" --push --dry-run
pnpm exec xec release "$VERSION" --push --yes
```

Tam olarak o commit'te `main` dalındaki `.github/workflows/ci.yml` iş akışının
en son `push` çalıştırmasının başarılı olmasını bekleyin. Bir pull request kontrolü,
etiket derlemesi veya farklı bir commit'teki başarılı bir çalıştırma bu gereksinimi karşılayamaz.

**3. Her iki hedefi yayınlayın ve doğrulayın.** Orijinal çalışma kopyasını ve
kaydedilmiş arşivleri kullanın.

```bash
pnpm exec xec release "$VERSION" --ship --managed-registry --dry-run
pnpm exec xec release "$VERSION" --ship --managed-registry --yes
```

Son JSON çıktısında incelenen sürümü ve commit'i, beklenen paket sayısını,
`registry` ve `github` içeren `sources` alanını ve GitHub Release URL'sini
kontrol edin. Yalnızca başarılı bir etiket pushlama işlemi sürümü tamamlanmamış bırakır.

## Sürüm Sınırları {#release-boundaries}

- **Hazırlık.** Paylaşılan `workspaceRelease` komutu genel paket sürümlerini günceller
  ve ilgili değişiklik günlüğü (changelog) girdilerini sonlandırır. Çalışma alanı için
  dondurulmuş kilit dosyasını (frozen lockfile) ve commit'in yalıtılmış bir kopyasını
  kullanır. Kysera'nın `xec run release:check` komutu
  `pnpm -r --include-workspace-root rebuild --pending` komutunu çalıştırır, Turbo ile derler,
  kilitli sürümleri denetler, README örneklerini kontrol eder ve paralel en fazla iki
  Turbo göreviyle paket testlerini çalıştırır.
  Denetim OSV ile iletişim kurar. `--prepare` üzerindeki isteğe bağlı `--offline` bayrağı,
  pnpm kurulumunu yerel depo (store) ile sınırlar.
- **CLI kabulü.** Xec paketlenmiş dosyaları kontrol eder. Yalıtılmış bir tüketici,
  aday CLI paketini açar, yürütülebilir dosyasını `--version` ile çalıştırır,
  genel API'yi içe aktarır ve yapılandırma ile tohum (seed) tiplerini paketlenmiş
  bildirimlere (declarations) göre kontrol eder. Başarısız bir kontrol yerel etiketi engeller.
- **Yayınlama.** Xec yerel, uzak ve GitHub etiket nesnelerini karşılaştırır,
  depoyu ve varsa mevcut sürümü kontrol eder, ardından başarılı bir CI çalıştırması gerektirir.
  Yalnızca eksik yüklemeler için bir yayıncı oturumu gerekir. Xec tüm grup için taze genel
  indirmelerin üstverisini (metadata), dağıtım kanalını ve SHA-512 özetini doğrular.
  Daha yeni bir `latest` etiketi korunur.
- **GitHub.** Kayıt defteri doğrulamasının ardından Xec eksik bir sürümü oluşturur
  ve etiketini, URL'sini, yayın durumunu, sürüm türünü ve notlarını kontrol etmek için
  geri okur. Mevcut bir taslak veya farklı bir gövde inceleme gerektirir.
  Xec buna dokunmaz.

GitHub notları paket listesini ve commit geçmişini içerir. Yalnızca doğrulanmış ve
yayınlanmış bir ata commit'ten bu yana yapılan değişiklikleri açıklamak için her iki
gönderim (shipping) komutuna da tam küçük harfli commit kimliğiyle `--notes-from` ekleyin.
Her yeniden deneme ve GitHub kurtarma işlemi için aynı tabanı kullanın.

En son kararlı GitHub Release ayrı bir Pages dağıtımı ister. `main` dalındaki
**Deploy Documentation** çalıştırmasında **verify** işini onaylayın ve Pages
URL'sini açın. Yeniden denemek veya dokümantasyon değişikliklerini dahil etmek için
[web sitesi yayınlama kılavuzunu](https://github.com/kysera-dev/kysera/blob/main/website/README.md#publish) takip edin.

Bir CLI imajı oluşturmak için `cli-image.yml` iş akışını kararlı sürüm etiketi
`v$VERSION` üzerinde elle tetikleyin. Yayınlanmış sürümü ve CLI bildirimini
kontrol eder, ardından başka bir GitHub Release oluşturmadan `ghcr.io/kysera-dev/cli:$VERSION`
imajını pushlar.

## Kısmi Sürümü Kurtarma {#recover-a-partial-release}

İlk olarak hangi adımın tamamlandığını belirleyin. `release.json` dosyasını,
birebir aynı arşivleri ve tüm `publication.jsonl` makbuzlarını koruyun. Yayınlanmış
bir etiketi asla taşımayın veya yayınlanmış bir sürümü değiştirmeyin.

| Bilinen son sonuç | Sonraki işlem |
| --- | --- |
| Hazırlık etiketlemeden önce başarısız oldu | Yerel commit'i ve başarısız olan ilk kontrolü inceleyin. Nedeni düzeltin ve hazırlığı tekrar gözden geçirin. |
| Push sonucu belirsiz | Dalı ve etiketi `origin` ile karşılaştırın. Gerekirse aynı commit üzerinde `--push` işlemini tekrarlayın. |
| CI beklemede veya başarısız oldu | Tam olarak aynı commit üzerinde başarılı bir push çalıştırmasını bekleyin. Kaynak kod değişikliği yeni bir aday gerektirir. |
| Bir yükleme veya GitHub isteğinin yanıtı kayboldu | Aynı `--ship --managed-registry` işlemini tekrarlayın. `--resume --managed-registry` aynı yolu seçer. |
| Kaydedilmiş bir arşiv yok veya özeti (digest) farklı | Yedekten orijinal grubu geri yükleyin. Yayınlanmış baytlar çakışıyorsa durun ve yeni bir sürüm seçmeden önce araştırın. |

Yüklemeler ayrı ayrı görünürdür. Yeniden denemede Xec eksik olanları göndermeden önce
mevcut paketleri ve kayıtlı yüklemeleri kontrol eder. Kayıt defteri bir yüklemeyi
hala dizine ekliyorsa makbuzunu saklayın ve doğrulamayı daha sonra tekrar deneyin.

**Yalnızca GitHub kurtarma.** Bunu uzak etiket mevcut olduğunda ve tüm paket seti
zaten yayınlandığında kullanın. İlk olarak yerel planı inceleyin.

```bash
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --yes
```

Onaylanan komut eksik bir GitHub Release oluşturabilir. Yayınlanmış grubu yükleme yapmadan,
yayıncı oturumu istemeden, etiketleri taşımadan veya yeni bir CI çalıştırması gerektirmeden
anonim olarak yeniden kontrol eder. Eksik bir paket kurtarmayı engeller. Eksik kalmış
bir yüklemeyi tamamlamak için normal gönderim yolunu kullanın.

Daha yeni araçlarla eski bir sürümü kurtarmak için her iki yalnızca-GitHub komutuna da
`--workspace /path/to/clean-tagged-checkout` ekleyin. Geçmiş çalışma kopyası
orijinal etiketi, commit'i ve kaydedilmiş grubu içermelidir. Bu seçenek yalnızca
`--github-only` için geçerlidir.

## Araçları Doğrulama {#verify-the-tooling}

```bash
pnpm exec xec verify --dry-run
pnpm exec xec verify
pnpm exec xec verify --level tests
```

Yerel kontroller proje komutlarını ve README örneklerini kapsar. Tests grubu
ayrıca çalışma alanı paketini (suite) de çalıştırır. Ayrı entegrasyon ortamı için
[veritabanları arası test etme](/tr/docs/guides/multi-database#testing-across-databases) bölümüne bakın.
