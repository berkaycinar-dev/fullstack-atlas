# Fullstack Atlas

[English](README.md) | **Türkçe**

Full stack temelleri için Türkçe çalışma rehberi. 16 bölgede 397 terim var. Her terimde kısa tanım, benzetme, basit anlatım, teknik detay, örnek kod, "mülakatta böyle anlatırdım" cevabı ve mülakat soruları bulunuyor. Flash kartlar (Leitner aralıklı tekrar), çoktan seçmeli test ve anlık arama da var. İlerleme yalnızca tarayıcının `localStorage`'ında tutulur.

Build adımı ve bağımlılık yok: düz HTML, CSS ve ES modülleri.

## Ekran görüntüleri

| | |
|---|---|
| ![Terim haritası ve kategori listesiyle ana sayfa](docs/screenshots/home.png) | ![Tanım, anlatım, benzetme ve teknik detayların olduğu terim sayfası](docs/screenshots/term-detail.png) |
| Ana sayfa: terim haritası ve kategoriler | Terim sayfası: tanım, anlatım, benzetme, teknik detay |
| ![Leitner tekrarlı flash kart ekranı](docs/screenshots/flashcards.png) | ![Çoktan seçmeli test sorusu](docs/screenshots/quiz.png) |
| Flash kartlar (Leitner tekrarı) | Çoktan seçmeli test |

Mobil görünüm (390 px genişlik):

![Mobil görünümde ana sayfa](docs/screenshots/mobile-home.png)

## Çalıştırma

İçerik `fetch` ile okunduğu için `index.html` dosyasını çift tıklayarak açma, bir statik sunucu kullan:

```sh
python -m http.server 8000    # sonra http://localhost:8000
# ya da
npx serve .
```

Rotalar hash ile çalışır: `#k-<kategori-id>`, `#t-<terim-id>`, `#kartlar`, `#kartlar-<kategori-id>`, `#test`, `#test-<kategori-id>`, `#arama`. Tüm yollar göreli olduğu için çok dosyalı bir artifact olarak da çalışır.

Kısayollar: `/` arama. Kartlarda `Boşluk` çevir, `1` `2` `3` bilmiyorum, zor, kolay, `←` önceki, `→` atla. Testte `1`-`4` seçer.

## Yapı

```
index.html
assets/css/   tokens.css (renkler, yazı, 16 kategori rengi) · base.css · views.css
assets/js/    app.js (yönlendirme, tema) · data.js (içerik yükleme) · md.js (Markdown + vurgu)
              views.js (ana sayfa, bölge, terim) · cards.js · quiz.js · search.js · store.js · ui.js
content/      catalog.json (bölgeler ve terim id'leri) · <kategori-id>.json · SCHEMA.md
scripts/      validate-content.mjs
```

Bir kategori dosyası yoksa ya da bozuksa uygulama çalışmaya devam eder, o bölgeyi "yakında" olarak gösterir.

## Terim eklemek

1. Terimi `content/catalog.json` içinde ilgili bölgeye ekle (`id` kebab-case, `term` görünen ad). Sıra burada belirlenir.
2. Aynı `id` ile terim nesnesini `content/<kategori-id>.json` dosyasının `terms` dizisine yaz. Alanlar ve yazım kuralları `content/SCHEMA.md` içinde.
3. Doğrula:

```sh
node scripts/validate-content.mjs                    # tüm kategori dosyaları
node scripts/validate-content.mjs content/dns.json   # tek dosya
node scripts/validate-content.mjs --quiet            # yalnızca özet
```

Hata varsa çıkış kodu 1 olur. Uyarılar (madde sayısı, eksik terim, backtick dışındaki HTML etiketi gibi) çıkışı bozmaz.

Geliştirme için `content/_sample.json` (git'e girmez) içine örnek terimler konabilir; `index.html?dev` ile açınca yalnızca içeriği olmayan terimleri doldurur.
