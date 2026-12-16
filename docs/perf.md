# Core Web Vitals ölçümü

Tarih: 2026-12-16. Hedef: LCP ≤ 2,5 sn, CLS ≤ 0,1, INP ≤ 200 ms.

Araç ve koşullar:
- Lighthouse 13.8.0 (`--only-categories=performance`, mobil varsayılan / `--preset=desktop`), headless Chrome, Windows 10. 3 koşunun ortancası.
- "Canlı": https://fullstack-atlas.vercel.app (sw v15). "Yerel": `scripts/serve.mjs` önünde brotli sıkıştıran geçici bir vekil (HTTP/1.1), önce (v15) ve sonra (v16).
- "İçerik görünür": Puppeteer, 412x823, 150 ms gecikme, 1,6 Mbit/sn, CPU 4x, boş önbellek; `main` çizilene kadar geçen süre (tek koşu, yaklaşık).

## Lighthouse (LCP sn / CLS)

| Rota | Canlı mobil | Canlı masaüstü | Yerel mobil önce → sonra | Yerel masaüstü önce → sonra |
|---|---|---|---|---|
| `/` | 0,94 / 0,000 | 0,28 / 0,153 | 1,06 / 0,159 → 1,06 / 0,000 | 0,29 / 0,153 → 0,29 / 0,000 |
| `/konular` | 0,95 / 0,000 | 0,29 / 0,097 | 1,06 / 1,001 → 1,40 / 0,000 | 0,29 / 0,097 → 0,34 / 0,006 |
| `/terim/dns` | 0,94 / 0,935 | 0,28 / 0,136 | 1,06 / 1,001 → 1,06 / 0,000 | 0,29 / 0,136 → 0,29 / 0,010 |
| `/kartlar` | 0,95 / 0,112 | 0,29 / 0,103 | 1,06 / 0,177 → 1,37 / 0,000 | 0,29 / 0,103 → 0,33 / 0,095 |

TBT (laboratuvar; INP değildir): her rotada 0-14 ms.

## İçerik görünür (sn, yavaş mobil)

| Rota | Canlı | Yerel önce | Yerel sonra |
|---|---|---|---|
| `/` (ilk ziyaret, tanıtım) | 6,5 | 5,8 | 1,6 |
| `/konular` | 6,4 | 5,8 | 1,7 |
| `/terim/dns` | 6,8 | 5,9 | 2,1-2,8 |
| `/kartlar` | 6,4 | 5,8 | 5,9 |

Lighthouse'un LCP değeri asıl içeriği göstermiyor: LCP öğesi altbilgi ya da "Atlas açılıyor…" metni çıkıyor. Bu yüzden ikinci tablo ayrıca tutulur.

## Yapılanlar

- CLS: seri rozeti HTML'de baştan yer tutar; çizim öncesi `main` en az ekran boyu; ilk ziyarette üst bant baştan tanıtım düzeninde; yükleme önerisi bir sonraki sayfa çiziminde görünür.
- İçerik: katalog gelince Bugün, Konular ve tanıtım; yalnız ilgili konu dosyası gelince konu ve terim sayfası çizilir, kalanı arkadan iner.
- Service worker kaydı içerik indikten sonra yapılır (aynı dosyalar aynı anda iki kez inmesin).

## Açık / doğrulanamayan

- Arama, rotalar ve ayarlar hâlâ 16 konu dosyasının tamamını bekler (kartlar, test ve mülakat ikinci turda çözüldü).
- INP: saha verisi yok; laboratuvar etkileşim ölçümü aşağıdaki ikinci turda.
- Saha verisi (CrUX): bakılamadı. PageSpeed API anahtarsız 429 (kota) döndü; CrUX API anahtar ister.
- Canlı ortamda "sonra" ölçümü yayın sonrası yapılmalı.

## İkinci tur: kartlar, test, mülakat (yükleme ve etkileşim gecikmesi)

Tarih: 2026-12-16. **Bunlar laboratuvar ölçümüdür, saha verisi (CrUX/RUM) değildir;** gerçek kullanıcıların INP/LCP değerleri bilinmiyor.

Araç ve koşullar:
- puppeteer-core + yüklü Chrome (headless), Windows 10; DevTools ağ/CPU kısıtlaması gerçekten uygulanır (Lighthouse benzetimi değil). Lighthouse bu turda koşulmadı.
- Mobil: 412x823, dokunma, CPU 4x, 150 ms, 1,6 Mbit/sn. Masaüstü: 1350x940, CPU 1x, 40 ms, 10 Mbit/sn. Boş önbellek, tanıtım ve tur görülmüş sayılır.
- Yerel: `scripts/serve.mjs` önünde brotli vekili (HTTP/1.1). Önce = sw v18, sonra = v19.
- Yükleme: 3 koşunun ortancası. "İçerik": kartın, ilk sorunun ya da mülakat kurulum formunun çizildiği an.

