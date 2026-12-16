# PWA ve çevrimdışı testi

## Otomatik ölçülen (headless Chrome, yerel sunucu)
- İlk yüklemeden sonra sunucu kapatılınca 97 rota açıldı: ana sayfalar, 16 konunun konu, terim, kart, test ve mülakat sayfaları, tüm rotalar.
- Manifest ve yüklenebilirlik denetiminde hata yok.
- Sürüm güncellemesi: "Yeni sürüm" çubuğu, Yenile, eski önbelleklerin silinmesi, sonrasında çevrimdışı açılış.
- "Yükle" önerisi taklit `beforeinstallprompt` olayıyla denendi; gerçek yükleme penceresi denenmedi.

## Elle test edilecek (yapılmadı)
Yayın adresinde (HTTPS) yapılır.

### Android, Chrome
1. Siteyi aç, tanıtımdan "Başla" ile çık. Masthead altında "Yükle" önerisi görünmeli; tanıtımda, Ayarlar'da ve Kartlar'da görünmemeli.
2. "Yükle"ye dokun, pencereyi onayla. Ana ekran simgesi kırpılmadan görünmeli, uygulama adres çubuğu olmadan açılmalı ve öneri görünmemeli.
3. Uçak modunu aç, uygulamayı tamamen kapatıp yeniden aç. Hiç açmadığın bir konu, terim ve test aç.
4. Kaldırıp yeniden dene: "×" ile kapatılan öneri sayfa yenilenince dönmemeli, Ayarlar'daki buton durmalı.

### Masaüstü, Chrome ve Edge
1. Öneriden ve adres çubuğu simgesinden yükle; pencere ayrı açılmalı.
2. Ağı kapatıp yeniden aç.

### iPhone / iPad, Safari
1. Ayarlar'da "Paylaş, Ana Ekrana Ekle" yönergesi görünmeli (öneri şeridi çıkmaz).
2. Ana ekrana ekle, simgeyi kontrol et, uygulamayı bir kez çevrimiçi aç, sonra uçak modunda yeniden aç.
3. Birkaç hafta kullanmadan sonra içerik ve ilerlemenin durup durmadığına bak (Safari depolamayı silebilir).

### Sürüm güncellemesi (her cihaz)
1. Uygulama yüklüyken yeni bir sürüm yayınla (`sw.js` `VERSION` artmış).
2. Uygulamayı kapatıp aç: "Yeni sürüm hazır" görünmeli; "Yenile" sayfayı yeniler, ilerleme korunur.
3. Ekran okuyucu açıkken bildirimin bir kez duyulduğunu kontrol et.
