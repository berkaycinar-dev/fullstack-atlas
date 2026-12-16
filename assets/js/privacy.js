// Gizlilik (/gizlilik): neyin nerede saklandığı. Metni değiştirirken koddaki anahtarlar ve bağlantı verilen
// Vercel belgeleriyle karşılaştır; doğrulanamayan iddia yazılmaz.

const ISSUES = 'https://github.com/berkaycinar-dev/fullstack-atlas/issues';
const DOC_PRIVACY = 'https://vercel.com/docs/analytics/privacy-policy';
const DOC_OVERVIEW = 'https://vercel.com/docs/analytics';
const DOC_PRICING = 'https://vercel.com/docs/analytics/limits-and-pricing';
const DOC_QUICKSTART = 'https://vercel.com/docs/analytics/quickstart';
const NOTICE = 'https://vercel.com/legal/privacy-notice';

const KEYS = [
  ['atlas.v1', 'İlerleme: “öğrendim” işaretleri, kart kutuları, mülakat geçmişi (terim, puan, zaman; yazdığın cevap metni değil), günlük etkinlik sayıları (cihaz başına) ve işaretlediğin proje aşamaları'],
  ['atlas.device', 'Bu tarayıcı için üretilen rastgele bir kimlik (adın, hesabın ya da cihaz bilgisi değil). Günlük etkinlik sayıları bu kimlikle cihaz başına tutulur ki iki cihazda aynı gün çalışınca sayılar toplanabilsin. Kimlik bu yüzden ilerlemenin (ve yedeğin) içinde de görünür; sıfırlamada değişmez'],
  ['atlas.theme', 'Tema seçimi'],
  ['atlas.errors', 'Hata kaydı (aşağıda)'],
  ['atlas.intro', 'Tanıtım sayfasının görüldüğü bilgisi'],
  ['atlas.tour', 'Tanıtım turunun görüldüğü bilgisi'],
  ['atlas.keys', 'Tek tuş kısayollarını kapattıysan bu tercih'],
  ['atlas.install.off', 'Yükleme önerisini kapattıysan bu tercih'],
  ['atlas.account', 'Yalnız giriş yaptıysan: görünen adın, bağlı giriş yöntemleri ve son eşitleme zamanı (çevrimdışı açılışta göstermek için). Çıkışta silinir'],
];

const card = (title, body) => `<div class="set-card card"><h2>${title}</h2>${body}</div>`;

