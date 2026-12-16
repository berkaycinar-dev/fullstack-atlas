# Hesap ve senkron: kurulum

İsteğe bağlı hesap (GitHub ya da Google ile giriş, parola yok) ve cihazlar arası ilerleme senkronu. Arka uç Vercel Functions (`api/`), veritabanı Neon Postgres.

**Ortam değişkenleri tanımlı değilken özellik kapalıdır:** `/api/me` `{ "enabled": false }` döner, Ayarlar'da hesap bölümü hiç görünmez, uygulama bugünkü gibi yalnız localStorage ile çalışır ve veritabanına bağlanılmaz. Bu yüzden kod, kurulum yapılmadan `main`'e alınabilir. Kurulum bitip değişkenler eklenince yeniden yayınla; geri almak için değişkenleri silmek yeter (Neon'daki veri kalır).

## 1. Ortam değişkenleri

Özellik ancak `DATABASE_URL`, `APP_ORIGIN` ve en az bir sağlayıcının iki değişkeni birlikte tanımlıysa açılır. Yalnız GitHub ya da yalnız Google ile de çalışır.

| Değişken | Örnek | Ne |
|---|---|---|
| `DATABASE_URL` | `postgresql://kullanici:parola@ep-xxx-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require` | Neon bağlantı adresi. Uygulama için **havuzlu** (`-pooler`) adres önerilir. |
| `APP_ORIGIN` | `https://fullstack-atlas.vercel.app` | Sitenin kökeni (sonda `/` yok). OAuth dönüş adresi ve CSRF Origin denetimi buradan çıkar. `http` yalnız `localhost` için kabul edilir. |
| `GITHUB_CLIENT_ID` | `Ov23li…` | GitHub OAuth uygulamasının Client ID'si |
| `GITHUB_CLIENT_SECRET` | | GitHub OAuth uygulamasının Client secret'ı |
| `GOOGLE_CLIENT_ID` | `…apps.googleusercontent.com` | Google OAuth istemcisinin Client ID'si |
| `GOOGLE_CLIENT_SECRET` | | Google OAuth istemcisinin Client secret'ı |

Gizli değerler yalnız Vercel'in ortam değişkenlerine ve yerelde kabuk oturumuna girer; repoya, `.env` dosyasına ya da bu belgeye yazılmaz (`.env*` zaten `.gitignore`'da).

## 2. Dönüş (callback) adresleri

| Ortam | GitHub | Google |
|---|---|---|
| Canlı | `https://fullstack-atlas.vercel.app/api/auth/github/callback` | `https://fullstack-atlas.vercel.app/api/auth/google/callback` |
| Yerel | `http://localhost:8000/api/auth/github/callback` | `http://localhost:8000/api/auth/google/callback` |

Adres `APP_ORIGIN` + `/api/auth/<sağlayıcı>/callback` olarak üretilir ve sağlayıcıda kayıtlı adresle **birebir** aynı olmalıdır. GitHub OAuth uygulaması tek dönüş adresi kabul ettiği için yerel geliştirme için ayrı bir GitHub OAuth uygulaması aç; Google'da iki adresi aynı istemciye ekleyebilirsin.

Önizleme (Preview) yayınlarının adresi her seferinde değiştiği için hesap değişkenlerini yalnız **Production** ortamına ekle; önizlemede özellik kapalı kalır.

## 3. Neon (veritabanı)

1. https://console.neon.tech → **New project**. Bölge olarak Vercel fonksiyonlarının bölgesine yakın birini seç (Vercel projesi → Settings → Functions → Region ile aynı kıta; gecikme her istekte bir kez ödenir).
2. Proje panelinde **Connect** → bağlantı adresini al:
   - Uygulama (`DATABASE_URL`): **Connection pooling açık** (`-pooler` içeren) adres.
   - Migration için: havuzsuz (doğrudan) adres de olur; ikisi de çalışır.
3. İstersen Vercel Marketplace'teki Neon entegrasyonuyla da kurabilirsin; o zaman `DATABASE_URL` Vercel'e kendisi eklenir. Elle kurulumda Neon'dan kopyalayıp 5. adımda ekle.

## 4. Şemayı kur (migration)

Bir kez, kendi bilgisayarından (Node 22+):

