// Gizlilik (/gizlilik): neyin nerede saklandığı. Metni değiştirirken koddaki anahtarlar ve bağlantı verilen
// Vercel belgeleriyle karşılaştır; doğrulanamayan iddia yazılmaz.

const ISSUES = 'https://github.com/berkaycinar-dev/fullstack-atlas/issues';
const DOC_PRIVACY = 'https://vercel.com/docs/analytics/privacy-policy';
const DOC_OVERVIEW = 'https://vercel.com/docs/analytics';
const DOC_PRICING = 'https://vercel.com/docs/analytics/limits-and-pricing';
const DOC_QUICKSTART = 'https://vercel.com/docs/analytics/quickstart';
const NOTICE = 'https://vercel.com/legal/privacy-notice';

const KEYS = [
  ['atlas.v1', 'İlerleme: “öğrendim” işaretleri, kart kutuları, mülakat geçmişi (terim, puan, zaman; yazdığın cevap metni değil), günlük etkinlik sayıları ve işaretlediğin proje aşamaları'],
  ['atlas.theme', 'Tema seçimi'],
  ['atlas.errors', 'Hata kaydı (aşağıda)'],
  ['atlas.intro', 'Tanıtım sayfasının görüldüğü bilgisi'],
  ['atlas.tour', 'Tanıtım turunun görüldüğü bilgisi'],
  ['atlas.keys', 'Tek tuş kısayollarını kapattıysan bu tercih'],
  ['atlas.install.off', 'Yükleme önerisini kapattıysan bu tercih'],
];

const card = (title, body) => `<div class="set-card card"><h2>${title}</h2>${body}</div>`;

export function privacyView() {
  return `<article class="settings privacy" aria-labelledby="pageTitle">
    <header class="page-head">
      <p class="crumb"><a href="/">← Bugün</a></p>
      <h1 id="pageTitle" tabindex="-1">Gizlilik</h1>
      <p class="lede">Bu sayfa, neyin bu tarayıcıda kaldığını ve neyin Vercel’e gittiğini anlatır.</p>
    </header>

    ${card('Bu tarayıcıda saklananlar', `
      <p>Uygulama hesap istemez. Aşağıdaki kayıtlar tarayıcının yerel depolamasında (localStorage) durur; uygulama kodu bunları bir sunucuya göndermez.</p>
      <dl class="privacy-keys">${KEYS.map(([k, d]) => `<div><dt><code>${k}</code></dt><dd>${d}</dd></div>`).join('')}</dl>
      <p>Ayrıca çevrimdışı çalışma için service worker, uygulama dosyalarını ve konu içeriklerini tarayıcı önbelleğine (<code>atlas-shell-…</code>, <code>atlas-content-…</code>) koyar. İlerlemen bu önbelleğe yazılmaz.</p>
      <p>Bu kayıtlar için uygulamanın belirlediği bir son kullanma tarihi yok: sen silene ya da tarayıcı temizleyene kadar kalır. Hata kaydı en fazla son 20 girdiyi, mülakat geçmişi son 50 oturumu, günlük etkinlik son 400 günü tutar.</p>`)}

    ${card('Hata kaydı', `
      <p>Sayfada yakalanan hatalar için mesaj, kaynak dosya yolu ve satırı, o anki sayfanın yolu (ör. <code>/terim/dns</code>; sorgu kısmı olmadan) ve zaman yazılır. Kayıt yalnızca bu tarayıcıdadır; uygulama kodu onu hiçbir yere göndermez ve Vercel Web Analytics’ten ayrıdır.</p>`)}

    ${card('Vercel Web Analytics', `
      <p>Analitik betiği yalnızca <code>fullstack-atlas.vercel.app</code> adresinde yüklenir. Bu adreste sayfa görüntüleme verisi Vercel’e gider; ölçümler projenin Vercel panosunda görülür.</p>
      <p><a href="${DOC_PRIVACY}">Vercel’in gizlilik belgesine</a> göre her veri noktasında şunlar saklanabilir: zaman, sayfa adresi (URL ve dinamik yol), yönlendiren sayfa, süzülmüş sorgu parametreleri, konum (ülke, bölge, şehir), işletim sistemi, tarayıcı, cihaz türü ve betik sürümü. Aynı belge, kayıtların anonim olduğunu ve bir kişiyle ya da IP adresiyle ilişkilendirilmediğini belirtir.</p>
      <p>Sayfalar artık adresin yolunda durur (ör. <code>/konular</code>, <code>/terim/dns</code>). Bu yüzden Vercel’e giden sayfa adresi, açılan sayfanın hangi konu, terim ya da rota olduğunu gösterebilir. Gizlilik belgesi sayfa geçişlerinin de otomatik ölçüldüğünü yazar; <a href="${DOC_QUICKSTART}">kurulum belgesi</a> ise bu sitenin kullandığı düz HTML kurulumunda yönlendirme desteği olmadığını söyler. Uygulama içindeki her geçişin ayrı bir görüntüleme olarak gidip gitmediği belgelerden kesinleşmiyor. İlerlemen, cevapların ve öğrendiğin terimler bu adrese yazılmaz.</p>
      <p><a href="${DOC_OVERVIEW}">Web Analytics belgesine</a> göre çerez kullanılmaz; ziyaretçi, gelen istekten üretilen bir özetle (hash) ayırt edilir. Bu özet tek gün geçerlidir ve ziyaretçi farklı günler ya da farklı siteler arasında izlenemez.</p>
      <p>Ölçümlerin ne kadar süre görüntülenebildiği Vercel planına bağlıdır. <a href="${DOC_PRICING}">Fiyatlandırma belgesine</a> göre bu süre saklanacağı garanti edilen süredir; Vercel veriyi daha uzun tutabilir.</p>
      <p>Uygulamada analitiği kapatan bir ayar yoktur. Uygulamanın çalışması bu betiğe bağlı değildir.</p>`)}

    ${card('Barındırma', `
      <p>Yayındaki site Vercel’de barındırılır. <a href="${NOTICE}">Vercel Gizlilik Bildirimi</a>, müşterilerinin sitelerine gelen ve giden trafik hakkında ziyaretçinin IP adresi gibi bilgiler topladığını belirtir. Bunun kapsamı ve saklanması için bildirime bak.</p>`)}

    ${card('Dışa aktar ve sil', `
      <ul>
        <li><strong>Dışa aktar:</strong> <a href="/ayarlar">Ayarlar</a> → “Yedeği indir (JSON)”. Yedekte yalnızca ilerleme (<code>atlas.v1</code>) vardır; tema, hata kaydı ve diğer tercihler yoktur.</li>
        <li><strong>İlerlemeyi sil:</strong> <a href="/ayarlar">Ayarlar</a> → “İlerlemeyi sıfırla”. Tema, hata kaydı, diğer tercihler ve önbellek kalır.</li>
        <li><strong>Hata kaydını sil:</strong> <a href="/ayarlar">Ayarlar</a> → “Hata kaydı” → “Temizle”.</li>
        <li><strong>Hepsini sil:</strong> tarayıcının ayarlarından bu sitenin verilerini temizle.</li>
      </ul>
      <p>Bu seçenekler bu tarayıcıdaki veriler içindir; Vercel’e gitmiş ölçümleri silmez.</p>`)}

    ${card('İletişim', `
      <p>Soru ve bildirimler için <a href="${ISSUES}">GitHub Issues</a>. Buradaki kayıtlar <strong>herkese açıktır</strong>: kişisel veri yazma. Hata kaydını eklemeden önce içeriğini kontrol et.</p>`)}
  </article>`;
}
