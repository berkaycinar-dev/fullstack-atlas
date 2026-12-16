// Tanıtım sayfası (/tanitim): site ne, kimin için, nasıl çalışır. İlk ziyaretçi kök adrese gelince önce bunu görür.
import { atlas } from './data.js';
import { startTour } from './tour.js';
import { shouldAutoTour } from './store.js';
import { navigate, afterNextRoute, legacyPath, to } from './router.js';

const SEEN_KEY = 'atlas.intro';
const H = [150, 190, 128, 176, 205, 140, 168, 120, 198, 154, 182, 134, 172, 208, 146, 186];
const W = [58, 50, 66, 54, 62, 48, 70, 56, 52, 64, 60, 46, 68, 54, 62, 50];

function introSeen() { try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; } }
function markIntroSeen() { try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* özel mod */ } }

/** İlk ziyaretçi, kök adreste, tanıtımı daha önce görmediyse true. */
export function shouldShowIntro() {
  return location.pathname === '/' && !legacyPath(location.hash) && shouldAutoTour() && !introSeen();
}

function shelf(cats, y, from) {
  let x = 22;
  const out = [];
  cats.forEach((c, k) => {
    const i = from + k;
    const n = (c.index - 1) % 16 + 1;
    const w = W[i % 16]; const h = H[i % 16];
    const lean = i === from + 3 ? ` transform="rotate(7 ${x + w} ${y})"` : '';
    out.push(`<g${lean}><rect x="${x}" y="${y - h}" width="${w}" height="${h}" rx="4" fill="var(--c${n})"/>
      <rect x="${x}" y="${y - h + 16}" width="${w}" height="7" fill="var(--c${n}-on)" opacity="0.55"/>
      <rect x="${x + w / 2 - 5}" y="${y - h + 44}" width="10" height="${Math.round(h * 0.34)}" rx="3" fill="var(--c${n}-on)" opacity="0.4"/>
      <rect x="${x}" y="${y - 14}" width="${w}" height="5" fill="var(--c${n}-on)" opacity="0.4"/></g>`);
    x += w + (i === from + 3 ? 22 : 4);
  });
  return `${out.join('')}<rect x="6" y="${y}" width="628" height="14" rx="3" fill="var(--shelf)"/>`;
}

function sceneSVG() {
  const cats = atlas.categories;
  const half = Math.ceil(cats.length / 2);
  return `<svg class="intro-scene" viewBox="0 0 640 470" role="img" aria-label="${cats.length} konu rengiyle iki raf dolusu kitap sırtı">
    ${shelf(cats.slice(0, half), 220, 0)}${shelf(cats.slice(half), 440, half)}
  </svg>`;
}

export function introView() {
  const terms = atlas.order.length;
  const topics = atlas.categories.length;
  return `<article class="intro" aria-labelledby="pageTitle">
    <header class="intro-hero">
      <div class="intro-copy">
        <p class="intro-kicker">Full stack temelleri için Türkçe öğrenme atlası</p>
        <h1 id="pageTitle" tabindex="-1">${terms} terim, ${topics} konu: web&#8217;in temelinden deploy&#8217;a, hepsi kısa kartlarda.</h1>
        <p class="lede">Her terim bir benzetme, sade bir anlatım, teknik detay, kod örneği ve mülakat cevabıyla gelir. Okur, kartla tekrar eder, test edersin; hesap açmana gerek yok.</p>
        <div class="intro-cta">
          <button type="button" class="btn btn-primary btn-lg" data-intro="start">Başla</button>
          <a class="intro-more" href="/konular" data-intro="browse">Konulara göz at</a>
        </div>
      </div>
      <div class="intro-art">${sceneSVG()}</div>
    </header>

    <section class="intro-who" aria-labelledby="whoT">
      <h2 id="whoT">Kimin için</h2>
      <div class="intro-cols">
        <p><strong>Full stack öğrenenler.</strong> Frontend, backend, veritabanı ve deploy arasında hangi kavramın nerede durduğunu görmek isteyenler. Rotalar sana sıra verir; konular sayfası serbest gezinti içindir.</p>
        <p><strong>Mülakata hazırlananlar.</strong> Bildiğini kendi cümlelerinle anlatmayı denemek, eksik kavramları fark etmek ve tekrar zamanı gelen kartları kaçırmamak isteyenler.</p>
      </div>
    </section>

    <section class="intro-how" aria-labelledby="howT">
      <h2 id="howT">Nasıl çalışır</h2>
      <dl class="intro-list">
        <div style="--c:var(--c1);--c-on:var(--c1-on)"><dt>Flash kart ve aralıklı tekrar</dt><dd>Kartı çevirir, Bilmiyordum, Zorlandım ya da Biliyordum dersin. Leitner kutuları bildiğin kartı seyrek, unuttuğunu sık getirir.</dd></div>
        <div style="--c:var(--c7);--c-on:var(--c7-on)"><dt>Öğrenme rotaları</dt><dd>Bir hedef için sıralanmış terim listeleri. Öğrendim diye işaretledikçe ilerleme çubuğu dolar.</dd></div>
        <div style="--c:var(--c9);--c-on:var(--c9-on)"><dt>Test</dt><dd>Konuya göre kısa çoktan seçmeli sorular; her cevabın nedeni açıklanır.</dd></div>
        <div style="--c:var(--c10);--c-on:var(--c10-on)"><dt>Mülakat modu</dt><dd>Soruyu kendi cümlelerinle yanıtlarsın; cevabın terimin anahtar kavramlarını ne kadar kapsadığı otomatik puanlanır. Puan kelime eşleştirmesidir, haksız bulursan değiştirebilirsin.</dd></div>
        <div style="--c:var(--c13);--c-on:var(--c13-on)"><dt>Çevrimdışı ve uygulama olarak</dt><dd>Bir kez açtıktan sonra internetsiz çalışır; telefona ya da bilgisayara uygulama gibi yüklenebilir.</dd></div>
        <div style="--c:var(--c15);--c-on:var(--c15-on)"><dt>Veri yalnız bu cihazda</dt><dd>İlerlemen sunucuya gitmez, tarayıcında durur. Ayarlar&#8217;dan JSON yedeği indirip başka cihaza taşıyabilirsin.</dd></div>
      </dl>
    </section>

    <section class="intro-end" aria-labelledby="endT">
      <h2 id="endT">Hazırsan başla</h2>
      <p>Başla&#8217;ya basınca üç adımlık kısa tur açılır, arkasında Bugün sayfası seni bekler.</p>
      <div class="intro-cta">
        <button type="button" class="btn btn-primary btn-lg" data-intro="start">Başla</button>
        <a class="intro-more" href="/konular" data-intro="browse">Konulara göz at</a>
      </div>
    </section>
  </article>`;
}

export function mountIntro(root) {
  markIntroSeen();
  const onClick = (e) => {
    const b = e.target.closest('[data-intro="start"]');
    if (!b) return;
    // Rota değişince app.js sayfayı yeniden çizip başlığa odaklar; tur ondan sonra açılsın.
    afterNextRoute(() => startTour(null));
    navigate(to.home());
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}