### Yükleme (LCP sn / içerik sn / CLS / aktarım KB)

| Rota | Canlı v18 | Yerel önce | Yerel sonra |
|---|---|---|---|
| mobil `/kartlar` | 1,20 / 6,9 / 0,000 / 1032 | 0,72 / 5,6 / 0,000 / 841 | 0,72 / 2,2 / 0,000 / 188 |
| mobil `/test` | 0,91 / 6,6 / 0,000 / 1032 | 0,76 / 5,6 / 0,000 / 841 | 0,72 / 2,1 / 0,000 / 184 |
| mobil `/mulakat` | 0,90 / 6,5 / 0,000 / 1032 | 0,70 / 5,6 / 0,000 / 841 | 0,72 / 1,7 / 0,000 / 138 |
| masaüstü `/kartlar` | 0,57 / 1,6 / 0,005 / 1032 | 0,19 / 1,6 / 0,005 / 841 | 0,60 / 0,6 / 0,017 / 182 |
| masaüstü `/test` | 0,56 / 1,7 / 0,001 / 1032 | 0,19 / 1,2 / 0,009 / 841 | 0,63 / 0,6 / 0,008 / 188 |
| masaüstü `/mulakat` | 0,56 / 1,7 / 0,009 / 1032 | 0,19 / 1,5 / 0,009 / 841 | 0,18 / 0,5 / 0,009 / 138 |

LCP hedefin altında görünse de önceki sürümde ölçülen öğe "Atlas açılıyor…" yazısıydı; kullanıcı asıl içeriği yavaş mobilde 5,6-6,9 sn'de görüyordu. "Aktarım" içerik görünene kadarki miktardır; kalan konular arkadan iner.

### Etkileşim gecikmesi (Event Timing, ms; medyan / en kötü)

Gerçek dokunma, tıklama ve tuş girdisi; 2 koşu. "Ağır" = 397 vadesi gelmiş kart, 400 gün etkinlik, 50 mülakat oturumu. 16 = 16 ms ya da altı. Bu, sayfanın tüm ömrünü kapsayan saha INP'si değildir.

| Etkileşim | Mobil önce (yeni · ağır) | Mobil sonra (yeni · ağır) | Masaüstü sonra (yeni · ağır) |
|---|---|---|---|
| Kart çevirme | 32/40 · 32/56 | 32/40 · 32/40 | 16/16 · 16/16 |
| Kart puanlama | 56/112 · 72/144 | 48/64 · 64/136 | 16/32 · 24/32 |
| Test cevap seçme | 56/72 · 56/80 | 48/64 · 56/72 | 24/72 · 24/360 |
| Mülakat "Göster" (otomatik puan) | 96/496 · 136/448 | 104/576 · 104/128 | 384/392 · 384/400 |
| Mülakat puan değiştirme | 24/32 · 24/32 | 24/32 · 24/32 | 16/16 · 16/16 |

200 ms üstü değerler için "Göster" ayrıca kırılımıyla ölçüldü: betik süresi masaüstünde 5-17 ms, mobilde en çok yaklaşık 140 ms (ilk açılış). Uzun karede betik ya da yerleşim işi görünmüyor; kaydırmadan 600 ms sonra tıklanınca masaüstünde 16-40 ms. Bu yüzden 384-576 ms değerleri başsız Chrome'un kare gecikmesi sayıldı (**çıkarım; gerçek cihazda doğrulanmadı**) ve kod değiştirilmedi. Masaüstü test cevabındaki 360 ms ayrıca kırılımlanmadı.

### Yapılanlar

- Konu destesinde (`/kartlar/<konu>`, `/test/<konu>`, `/mulakat/<konu>`) yalnız o konu dosyası beklenir.
- Karışık destede sayfa katalogla çizilir; ekrandaki kartın ya da sorunun dosyası beklenir, kalan dosyalar ondan sonra istenir.
- Testte zorluk süzgeci tüm dosyaları bekler (seviye bilgisi dosyalarda).
- Beklerken görünen kutu ekran boyu yer tutar (yoksa mobil `/test` CLS 0,267 oluyordu).

### Açık / doğrulanamayan

- Gerçek cihaz ve saha verisi yok; canlıda "sonra" ölçümü yayın sonrası yapılmalı.
- Yavaş ağda çok hızlı ilerleyen kullanıcı sonraki kartta/soruda kısa bir "yükleniyor" görebilir; bekleme süresi ölçülmedi.
- Arkadaki indirme sürerken mülakatta yazma medyanı yeni kullanıcıda 16'dan 104 ms'ye çıktı (en kötü 160); hedefin altında.