```sh
npm ci
# PowerShell
$env:DATABASE_URL="postgresql://…neon.tech/neondb?sslmode=require"; npm run db:migrate
# bash
DATABASE_URL="postgresql://…neon.tech/neondb?sslmode=require" npm run db:migrate
```

`api/_lib/db/migrations/*.sql` dosyaları ad sırasıyla, her biri tek işlemde uygulanır; uygulananlar `schema_migrations` tablosunda tutulur. Tekrar çalıştırmak güvenlidir ("Şema güncel" der). Yeni migration eklenince aynı komut yalnız yenisini uygular. Tablolar: `users`, `identities`, `sessions`, `oauth_states`, `progress`.

## 5. GitHub OAuth uygulaması

1. GitHub → Settings → Developer settings → **OAuth Apps** → **New OAuth App** (GitHub App değil).
2. Application name: `Fullstack Atlas`; Homepage URL: `https://fullstack-atlas.vercel.app`; Authorization callback URL: 2. bölümdeki canlı GitHub adresi.
3. **Register application** → Client ID'yi kopyala → **Generate a new client secret** → secret'ı kopyala (bir kez gösterilir).
4. İzin (scope) gerekmez: uygulama yalnız herkese açık kullanıcı no ve kullanıcı adını okur. Giriş PKCE (S256) ve `state` ile yapılır.

## 6. Google OAuth istemcisi

1. https://console.cloud.google.com → yeni proje (ör. `fullstack-atlas`).
2. **Google Auth Platform** (APIs & Services → OAuth consent screen): uygulama adı, destek e-postası, kitle **External**. Kapsam olarak yalnız `openid` ve `profile` (hassas değil, Google incelemesi gerektirmez). Herkesin girebilmesi için yayın durumunu **In production** yap; "Testing" durumunda yalnız eklediğin test kullanıcıları girebilir.
3. **Clients** (Credentials) → **Create client** → Application type **Web application**.
4. **Authorized redirect URIs**: 2. bölümdeki Google adres(ler)i. "Authorized JavaScript origins" gerekmez (giriş sunucu tarafında yapılır).
5. Client ID ve Client secret'ı kopyala.

## 7. Vercel'e ekle ve yayınla

