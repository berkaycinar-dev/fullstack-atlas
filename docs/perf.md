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

- `/kartlar` (ve test, mülakat, arama, rotalar, ayarlar) hâlâ 16 konu dosyasının tamamını bekler (brotli ile yaklaşık 700 KB).
- INP: saha verisi yok, etkileşim ölçümü yapılmadı.
- Saha verisi (CrUX): bakılamadı. PageSpeed API anahtarsız 429 (kota) döndü; CrUX API anahtar ister.
- Canlı ortamda "sonra" ölçümü yayın sonrası yapılmalı.
