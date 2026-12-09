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
| `questions` | object[] | 2-3 mülakat sorusu: `{ "q": "...", "a": "..." }`, cevap 2-4 cümle |
| `quiz` | object[] | Test modu soruları, terim başına 3 tane: `{ "q": "soru metni", "options": ["a","b","c","d"], "answer": 0, "why": "doğru cevabın kısa gerekçesi, 1-2 cümle" }`. `options` tam 4 benzersiz şık; `answer` doğru şıkkın indeksi (0-3), tek doğru. Şıklar aynı konudan, akla yatkın ve benzer uzunlukta olmalı (doğru şık uzunlukla ele vermesin); "hepsi" / "hiçbiri" şıkkı yok. Markdown inline (`**kalın**`, `` `kod` ``) kullanılabilir. Alan yoksa doğrulayıcı uyarır; uygulama o terim için `card` tabanlı yedek soru üretir |
| `related` | string[] | Katalogdaki başka terimlerin id'leri (2-5 tane, yalnız katalogda olanlar) |

## Yazım kuralları

- Dil Türkçe, tam ve doğru Türkçe karakterlerle (ç, ğ, ı, İ, ö, ş, ü). Teknik terimler orijinal kalır (ör. "request", "header"), ilk geçişte kısa Türkçe karşılığı verilebilir.
- Ton: sade, sıcak, öğretici; ama teknik doğruluktan taviz yok. Yanlış ya da uydurma bilgi yazma; emin olmadığın sayı yazma.
- Metinlerde Markdown kullanılabilir: `**kalın**`, `` `kod` ``, satır başında `- ` ile liste, paragraflar arasında boş satır (`\n\n`). Başlık (#) kullanma.
- JSON geçerli olmalı: string içindeki çift tırnak `\"`, satır sonu `\n`.
- Emoji yok. "Harika!", "Hadi başlayalım" gibi dolgu cümleleri yok.
