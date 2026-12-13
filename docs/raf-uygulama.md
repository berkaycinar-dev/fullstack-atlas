# H1 · Raf tasarımının uygulanması

Kaynak: Design canvas "Tur 4", Raf-Ana / Raf-Kart / Raf-Test artboard'ları. Canvas'ta olmayan sayfalar aynı dilden türetildi.

## Değişen dosyalar

| Dosya | Ne değişti |
|---|---|
| `assets/css/tokens.css` | Bütün token'lar tek yerde: renkler (açık zemin, çam yeşili bant, mercan/güneş/nane), 16 konu rengi + üstündeki yazı rengi (`--cN`, `--cN-on`), türevler (`--c-soft`, `--c-deep`), ısı takvimi ve Leitner kutu renkleri, köşe, boşluk, yazı ölçeği, kod editörü renkleri. Figtree `@font-face` (yerel woff2). Koyu tema aynı token'larla. |
| `assets/css/base.css` | Üst bant (koyu yeşil, hap menü, seri rozeti, arama, tema), düğmeler (mercan CTA alt gölgeli, çerçeveli ikincil, alt çizgili sessiz), link stili, çipler, sağ kenar konu sekmeleri. |
| `assets/css/views.css` | Tüm görünümler baştan: Bugün, Konular, konu, terim kartı, kart çalışma (odak ekranı), test, mülakat, rotalar, arama, boş durumlar, mobil kırılımlar. |
| `assets/css/motion.css` | Yeni bileşenler için hareketler (raf yığınları alttan büyür, istatistik/konu satırları sırayla gelir). Hepsi hâlâ `prefers-reduced-motion: no-preference` bloğunda; `base.css`'teki reduce kuralı duruyor. |
| `assets/fonts/` | Figtree latin + latin-ext (OFL, Google Fonts). |
| `assets/js/today.js` (yeni) | Leitner rafı, 4 haftalık takvim, mini istatistikler. Gerçek veriden çizilir, veri yoksa boş durum. |
| `assets/js/store.js` | Günlük etkinlik kaydı (`days`: kart, doğru kart, test, doğru test), `activity()`, `streakInfo()`, `dayKey()`. Eski kayıtlar aynen yüklenir; alan yoksa boş başlar. |
| `assets/js/views.js` | Bugün (ana sayfa), yeni Konular sayfası (`#konular`: keşif haritası + konu kartları), konu ve terim sayfaları Raf diliyle. |
| `assets/js/cards.js` | Odak ekranı: Bitir, ilerleme noktaları, seri; kartın konu renginde başlığı, zorluk çubuğu, kutu çipi; arka yüzde kısa örnek kod (10 satıra kadar). Cevap düğmeleri Bilmiyordum / Zorlandım / Biliyordum ve "Kutu n · ne zaman" alt satırı. Her cevap etkinlik kaydına yazılır. |
| `assets/js/quiz.js` | İki sütun: soru kartı (A-D şıkları, Doğru / Senin seçimin, Neden kutusu, Kartı aç) + özet (puan, noktalar, testteki konular). Sonuç ekranı. Her cevap etkinlik kaydına yazılır. |
| `assets/js/app.js` | `#konular` rotası, menüde Bugün ve Konular, seri rozeti, `body[data-view]`. Tema: kayıtlı seçim yoksa açık. |
| `assets/js/ui.js`, `data.js`, `paths.js`, `search.js`, `interview.js` | Konu rengi yardımcısı `tint()`, konu kısaltma rozeti, editör dosya adı; rota sayfası başlığı; satır içi renkler `tint()` ile. |
| `index.html` | Yeni üst bant, Figtree preload, favicon, `claude:search` açıklaması. |

İçerik JSON'larına dokunulmadı. Önceki 3 commitsiz özellik (mülakat, rotalar, puanlama) korunarak üstüne yazıldı.

## Veri bağlantıları

- **Seri:** bugünden (bugün boşsa dünden) geriye kesintisiz etkin gün. Etkinlik = kart cevabı, test cevabı, mülakat sorusu ya da "öğrendim" işareti.
- **4 haftalık takvim:** son 28 gün; seviye = o günkü etkinlik sayısı (0, 1-4, 5-9, 10-14, 15+). Bugün mercan çerçeveli.
- **İstatistikler:** Doğruluk (son 7 gün kart + test), Bu hafta (kart, geçen haftayla), Mülakat ortalaması (son 5 oturumun kapsaması), En uzun seri.
- **Leitner rafı:** `boxCounts()`; kutu sıklıkları `BOX_DAYS`'ten.
- Kart ve test etkinliği bu sürümden itibaren kaydedilir. Daha eski geçmiş için yalnız "öğrendim" zamanları ve mülakat oturumları kullanılır.

## Bilinçli kararlar

- **Varsayılan tema açık.** Raf açık zeminli bir tasarım. Eskiden tema sistem ayarını izliyordu; artık kayıtlı seçim yoksa açık. Koyu tema düğmeyle seçilip saklanıyor.
- **Menü:** Bugün, Konular, Kartlar, Rotalar, Test, Mülakat + Ara. Eski ana sayfadaki keşif haritası ve konu listesi `#konular`'a taşındı.
- **Etiketler:** kart cevapları tasarımdaki gibi Bilmiyordum / Zorlandım / Biliyordum (kısayollar 1-2-3 aynı).
- **Kod yazı tipi:** sistem mono yığını (Fira Code yüklüyse o). Yalnız Figtree gömüldü.

## Doğrulama

Headless Chrome (CDP) ile 1280 ve 390 px genişlikte, boş ve dolu verilerle gezildi: Bugün, Konular, konu, terim, kartlar (çevir, cevapla), test (cevap, sonuç), mülakat (kurulum, soru, değerlendirme), rotalar, rota, arama (sonuç, sonuçsuz), 404, koyu tema. Konsol hatası yok, 390 px'te yatay taşma yok.
`node scripts/test-score.mjs` 25/25, `validate-content` 0 hata, `validate-paths` 0 hata.

## Kalanlar

- Önizleme artifact'inde konu JSON'ları yeniden yüklenmedi (eski sürüm duruyor); yerel dosyalardaki yeni alanlar (ör. `keyPoints`) önizlemede olmayabilir, mülakat modu orada eksik çalışabilir. Önizlemede Figtree Google Fonts'tan geliyor.
- README'deki yapı listesi `today.js` ve `assets/fonts/`'u henüz anmıyor; ekran görüntüleri (`docs/screenshots/`) eski tasarımı gösteriyor.
