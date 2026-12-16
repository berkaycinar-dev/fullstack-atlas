# Fullstack Atlas

[English](README.md) | **Türkçe**

Full stack temelleri için Türkçe çalışma rehberi. 16 bölgede 397 terim var. Her terimde kısa tanım, benzetme, basit anlatım, teknik detay, örnek kod, "mülakatta böyle anlatırdım" cevabı ve mülakat soruları bulunuyor. Flash kartlar (Leitner aralıklı tekrar), çoktan seçmeli test ve anlık arama da var. Ayrıca mülakat provası modu ve sıralı öğrenme rotaları bulunuyor. İlerleme yalnızca tarayıcının `localStorage`'ında tutulur.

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

## Mülakat modu ve öğrenme rotaları

**Mülakat modu** (`/mulakat`): kategori (ya da tümü) ve soru sayısı seçilir, istenirse geri sayım açılır. Her soruda rastgele bir terim gelir; cevabını kutuya yazıp "Göster"e basınca (ya da `Ctrl+Enter`) terimin örnek mülakat cevabı ve teknik detayı seninkinin yanında görünür, site cevabı otomatik puanlar (zayıf, idare eder, iyi); kapsama yüzdesi ile karşılanan ve eksik anahtar kavramlar gösterilir. Oturum sonunda özet ve zayıf terimler listelenir, zayıflar hemen tekrar edilebilir. Oturum geçmişi `localStorage`'da tutulur (son 50 oturum). Zayıf puanlanan terimler Leitner flash kartlarında da "bilmiyorum" olarak işaretlenir, böylece tekrar gelir.

Puanlama yereldir ve kelime bazlıdır: her terimin 4-6 anahtar kavramı (`keyPoints`, Türkçe ve İngilizce eşanlamlılarıyla) vardır; varyantlardan biri cevapta geçiyorsa kavram karşılanmış sayılır. Türkçe ekler kök eşleşmesiyle tolere edilir. Anlama bakmaz: aynı fikri başka kelimelerle anlatan doğru bir cevap eksik sayılabilir, bir kelimeyi anmak da anladığın anlamına gelmez. Çok kısa cevaplar (8 kelimeden az) ceza alır. Eşikler: %40 altı zayıf, %40-74 idare eder, %75 ve üstü iyi. Küçük bir "Puana itiraz et / değiştir" seçeneğiyle puanı kendin değiştirebilirsin. Puanlamayı `node scripts/test-score.mjs` ile denetle.

**Öğrenme rotaları** (`/rotalar`): `content/paths.json` içinde, mevcut terim id'lerinden kurulmuş sıralı yollar (web temelleri, junior frontend, junior backend, veritabanı ve veri, DevOps ve yayın, güvenlik temelleri). Rota sayfasında "öğrendim" işaretlerinden hesaplanan ilerleme, sıradaki öğrenilmemiş terime giden düğme ve adımların neden bu sırada olduğunu anlatan kısa notlar var. Bir rotada yer alan terimin sayfasında "bu rotada önceki / sonraki" bağlantıları görünür.