export function privacyView() {
  return `<article class="settings privacy" aria-labelledby="pageTitle">
    <header class="page-head">
      <p class="crumb"><a href="/">← Bugün</a></p>
      <h1 id="pageTitle" tabindex="-1">Gizlilik</h1>
      <p class="lede">Bu sayfa, neyin bu tarayıcıda kaldığını, isteğe bağlı hesapla neyin sunucuya gittiğini ve neyin Vercel’e gittiğini anlatır.</p>
    </header>

    ${card('Bu tarayıcıda saklananlar', `
      <p>Uygulama hesap istemez. Aşağıdaki kayıtlar tarayıcının yerel depolamasında (localStorage) durur. Giriş yapmazsan uygulama kodu bunları bir sunucuya göndermez; giriş yaparsan yalnız ilerleme (<code>atlas.v1</code>) gönderilir (aşağıda “Hesap ve senkron”).</p>
      <dl class="privacy-keys">${KEYS.map(([k, d]) => `<div><dt><code>${k}</code></dt><dd>${d}</dd></div>`).join('')}</dl>
      <p>Ayrıca çevrimdışı çalışma için service worker, uygulama dosyalarını ve konu içeriklerini tarayıcı önbelleğine (<code>atlas-shell-…</code>, <code>atlas-content-…</code>) koyar. İlerlemen bu önbelleğe yazılmaz.</p>
      <p>Bu kayıtlar için uygulamanın belirlediği bir son kullanma tarihi yok: sen silene ya da tarayıcı temizleyene kadar kalır. Hata kaydı en fazla son 20 girdiyi, mülakat geçmişi son 50 oturumu, günlük etkinlik son 400 günü tutar.</p>`)}

    ${card('Hesap ve senkron (isteğe bağlı)', `
      <p>Hesap özelliği açıksa <a href="/ayarlar">Ayarlar</a>’da GitHub ya da Google ile giriş yapabilirsin; parola yoktur. Giriş yapmazsan bu bölümdeki hiçbir şey olmaz. Özellik sitede kapalıysa Ayarlar’da giriş bölümü görünmez.</p>
      <p><strong>Sunucuda saklananlar</strong> (sitenin Vercel Functions arka ucu ve Neon’da barındırılan Postgres veritabanı):</p>
      <ul>
        <li><strong>Hesap:</strong> rastgele bir hesap numarası, görünen ad (GitHub kullanıcı adı ya da Google profilindeki ad) ve oluşturulma zamanı.</li>
        <li><strong>Giriş kimliği:</strong> sağlayıcının adı ve o sağlayıcıdaki kullanıcı numaran (GitHub kullanıcı no, Google <code>sub</code>). E-posta adresi istenmez ve saklanmaz; hesaplar e-postaya bakılarak birleştirilmez. İki yöntemi aynı hesaba ancak giriş yapmışken “bağla” ile sen eklersin.</li>
        <li><strong>İlerleme:</strong> <code>atlas.v1</code> içeriğinin birleştirilmiş kopyası (öğrendim işaretleri ve kaldırılma zamanları, kart kutuları, mülakat geçmişi: terim, puan, zaman; yazdığın cevap metni değil; günlük etkinlik sayıları ve bunların hangi rastgele cihaz kimliğinden geldiği, proje aşamaları, son sıfırlama zamanı).</li>
        <li><strong>Oturum:</strong> oturum belirtecinin özeti (SHA-256), açılış ve bitiş zamanı. Belirtecin kendisi yalnız tarayıcındaki çerezde durur.</li>
        <li><strong>Giriş sırasında:</strong> tek kullanımlık doğrulama kaydı (state özeti ve PKCE doğrulayıcısı) en fazla 10 dakika; giriş bitince silinir.</li>
        <li><strong>Hız sınırı:</strong> kötüye kullanımı sınırlamak için kısa süreli istek sayaçları. Girişte IP adresinin, senkron ve hesap silmede hesap numarasının SHA-256 özeti ile istek sayısı tutulur (IP adresinin kendisi yazılmaz; yine de özet, olası adresler denenerek geri bulunabileceği için kişisel veri sayılmalıdır). Her sayaç kendi süresi (giriş 10 dakika, senkron 1 dakika, hesap silme 1 saat) bitince geçersiz olur ve sonraki bir istekte silinir. Sınır aşılırsa bir süre beklemen istenir.</li>
      </ul>
      <p>Sağlayıcının verdiği erişim belirteci yalnız kimliğini okumak için bir kez kullanılır, saklanmaz. Uygulama GitHub ya da Google hesabında hiçbir şeye erişmez (GitHub’da ek izin istenmez; Google’da yalnız <code>openid profile</code>).</p>
      <p><strong>Çerezler</strong> (yalnız giriş yapınca): <code>__Host-atlas_session</code> oturum çerezi (HttpOnly, Secure, SameSite=Lax, 30 gün; kullandıkça uzar) ve giriş sırasında <code>__Host-atlas_oauth</code> (10 dakika). İzleme ya da reklam çerezi yoktur.</p>
      <p><strong>Saklama ve silme:</strong> veriler hesabı silene kadar kalır. <a href="/ayarlar">Ayarlar</a> → “Hesabı sil” hesabı, bağlı kimlikleri, bütün oturumları ve sunucudaki ilerlemeyi hemen siler; bu cihazdaki ilerleme kalır. “Çıkış yap” yalnız bu tarayıcının oturumunu kapatır. Süresi geçen oturumlar ve giriş kayıtları sonraki girişlerde temizlenir.</p>`)}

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
        <li><strong>Hesabı sil</strong> (giriş yaptıysan): <a href="/ayarlar">Ayarlar</a> → “Hesap ve senkron” → “Hesabı sil”. Sunucudaki her şey silinir.</li>
      </ul>
      <p>Giriş yapmışken “İlerlemeyi sıfırla” ve “öğrendim” işaretini kaldırmak senkronla diğer cihazlarına da geçer. Bu seçenekler Vercel’e gitmiş ölçümleri silmez.</p>`)}

    ${card('İletişim', `
      <p>Soru ve bildirimler için <a href="${ISSUES}">GitHub Issues</a>. Buradaki kayıtlar <strong>herkese açıktır</strong>: kişisel veri yazma. Hata kaydını eklemeden önce içeriğini kontrol et.</p>`)}
  </article>`;
}
