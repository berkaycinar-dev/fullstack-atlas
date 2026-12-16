# Fullstack Atlas: eksikler raporu ve yapım sırası

Tarih: 2026-12-13. Kapsam: README, docs/raf-uygulama.md, index.html, assets/js, scripts, content, git/Vercel durumu. Salt okunur tarama; kod değişmedi. Efor: S (saatler), M (1-2 gün), L (hafta).

Genel tespit: Site tek kullanıcılı, tarayıcıya kilitli bir çalışma aracı. İlerleme yalnız `localStorage` (`atlas.v1`, `atlas.theme`) içinde; yedek, senkron, çevrimdışı, paylaşım ve CI yok. Derlemesiz/ücretsiz tercihi korunarak çoğu madde backend'siz çözülebilir.

## Eksikler

### A. Yayın ve altyapı

1. **Vercel otomatik deploy çalışmıyor.** Push'lar Vercel'e ulaşmıyor; GitHub'da commit'lerde Vercel status/deployment yok. Neden önemli: her değişiklik elle deploy gerektirir, bu yüzden site eski kalır. Muhtemel sebep: Vercel GitHub App'in repoya erişimi yok. Çözüm: GitHub > Settings > Applications > Vercel > Configure > repo ekle; olmazsa Vercel'de Git Disconnect/Connect; sonra boş commit ile test. Efor S. Bağımlılık: yok (kullanıcı hesabı gerekir). Not: `.env.local` içinde yalnız `VERCEL_OIDC_TOKEN` var ve `.gitignore` onu dışarıda tutuyor; commit'lenmediğini doğrula.
2. **Test/CI yok.** `.github/` yok; `test-score.mjs`, `validate-content.mjs`, `validate-paths.mjs` yalnız elle çalışıyor. Neden önemli: içerik/puanlama bozulursa fark edilmez. Çözüm: GitHub Actions ile üç betiği PR/push'ta çalıştır (bağımlılıksız Node). Eksik testler: `store.js` (Leitner kutu geçişi, seri hesabı), rota çözümleme, arama. Efor S (CI) + M (yeni testler). Bağımlılık: madde 1'den bağımsız; Vercel bağlanınca CI "deploy öncesi kapı" olur.
3. **Hata izleme yok.** Prod'da `window.onerror`/fetch hatası kimseye görünmüyor. Çözüm: en hafifi kendi `onerror` + `unhandledrejection` yakalayıcısı, istenirse Sentry ücretsiz plan (tek script, derleme gerekmez). Efor S. Bağımlılık: yok.
4. **Analitik yok.** Hangi bölüm kullanılıyor bilinmiyor. Çözüm: Vercel Web Analytics (tek script, ücretsiz katman) ya da çerezsiz Plausible/GoatCounter. Gizlilik notu ekle. Efor S. Bağımlılık: madde 1.

### B. Veri ve hesap

5. **İlerleme dışa/içe aktarma yok** (`store.js` içinde export/import yok). Neden önemli: tarayıcı verisi silinirse, cihaz değişirse tüm Leitner ilerlemesi ve seri kaybolur; hesap gelmeden önce de en ucuz güvence bu. Çözüm: ayarlar sayfasında "JSON indir / yükle" (Blob + `<input type=file>`), sürüm alanı ve doğrulama ile birleştir/üzerine yaz seçeneği. Efor S. Bağımlılık: yok; hesap/senkron bu biçimi temel alır.
6. **Hesap açma/giriş yok.** Kullanıcının verdiği örnek. Neden önemli: kimlik olmadan cihazlar arası ilerleme ve kalıcı yedek olamaz. Seçenekler:

| Seçenek | Artı | Eksi | Derlemesiz/ücretsiz uyumu |
|---|---|---|---|
| Yalnız dışa/içe aktarma (madde 5) | Sıfır backend, sıfır maliyet, gizlilik tam | Elle, senkron yok | Tam uyum |
| Supabase Auth + tek tablo (`progress` JSON, RLS) | Ücretsiz katman, CDN'den ES module (`@supabase/supabase-js` esm.sh), e-posta/Google/GitHub girişi, derleme yok | Dış servis, proje duraklatma riski (ücretsiz katmanda hareketsizlik), anahtar (anon) istemcide açık, RLS şart | İyi uyum |
| Kendi Node API'si (Vercel Functions + DB) | Tam kontrol | Auth, parola, oturum, DB kendin; bakım, derleme/bağımlılık ve bazen ücret | Zayıf uyum |

   Öneri: önce madde 5 (dışa/içe aktarma), sonra isteğe bağlı Supabase Auth (magic link veya GitHub girişi) + madde 7 senkronu. Giriş hep isteğe bağlı kalsın; giriş yapmayan localStorage ile çalışmaya devam etsin. Efor L. Bağımlılık: 5, 9 (ayarlar), 10 (şema sürümü).