1. Vercel → proje → Settings → **Environment Variables** → 1. bölümdeki değişkenleri **Production** için ekle.
2. Yeniden yayınla (main'e yeni push ya da Deployments → Redeploy). Değişkenler yalnız yeni yayında geçerli olur.
3. Doğrula:
   - `https://fullstack-atlas.vercel.app/api/me` → `{"enabled":true,"providers":[…],"user":null}`.
   - `/ayarlar` → "Hesap ve senkron" kartında giriş düğmeleri; GitHub ile gir → `?hesap=giris` ile Ayarlar'a dönülür, "Eşitlendi" yazar.
   - İkinci tarayıcı/cihazda aynı hesapla gir: ilerleme birleşir.
   - `/api/me` `enabled:false` dönüyorsa değişkenlerden biri eksik ya da `APP_ORIGIN` `https://` ile başlamıyor.

Not: `package.json` artık var ama `build` betiği yok; Vercel kök dizini eskisi gibi statik sunar ve yalnız `api/` altındaki dosyaları fonksiyon yapar (`api/_lib/` altı alt çizgiyle başladığı için fonksiyon olmaz). Projenin Vercel ayarlarında Framework "Other" ve boş Build Command kalmalı.

## 8. Yerelde gerçek sağlayıcıyla çalıştırma

```sh
npm ci
# PowerShell
$env:DATABASE_URL="…"; $env:APP_ORIGIN="http://localhost:8000"; $env:GITHUB_CLIENT_ID="…"; $env:GITHUB_CLIENT_SECRET="…"
node scripts/serve.mjs 8000 --api
```

`--api` olmadan `scripts/serve.mjs` yalnız statik sunar; `/api/*` 404 döner ve hesap bölümü görünmez (Vercel'de değişkenler yokken olduğu gibi). Yerel için ayrı bir Neon dalı (branch) kullanman canlı veriyi korur.

## Testler

Gerçek hesap, veritabanı ya da ağ gerekmez: bellek içi Postgres (PGlite) ve sahte OAuth sağlayıcısı (`scripts/lib/fake-oauth.mjs`; client secret, `redirect_uri`, tek kullanımlık kod ve PKCE'yi doğrular) kullanılır. CI'da çalışır.

```sh
npm ci
node scripts/test-sync.mjs       # birleştirme kuralları (bağımlılıksız)
node scripts/test-api.mjs        # API: state, PKCE, çerez, CSRF, doğrulama, bağlama, senkron, çıkış, hesap silme
node scripts/e2e-accounts.mjs    # headless Chrome: iki cihaz, çevrimdışı, service worker, çıkış, hesap silme
```

## Nasıl çalışır (özet)

- **Katmanlar:** `api/<yol>.js` (ince giriş) → `api/_lib/routes` → `services` → `db/repo.js` (bütün SQL); şemalar `api/_lib/schemas.js` (Zod). Birleştirme kuralı `assets/js/progress-core.js` içinde, tarayıcı ve sunucu aynı dosyayı kullanır.
- **Giriş:** `/api/auth/<sağlayıcı>/start` rastgele `state` ve PKCE doğrulayıcısı üretir; state'in özeti ve doğrulayıcı `oauth_states`'e (10 dk, tek kullanım), state'in kendisi `__Host-atlas_oauth` çerezine yazılır. Dönüşte sorgudaki state çerezle ve veritabanındaki kayıtla eşleşmezse giriş reddedilir. Hesap yalnız (sağlayıcı, sağlayıcıdaki kullanıcı no) ile bulunur; e-posta istenmez, hesaplar e-postayla birleştirilmez. İkinci sağlayıcı yalnız giriş yapmışken "bağla" ile (oturum + CSRF belirteci) eklenir; kimlik başka hesaptaysa reddedilir.
- **Oturum:** 32 bayt rastgele belirteç `__Host-atlas_session` çerezinde (HttpOnly, Secure, SameSite=Lax, Path=/, 30 gün; 15 günden az kalınca uzar); veritabanında yalnız SHA-256 özeti. Çıkış satırı siler.
- **CSRF:** durum değiştiren her istek (POST/DELETE) için `Origin` = `APP_ORIGIN` ve `X-CSRF-Token` = oturumdan türetilen belirteç (`/api/me` verir) zorunlu. CORS izni yok.
- **Doğrulama:** gövde en fazla 1 MB (aşarsa 413), yalnız `application/json`, Zod şeması (anahtar/tarih/aralık ve kayıt sayısı sınırları), ardından aynı temizleme kuralları.
- **Senkron:** istemci tam `atlas.v1` kopyasını gönderir, sunucu satırı kilitleyip kendi kopyasıyla birleştirir ve sonucu döndürür; istemci sonucu yereliyle yeniden birleştirir. Birleştirme değişmeli ve tekrar uygulanabilir: kart başına en yeni puanlama; "öğrendim" ve proje aşamalarında en son olay (kaldırma zamanı mezar taşı olarak saklanır, eski işaret geri dirilmez); sıfırlama zamanı (`resetAt`) daha eski kayıtların geri gelmesini engeller; günlük sayılarda alan başına büyük olan. Çevrimdışıyken değişiklikler yerelde birikir; bağlantı gelince, sekme gizlenince ya da sonraki değişiklikte gönderilir. İlk girişte yerel veri hesaptakiyle birleşir, silinmez.
- **Service worker:** `/api/*` isteklerine hiç karışmaz (önbellek ve kabuk yanıtı yok).

## Bilinen sınırlar

- Hız sınırlaması (rate limit) yok. Gerekirse Vercel Firewall'da `/api/*` için kural eklenebilir.
- Günlük etkinlik sayılarında iki cihaz aynı gün çalışırsa toplam değil büyük olan alınır (sayılar az görünebilir, seri doğru kalır).
- Mezar taşları en yeni 5000 ile sınırlı; çok eski bir kaldırma teorik olarak geri gelebilir.
- Sıfırlamayı görmemiş bir cihazda, sıfırlamayla aynı gün ve sıfırlamadan sonra çalışılmış bir günün sayıları o günün sıfırlama öncesi sayılarını da içerebilir.
- Süresi geçen oturum ve giriş kayıtları yalnız yeni bir giriş başlatılınca temizlenir.
