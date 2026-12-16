# İçerik şeması

Her kategori tek dosya: `content/<kategori-id>.json`. Dosya bir JSON nesnesi:

```json
{
  "category": "web-temelleri",
  "title": "Web temelleri",
  "terms": [ { ...terim... } ]
}
```

## Terim nesnesi

| Alan | Tür | Ne |
|---|---|---|
| `id` | string | kebab-case, katalogdaki id ile birebir aynı |
| `term` | string | Terimin adı (ör. "HTTP") |
| `aka` | string[] | Diğer adları, açılımı (ör. ["HyperText Transfer Protocol"]); yoksa [] |
| `level` | "temel" \| "orta" \| "ileri" | Zorluk |
| `card` | string | Flash kartın arka yüzü: 1-2 cümle, en fazla 220 karakter, ezberlenebilir tanım |
| `analogy` | string | Günlük hayattan tek benzetme, 1-3 cümle |
| `explain` | string | Basit anlatım: 2-4 kısa paragraf, sade Türkçe, yeni başlayan anlasın |
| `technical` | string[] | Teknik detay maddeleri (5-9 madde): nasıl çalışır, önemli kavramlar, sınırlar, sık hatalar, sayılar/port/durum kodları gibi somut bilgiler |
| `example` | object \| null | `{ "lang": "js", "code": "...", "note": "kodun ne gösterdiği, tek cümle" }`; kod en fazla 25 satır, çalışır ve doğru olmalı |
| `interview` | string | "Mülakatta böyle anlatırdım" bölümü: birinci tekil şahısla, 4-7 cümlelik akıcı bir cevap; tanım → nasıl çalışır → neden önemli → bir artı/eksi ya da gerçek kullanım |
| `keyPoints` | object[] | Mülakat modunun otomatik puanlaması için anahtar kavramlar, 4-6 madde: `{ "label": "Önbellek", "match": ["önbellek", "cache", "caching"] }`. `label` sonuç ekranında gösterilen kısa etiket. `match` kavramın eşanlamlı ve varyantları (TR ve EN karşılık, kısaltma); en az bir, boş varyant yok. Varyantlardan biri cevapta geçiyorsa madde karşılanmış sayılır. Kavramlar terimin `interview` ve `technical` metninden çıkarılır, terime özel olur; terim adının kendisi madde olmaz. Terimin kendi `interview` metni yapıştırılınca kapsama %75 ve üstü ("iyi") çıkmalı: `node scripts/test-score.mjs` bunu tüm terimlerde denetler |
| `questions` | object[] | 2-3 mülakat sorusu: `{ "q": "...", "a": "..." }`, cevap 2-4 cümle |
| `quiz` | object[] | Test modu soruları, terim başına 3 tane: `{ "q": "soru metni", "options": ["a","b","c","d"], "answer": 0, "why": "doğru cevabın kısa gerekçesi, 1-2 cümle" }`. `options` tam 4 benzersiz şık; `answer` doğru şıkkın indeksi (0-3), tek doğru. Şıklar aynı konudan, akla yatkın ve benzer uzunlukta olmalı (doğru şık uzunlukla ele vermesin); "hepsi" / "hiçbiri" şıkkı yok. Markdown inline (`**kalın**`, `` `kod` ``) kullanılabilir. Alan yoksa doğrulayıcı uyarır; uygulama o terim için `card` tabanlı yedek soru üretir |
| `related` | string[] | Katalogdaki başka terimlerin id'leri (2-5 tane, yalnız katalogda olanlar) |
| `sources` | object[] (isteğe bağlı) | Resmi kaynak linkleri: `{ "title": "RFC 9110: HTTP Semantics", "url": "https://..." }`. Yalnız birincil/resmi kaynak (RFC, W3C/WHATWG, MDN, resmi proje belgesi). Yalnız `https`. Her URL eklenmeden önce istenip 200 döndüğü ve sayfanın terimle ilgili olduğu kontrol edilir; tahmin URL yazılmaz. Kaynak yoksa alan hiç yazılmaz |
| `reviewed` | string (`sources` varsa zorunlu) | `"YYYY-MM-DD"`: kaynak linklerinin doğrulandığı gün. Terim metninin denetlendiği anlamına gelmez; `sources` yoksa yazılmaz |