7. **Cihazlar arası senkron yok.** Neden önemli: telefon ve masaüstü ayrı ilerleme tutuyor. Çözüm: hesapla birlikte `atlas.v1` JSON'unu tek satıra yaz; çakışmada alan bazlı birleştir (kart başına en yeni `ts`, `days` toplamı değil maks). Efor M (hesap sonrası). Bağımlılık: 6, 5.
8. **Veri şeması sürümü/göç yok.** `atlas.v1` anahtarı var ama içeride `version` alanı ve göç adımları yok (raf-uygulama'da "eski kayıtlar aynen yüklenir" geçici çözüm). Efor S. Bağımlılık: 5/6'dan önce yapılmalı.

### C. Kullanım deneyimi

9. **Ayarlar sayfası yok.** Tema yalnız üst bantta düğme; yeni kart/gün, mülakat süresi, kart sırası, ilerlemeyi sıfırlama, yazı boyutu, hareketi azalt, veri yönetimi (5) için yer yok. Efor S-M. Bağımlılık: 5 ve 6 buraya bağlanır.
10. **Onboarding yok.** İlk açılışta Leitner, rotalar, mülakat puanlaması ve klavye kısayolları (`/`, 1-2-3, Space) anlatılmıyor; kısayollar yalnız README'de. Çözüm: ilk ziyarette 3 adımlı kısa tur + "Başla: Web Temelleri rotası" önerisi + `?` ile kısayol yardımı. Efor S-M. Bağımlılık: yok.
11. **Hatırlatma/bildirim yok.** Aralıklı tekrar bugün açılmazsa hatırlatılmıyor. Çözüm: PWA kurulduktan sonra isteğe bağlı bildirim ya da e-posta (hesapla). Efor M. Bağımlılık: 12, 6. Düşük öncelik.

### D. Kalite ve erişim

12. **PWA/çevrimdışı yok.** `manifest` ve service worker yok; içerik 16 JSON (~3 MB) her açılışta `fetch` ediliyor. Neden önemli: metro/uçak/zayıf ağda çalışma sorunu, "ana ekrana ekle" yok. Çözüm: `manifest.webmanifest`, 192/512 ikon, ~40 satırlık service worker (kabuk önbellek + içerik stale-while-revalidate), sürüm adlı önbellek. Derleme gerekmez. Efor M. Bağımlılık: 13 (ikonlar/meta ile birlikte), 1 (deploy sürümlemesi).
13. **SEO/paylaşım eksik.** `index.html`'de `og:*`, `twitter:*`, `canonical`, `apple-touch-icon`, `robots`/`sitemap` yok. **Meta açıklamalar hâlâ "199 terim" diyor; gerçek sayı 397** (hem `claude:search` hem `description`). `<noscript>` yok. Hash rotaları arama motoruna görünmez (terim sayfaları indekslenmez). Çözüm: S: sayıyı düzelt + og/twitter + 1200x630 görsel + canonical + noscript. M (isteğe bağlı): terim başına statik sayfa ya da `sitemap` + `#!`yerine History API; derleme istemeyen tercihe göre betikle üretilen statik HTML ayrı karar. Efor S (meta), L (terim başına indeksleme). Bağımlılık: yok (indekslenme için 1).
14. **Erişilebilirlik tam doğrulanmadı.** İyi: skip link, `aria-label` kullanımı (~94 yerde), `focus-visible` var (15 kural), `prefers-reduced-motion` var. Eksik/kontrol: otomatik tarama (axe/Lighthouse) yapılmamış; kart çevirme, test ve rota sayfalarında canlı bölge (`aria-live`) ve odak yönetimi (rota değişince `h1`'e odak) doğrulanmalı; `color-scheme: light` meta koyu temayla çelişiyor; renk kontrastı (mercan/güneş üstü yazı, 16 konu rengi) ölçülmemiş. Efor S (tarama) + M (düzeltmeler). Bağımlılık: yok.
15. **Klavye/mobil ince ayarları.** Kısayollar yalnız masaüstü; mobilde kart kaydırma hareketi yok. Efor S. Düşük öncelik.

### E. İçerik

16. **validate-content uyarıları (4):** `frontend-frameworkleri` (`jsx.technical[4]`, `<img />`), `guvenlik-auth` (`content-security-policy.technical[2]`, `<script>`), `html-css` (`aria.technical[2]`, `<button aria-label="Kapat">`), `web-temelleri` (1 uyarı). Hepsi backtick dışı HTML etiketi; ekranda kırılma riski. Çözüm: ilgili ifadeleri backtick içine al. Efor S. Bağımlılık: yok.
17. **İçerik tazeliği/genişlik.** 397 terim 16 konu; "yakında" göstergesi kalmadı. Eksikler: terimlerde son güncelleme tarihi ve kaynak bağlantısı yok; "hata bildir/düzeltme öner" yolu yok; Leitner dışı ek formatlar yok (boşluk doldurma, kod tamamlama). Efor M (tarih+bildirim bağlantısı), L (yeni formatlar). Bağımlılık: yok.
18. **Mülakat puanlaması sınırı.** Yalnız kelime/kök eşleştirme anlamı anlamıyor (README'de belirtilmiş). İyileştirme: eş anlamlı listeleri genişletme, kullanıcı itirazlarından öğrenen geri bildirim kaydı. Efor M. Bağımlılık: 3/4 (itirazları toplamak için).

### F. Dokümantasyon

19. **README ekran görüntüleri eski tasarımı gösteriyor** (`docs/screenshots/`: home, term-detail, flashcards, quiz, mobile-home); Raf tasarımı uygulandı. README yapı listesi `today.js` ve `assets/fonts/`'u anmıyor, `tokens.css/motion.css` tanımı eksik. İngilizce README'de Türkçe karakterler bozuk görünüyor olabilir (kodlama kontrol et; UTF-8 dosyalar). README rota listesinde `#konular` yok. Efor S. Bağımlılık: Raf tasarımı bittikten sonra, onboarding/ayarlar eklenmeden önce çek ya da en sonda yenile.
20. **Lisans/katkı dosyası yok** (`LICENSE`, `CONTRIBUTING`); içerik ve font (OFL) atfı yalnız raf-uygulama.md'de. Efor S.

## Yapım sırası (önce bağımlılıklar ve hızlı kazanımlar)

1. **Vercel GitHub bağlantısını onar** (madde 1). Sonraki her adımın yayınlanması buna bağlı. S.
2. **Hızlı içerik/meta düzeltmeleri:** "199" yazan meta açıklamaları 397 yap, 4 validate uyarısını düzelt, og/twitter/canonical/noscript ekle (13 kısmı, 16). S.
3. **CI** (GitHub Actions: validate-content, validate-paths, test-score) (madde 2). S.
4. **Veri şeması sürümü** (`version` alanı + göç) ve **dışa/içe aktarma** (8, 5). Hesaptan önceki zorunlu temel, en ucuz yedek. S.
5. **Ayarlar sayfası** (9): tema, sıfırlama, veri yönetimi, kısayol yardımı. S-M.
6. **Hata izleme + analitik** (3, 4). S.
7. **Onboarding turu** (10). S-M.
8. **PWA/çevrimdışı** (12) + ikonlar, apple-touch-icon. M.
9. **Erişilebilirlik taraması ve düzeltmeleri** (14). M.
10. **README ekran görüntüleri ve yapı listesi yenile** (19, 20); eksik testler (2'nin ikinci kısmı). S-M.
11. **İsteğe bağlı hesap: Supabase Auth + senkron** (6, 7), giriş zorunlu değil, localStorage varsayılan kalır. L. (Uygulandı, karar değişti: GitHub/Google OAuth + Vercel Functions + Neon Postgres; kurulum `docs/hesap-kurulum.md`.)
12. **Sonrası:** bildirimler (11), içerik tarih/kaynak ve hata bildirimi (17), puanlama iyileştirmesi (18), terim başına indekslenebilir sayfalar (13 ikinci kısım).
