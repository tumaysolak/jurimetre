# Jürimetre

Kağıt form ve elle toplama yerine canlı jüri puanlaması. Jüri sahnedeki QR kodu okutur, hesap açmadan telefonundan puan verir. Sonuçlar yönetim ekranında anında toplanır, sahnede renkli sütunlarla açıklanır. Sunum ve puanlama için ayarlanabilir geri sayım hazırdır.

| Jüri: kriter ekranı | Jüri: özet | Sahne: sıralama |
|---|---|---|
| ![Kriter](docs/juri-kriter.png) | ![Özet](docs/juri-ozet.png) | ![Sahne](docs/sahne.png) |

![Yönetim ekranı](docs/yonetim.png)

## Özellikler

- **QR ile katılım:** jüri ad yazıp katılır, kayıt veya uygulama gerekmez.
- **Adım adım puanlama:** her kriter ayrı ekranda, büyük dokunma alanlarıyla. Değer seçince sonraki kritere geçer, sonda özet ve gönder ekranı vardır. Taslak telefonda saklanır.
- **Ağırlıklı kriterler:** her kriterin en yüksek puanı ve ağırlığı ayarlanır. Hazır setler: girişim yarışması, hackathon, kurum içi inovasyon, tek puan.
- **İki geri sayım:** sunum süresi ve puanlama süresi. Duraklat, süre ekle, baştan başlat. Sunum bitince puanlama kendiliğinden açılabilir, süre dolunca kapanır.
- **Yönetim ekranı:** solda sunum listesi, ortada tek büyük ana işlem düğmesi, canlı sıralama, jüri bazında puanlar ve notlar. Telefonda kumanda gibi çalışır.
- **Klavye kısayolları:** `Enter` ana işlem, `Boşluk` duraklat, `←` `→` sunum değiştir, `1`-`5` dakika ekle, `R` sonuçları sahnede aç/kapat.
- **Sahne ekranı:** üstte katılım adresi ve kod, dev halka sayaç, puan veren jüri sayısı. Sonuçlar sen açana kadar gizli kalabilir.
- **CSV dışa aktarma:** Excel'de Türkçe karakterlerle açılır.
- **Mac uygulaması:** aynı yönetim ve sahne ekranları Claude masaüstü uygulaması üzerinden Mac uygulaması olarak kurulabilir. Geri sayım menü çubuğunda görünür, süre bitince bildirim gelir.

## Hızlı başlangıç

Bağımlılık yoktur, Node 18 veya üstü yeter.

```bash
node server.js          # http://localhost:3000
npm test                # sunucu çalışırken uçtan uca test
```

- `/` etkinlik oluştur
- `/h/KOD?k=ANAHTAR` yönetim ekranı (anahtarı jüriyle paylaşma)
- `/j/KOD` jüri puan kartı (QR bunu açar)
- `/s/KOD` sahne ekranı (projeksiyon)

Veriler `DATA_DIR` (varsayılan `./data`) içindeki `events.json` dosyasında tutulur. 45 gün dokunulmayan etkinlikler silinir.

## Railway'e yayınlama

```bash
railway init -n jurimetre
railway add --service jurimetre
railway volume add --mount-path /data
railway variables --set DATA_DIR=/data
railway up
railway domain
```

## Mac uygulaması

İki seçenek var:

**1. Yerel Mac uygulaması (önerilen).** [Sürümler](https://github.com/tumaysolak/jurimetre/releases/latest) sayfasından `Jurimetre-mac.zip` dosyasını indir, açıp `Jürimetre.app` dosyasını Uygulamalar klasörüne sürükle. Uygulama imzasız olduğu için ilk açılışta sağ tıklayıp "Aç" demen gerekebilir. Kendin derlemek için (Xcode komut satırı araçları yeterli):

```bash
./mac/build.sh          # mac/build/Jürimetre.app ve Jurimetre-mac.zip
```

Uygulama sunucudaki Jürimetre'yi kendi penceresinde açar: sahne ekranı ayrı pencerede açılır, CSV İndirilenler klasörüne kaydedilir, tam ekran desteklenir.

**2. Claude uygulaması.** Aşağıdaki sürüm Claude masaüstü uygulaması üzerinden kurulur; geri sayımı menü çubuğunda gösterir ve süre bitince bildirim verir.


`app/` klasöründeki uygulama, web sürümünün `public/style.css`, `public/common.js` ve `public/host-ui.js` dosyalarını kullanır. Tek dosya olarak derlemek için:

```bash
python3 app/build.py    # app/dist/index.html
```

Çıktı Claude'da bir artifact olarak yayınlanır ve `desktop` yeteneğiyle Mac'e kurulur. Uygulama sunucuyla Mac'in `curl` komutu üzerinden konuşur. Sunucu adresi `app/app.js` içindeki `SERVER` değişkenindedir. Etkinlik listesi `~/.jurimetre/etkinlikler.json` dosyasında saklanır.

## Yapı

```
server.js          HTTP sunucu, SSE canlı akış, zamanlayıcı, puan hesabı, CSV
public/            web sayfaları ve ortak modüller
  common.js        yardımcılar, geri sayım, QR, etkinlik formu
  host-ui.js       yönetim ve sahne ekranları (web ve Mac ortak)
  juror.html       adım adım jüri ekranı
app/               Claude Mac uygulaması kabuğu ve derleme betiği
mac/               yerel Mac uygulaması (Swift, WebKit) ve derleme betiği
tests/e2e.mjs      uçtan uca API testi
```

## Lisans

MIT