## keyPoints eşleştirme kuralları

`assets/js/score.js` cevabı ve varyantları aynı biçimde normalize eder: tr-TR küçük harf, ç/ğ/ı/ö/ş/ü ASCII'ye indirilir, noktalama silinir. Varyantı çekimsiz kök olarak yaz; ekler tolere edilir ("önbellek" -> "önbelleğe", "önbellekler"; k/p/t sonu yumuşaması dahil). Çok kelimeli varyant bitişik kelimeler olarak aranır. Tolerans: a/e ile biten 5+ harfli kökte şimdiki zaman daralması ("sakla" -> "saklıyor"; -ma/-me ile bitenlerde olumsuzla karışacağı için yok), sondaki "et" yardımcı fiilinin çekimleri ("kontrol et" -> "kontrol ediyor"), listeli ünlü düşmeleri ("metin" -> "metni"), 8+ karakterli ifadede bitişik/ayrı yazım ("veri tabanı" ~ "veritabanı") ve `score.js` içindeki `SYNONYMS` grupları (bu çiftleri varyantlara ayrıca yazmak gerekmez). Olumsuzluk eki alan kelime eşleşmez ("durum" varyantı "durumsuz"u, "state" varyantı "stateless"ı tutmaz); olumsuz hâl kavramın parçasıysa varyanta yaz. 4 karakterden kısa varyantlar (kısaltmalar) sıkı eşleşir (en çok 3 ek karakter, 2 karakter ve altı tam eşleşme); "ip", "dom" gibi genel kökler yanlış pozitif verir, kullanma. Eşikler: kapsama %40'ın altı zayıf, %40-74 idare eder, %75 ve üstü iyi; 8 kelimeden kısa cevapta kapsama kelime sayısı oranında düşer.

## Yazım kuralları

- Dil Türkçe, tam ve doğru Türkçe karakterlerle (ç, ğ, ı, İ, ö, ş, ü). Teknik terimler orijinal kalır (ör. "request", "header"), ilk geçişte kısa Türkçe karşılığı verilebilir.
- Ton: sade, sıcak, öğretici; ama teknik doğruluktan taviz yok. Yanlış ya da uydurma bilgi yazma; emin olmadığın sayı yazma.
- Metinlerde Markdown kullanılabilir: `**kalın**`, `` `kod` ``, satır başında `- ` ile liste, paragraflar arasında boş satır (`\n\n`). Başlık (#) kullanma.
- JSON geçerli olmalı: string içindeki çift tırnak `\"`, satır sonu `\n`.
- Emoji yok. "Harika!", "Hadi başlayalım" gibi dolgu cümleleri yok.

## Mini projeler (`content/projects.json`)

`projects` dizisi; her projede:

| Alan | Ne |
|---|---|
| `id` | kebab-case; örnek dosyalar `content/projects/<id>/` altında |
| `title`, `summary`, `goal` | ad, kart/başlık metni, hedef |
| `path` | bağlı rota id'si (`paths.json`) |
| `level` | "temel" \| "orta" \| "ileri" |
| `prereq` | önerilen terim id'leri; hepsi o rotanın adımlarından. Kilit değildir |
| `run` | öğrencinin çalışma talimatı |
| `stages` | `{ id, title, text }`; `id` kullanıcının işaretiyle saklandığı için yayımlandıktan sonra değiştirilmez |
| `checks` | kabul ölçütleri (düz cümleler; elle denetlenenler belirtilir) |
| `files` | `{ name, role: "test" \| "solution", lang }`; klasördeki her dosya listede olur, `test.mjs` zorunlu |
| `notes` | örnek çözümün gerekçesi |

Örnek çözümler yalnız Node yerleşikleriyle yazılır ve `node scripts/test-projects.mjs` ile çalıştırılır.