**Mini projeler** (`/projeler`): her biri bir rotaya bağlı dört küçük uygulama (HTTP sunucusu, aranabilir liste, görev API'si, güvenli giriş). Proje sayfasında hedef, işaretlenebilen aşamalar, kabul testleri ve çalışan bir örnek çözüm var. Kilit yoktur: rotadaki ilerleme yalnızca öneri etiketini değiştirir. Aşama işaretleri diğer ilerlemeyle birlikte saklanır ve JSON yedeğe girer. Kaynaklar `content/projects/<id>/` altında.

## Hesap ve senkron (isteğe bağlı)

Giriş hiçbir zaman zorunlu değildir. Hesapsız kullanımda ilerleme eskisi gibi tarayıcının `localStorage`'ında kalır. Hesapla (GitHub ya da Google OAuth, parola yok) ilerleme cihazlar arasında eşitlenir:

- **Arka uç:** `api/` altında Vercel Functions, katmanlı yapı (`routes` → `services` → `db`, Zod şemaları) ve Neon Postgres.
- **Güvenlik:** tarayıcıya bağlı, tek kullanımlık OAuth `state`; PKCE (S256); `__Host-` oturum çerezi (HttpOnly, Secure, SameSite=Lax), sunucuda yalnız SHA-256 özeti; durum değiştiren her istekte CSRF denetimi (Origin + belirteç); 1 MB gövde sınırı ve şema doğrulaması. Hesaplar e-postayla asla birleştirilmez; ikinci sağlayıcı yalnız giriş yapmışken açık istekle bağlanır. Kullanıcı hesabını ve sunucudaki bütün verisini Ayarlar'dan silebilir.
- **Senkron:** tarayıcı ve sunucunun ortak kullandığı `atlas.v1` alan bazlı birleştirmesi (`assets/js/progress-core.js`): kart başına en yeni tekrar kazanır, işaret kaldırma ve ilerleme sıfırlama zaman damgasıyla saklanır (başka cihaz onları geri diriltmez), çevrimdışı değişiklikler bağlantı gelince gider, ilk girişte yerel veri silinmez, birleştirilir. Günlük etkinlik sayıları cihaz başına (tarayıcı başına rastgele bir kimlikle) tutulur; iki cihaz aynı gün çalışınca sayılar çift sayılmadan toplanır.
- **Hız sınırı ve şema:** Postgres'te sabit pencereli sınırlar (giriş IP başına, senkron ve hesap silme hesap başına; anahtarların yalnız özeti saklanır) aşılınca `429` + `Retry-After` döner. API'nin ilk isteği bekleyen migration'ları işlem düzeyinde danışma kilidiyle uygular; elle migration gerekmez (`npm run db:migrate` yine çalışır).
- **Varsayılan kapalı:** ortam değişkenleri tanımlanana kadar `/api/me` `enabled: false` döner, giriş arayüzü gizlenir ve site tamamen statik bir site gibi çalışır. Kurulum (ortam değişkenleri, dönüş adresleri, Neon ve OAuth uygulamaları): [docs/hesap-kurulum.md](docs/hesap-kurulum.md).

## Çalıştırma

İçerik `fetch` ile okunduğu ve sayfalar temiz adres kullandığı için `index.html` dosyasını çift tıklayarak açma. Projedeki geliştirme sunucusunu kullan (bağımlılık yok, `vercel.json` ile aynı kuralları uygular):

```sh
node scripts/serve.mjs        # sonra http://localhost:8000 (port vermek için: node scripts/serve.mjs 3000)
```

Statik site kurulum istemez. Hesap API'si ve testleri için `npm ci` gerekir (Node 22+); `node scripts/serve.mjs 8000 --api` ayrıca `/api/*` yollarını [docs/hesap-kurulum.md](docs/hesap-kurulum.md)'deki ortam değişkenleriyle çalıştırır.

Sayfalar History API ile temiz yollarda açılır: `/konular`, `/konu/<kategori-id>`, `/terim/<terim-id>`, `/kartlar`, `/kartlar/<kategori-id>`, `/test`, `/test/<kategori-id>`, `/mulakat`, `/mulakat/<kategori-id>`, `/rotalar`, `/rota/<rota-id>`, `/projeler`, `/proje/<proje-id>`, `/arama`, `/ayarlar`, `/gizlilik`, `/tanitim`. Eski hash bağlantıları (`/#t-<terim-id>`, `/#konular` …) açılışta yeni yola yönlenir. Derin bağlantı ve yenileme için SPA yedeği gerekir: Vercel'de `vercel.json` içindeki `rewrites` bu yollara `index.html` verir, gerçek dosyalar olduğu gibi sunulur, diğer her yol 404 durumuyla `404.html` alır. Varlık ve içerik adresleri köke göre mutlak olduğundan site alan adının kökünden sunulmalıdır (`python -m http.server` gibi düz bir sunucuda derin bağlantı ve yenileme çalışmaz).

Kısayollar: `/` arama. Kartlarda `Boşluk` çevir, `1` `2` `3` bilmiyorum, zor, kolay, `←` önceki, `→` atla. Testte `1`-`4` seçer.

## Yapı

```
index.html
assets/css/   tokens.css (renkler, yazı, 16 kategori rengi) · base.css · views.css
assets/js/    app.js (sayfa çizimi, tema) · router.js (temiz yollar, eski hash yönlendirmesi) · data.js (içerik yükleme) · md.js (Markdown + vurgu)
              views.js (ana sayfa, bölge, terim) · cards.js · quiz.js · interview.js · paths.js · projects.js · search.js · store.js · ui.js
              progress-core.js (ilerleme şeması, göç, senkron birleştirmesi; sunucuyla ortak) · account.js (isteğe bağlı giriş ve senkron)
api/          me.js · sync.js · account.js · auth/ (Vercel Functions giriş noktaları)
api/_lib/     app.js · routes/ · services/ · db/ (repo.js, migrations/) · schemas.js (Zod) · providers.js (GitHub, Google)
content/      catalog.json (bölgeler ve terim id'leri) · <kategori-id>.json · paths.json (öğrenme rotaları) · projects.json ve projects/ (mini projeler) · SCHEMA.md
scripts/      validate-content.mjs · validate-paths.mjs · validate-projects.mjs · test-projects.mjs · test-*.mjs · smoke.mjs · e2e-accounts.mjs · db-migrate.mjs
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

Geliştirme için `content/_sample.json` (git'e girmez) içine örnek terimler konabilir; `/?dev` ile açınca yalnızca içeriği olmayan terimleri doldurur.

Rotalar `content/paths.json` içinde tanımlanır: `paths` dizisi; her rotada `id`, `title`, `desc`, `category` (rengi) ve `steps` (`{ "id": "<terim-id>", "note": "isteğe bağlı" }`) var. Bütün id'lerin katalogda olduğunu denetlemek için:

```sh
node scripts/validate-paths.mjs
```

Mini projeler `content/projects.json` içinde tanımlanır (bkz. `content/SCHEMA.md`). Tanımları denetlemek ve her örnek çözümü kendi kabul testiyle çalıştırmak için:

```sh
node scripts/validate-projects.mjs
node scripts/test-projects.mjs
```

Tarayıcı duman testi (headless Chrome: tüm yollar, eski hash yönlendirmeleri, sunucu durum kodları, uygulama içi gezinme ile geri/ileri, kaydırma ve odak, ardından service worker’dan çevrimdışı derin bağlantılar; gerekirse `CHROME_PATH` ayarla, Node 22+):

```sh
node scripts/smoke.mjs
```

Hesap ve senkron testleri bellek içi Postgres (PGlite) ve sahte OAuth sağlayıcısı kullanır; gerçek hesap ya da veritabanı gerekmez:

```sh
npm ci
node scripts/test-sync.mjs       # birleştirme kuralları
node scripts/test-api.mjs        # API: state, PKCE, çerez, CSRF, doğrulama, bağlama, senkron, çıkış, hesap silme, hız sınırı, otomatik migration
node scripts/e2e-accounts.mjs    # headless Chrome: iki cihaz, çevrimdışı, service worker, çıkış, hesap silme
```
