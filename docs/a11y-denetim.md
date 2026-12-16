# Erişilebilirlik denetimi (WCAG 2.2 AA)

Bu belge yapılan ölçümlerin kaydıdır, uygunluk beyanı değildir. Gerçek ekran okuyucu, gerçek cihaz ve kullanıcı testi yapılmadı.

## Yöntem
Headless Chrome (Windows) + axe-core 4.14 (depoya eklenmedi) ve DevTools protokolüyle yazılan geçici ölçüm betikleri. 13 rota + 13 etkileşim durumu (çevrilmiş kart, cevaplanmış test, mülakat adımları, arama sonucu, diyaloglar, menü, güncelleme çubuğu); açık/koyu, 1280 ve 375 px.

## Sonuç

| Ölçüt | Bulunan | Durum |
|---|---|---|
| 1.3.1 / 4.1.2 Kart | Bütün kart tek düğmeydi; terim ve cevap ekran okuyucuya gitmiyordu | Düzeltildi: metin okunur, ayrı "Kartı çevir" düğmesi, cevap duyurulur |
| 1.4.3 Kontrast | Soluk metin, konu rengi üstü çipler ve saydam yazılar 3,6-4,4; koyu mobil menüde seçili öğe 1,1 | Düzeltildi; otomatik ölçümde kalan yok |
| 1.4.11 Metin dışı | Form alanı sınırı ve açık temada odak çerçevesi 3:1 altında | Düzeltildi (hesapla) |
| 1.4.10 Yeniden akış | 320 px'te #kartlar, #test, #ayarlar yatay taşıyordu | Düzeltildi; 320 ve 640 px'te taşma yok |
| 1.4.12 Metin aralığı | Aynı ekranlar ve mülakat kavram listesi taşıyordu | Düzeltildi |
| 2.1.1 / 2.4.7 / 2.4.11 Klavye | Sekme ile gezide odak görünür ve örtülmüyor; 320 px'te kart içi kod istisnaydı | Düzeltildi |
| 2.1.4 Tek tuş kısayolları | Kapatılamıyordu | Ayarlar'a kapatma seçeneği eklendi |
| 3.2.2 Girişte | Konu/deste seçince odak başlığa atlıyordu | Odak seçim kutusunda kalır |
| 4.1.3 Durum mesajları | Test sonucu, mülakat puanı, güncelleme bildirimi sonradan oluşan bölgelerdeydi | Kalıcı canlı bölgeler |
| 1.3.1 / 2.4.3 | Keşif haritasında iç içe etkileşim, "Pratik" menüsü yer imi ve odak sırası | Düzeltildi |
| 2.5.3 Etiket adı | "Başla/Devam et" görünen metni erişilebilir adda yoktu | Düzeltildi |
| 2.3.3 / hareket azaltma | `prefers-reduced-motion` altında çalışan animasyon yok | Sorun bulunmadı |
| 2.5.8 Hedef boyutu | axe `target-size` ihlali yok | Sorun bulunmadı |

## Doğrulanmayanlar: elle test edilecek
- NVDA veya JAWS (Windows), VoiceOver (iOS), TalkBack (Android): kart çevirme, test sonucu, mülakat puanı, süre doldu ve arama sayısı duyuruları; tekrar ya da kayıp duyuru var mı.
- Gerçek tarayıcıda %200 ve %400 yakınlaştırma, yalnız metin büyütme, telefonda ekran klavyesi açıkken mülakat.
- Firefox ve Safari'de klavye (özellikle kaydırılabilir kod blokları) ve Windows yüksek kontrast (forced colors).
- Mobilde zorluk yalnız çubuk simgesiyle görünüyor (1.4.1/1.4.11 gözle değerlendirilmeli).
- İlerleme çubuğu, ısı takvimi ve tur noktalarının düşük kontrastlı boş alanları: sayılar metinle de veriliyor, gözle onay gerekli.
- 3.1.2: İngilizce terimler `lang="en"` ile işaretli değil; telaffuz dinlenerek karar verilmeli.
- Kartlar ekranında yukarı/aşağı ok sayfayı kaydırmak yerine kartı çevirir; yakınlaştırmayla kullananlarda sorun olup olmadığı denenmeli.
