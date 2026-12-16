// Ayarlar (/ayarlar): tema, isteğe bağlı hesap (account.js), veri yedeği (dışa/içe aktarma), ilerlemeyi sıfırlama,
// kısayol yardımı, hata kaydı, gizlilik.
import { getTheme, setTheme, exportJSON, parseBackup, previewImport, importData, resetAll, learnedCount, SCHEMA_VERSION, MAX_BACKUP_BYTES } from './store.js';
import { esc } from './md.js';
import { toast, charKeysOff, KEYS_OFF } from './ui.js';
import { getErrors, clearErrors, errorsText } from './errors.js';
import { accountSection, mountAccount } from './account.js';

const THEME_EVENT = 'atlas:theme';
export { THEME_EVENT };

const themeNow = () => getTheme() || 'light';

// ---------- Uygulamayı yükle (PWA) ----------
// beforeinstallprompt sayfa yüklenirken tetiklenir; Ayarlar daha geç açılır, bu yüzden olay app.js'ten erken yakalanıp burada saklanır.
export const INSTALL_EVENT = 'atlas:install';
let deferredPrompt = null;
let installed = false;
const isStandalone = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function initInstall() {
  installed = isStandalone();
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    window.dispatchEvent(new Event(INSTALL_EVENT));
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferredPrompt = null;
    window.dispatchEvent(new Event(INSTALL_EVENT));
  });
}

export const canInstall = () => !!deferredPrompt && !installed && !isStandalone();

/** Tarayıcının yükleme penceresini açar. Olay tek kullanımlıktır: sonuçtan bağımsız olarak öneri kapanır. */
export function promptInstall() {
  const ev = deferredPrompt;
  if (!ev) return;
  deferredPrompt = null;
  ev.prompt();
  Promise.resolve(ev.userChoice).then((c) => {
    if (c && c.outcome === 'accepted') { installed = true; toast('Uygulama yükleniyor'); }
    else toast('Yükleme iptal edildi. İstersen daha sonra tekrar dene.');
  }).catch(() => null).then(() => window.dispatchEvent(new Event(INSTALL_EVENT)));
}

function installState() {
  if (installed || isStandalone()) return 'installed';
  if (deferredPrompt) return 'prompt';
  if (isIOS()) return 'ios';
  return 'manual';
}

function installBody() {
  const st = installState();
  if (st === 'installed') return '<p class="install-status" role="status"><strong>Uygulama yüklü.</strong> Ana ekrandan ya da uygulama listesinden açabilirsin.</p>';
  if (st === 'prompt') return '<div class="set-row"><button type="button" class="btn btn-primary" id="installBtn">Uygulamayı yükle</button></div>';
  if (st === 'ios') return '<p class="install-steps"><strong>iPhone / iPad:</strong> Safari\'de <strong>Paylaş</strong> düğmesine dokun, sonra <strong>Ana Ekrana Ekle</strong>\'yi seç.</p>';
  return '<p class="install-steps">Tarayıcı menüsünden <strong>"Uygulamayı yükle"</strong> ya da <strong>"Ana ekrana ekle"</strong> seçeneğini kullan.</p>';
}

function themeButtons() {
  return [['light', 'Açık'], ['dark', 'Koyu']].map(([v, label]) =>
    `<button type="button" class="seg-btn" data-theme-set="${v}" aria-pressed="${themeNow() === v}">${label}</button>`).join('');
}

const KEYS = [
  ['Her yerde', [['/', 'Aramaya git'], ['?', 'Kısayol yardımını aç'], ['Esc', 'Açık menüyü ya da arama kutusunu kapat']]],
  ['Kartlar', [['Boşluk', 'Kartı çevir'], ['1', 'Bilmiyordum'], ['2', 'Zorlandım'], ['3', 'Biliyordum'], ['←', 'Önceki kart'], ['→', 'Kartı atla']]],
  ['Test', [['1 - 4', 'Şık seç'], ['→', 'Sonraki soru']]],
  ['Mülakat', [['Ctrl + Enter', 'Cevabı göster'], ['N', 'Sonraki soru']]],
  ['Arama', [['↑ ↓', 'Sonuçlar arasında gez'], ['Enter', 'İlk sonucu aç']]],
];
export const keymapHTML = () => KEYS.map(([group, rows]) => `<section aria-label="${esc(group)}"><h3>${esc(group)}</h3><dl>${rows.map(([k, d]) => `<div><dt>${kbdList(k)}</dt><dd>${esc(d)}</dd></div>`).join('')}</dl></section>`).join('');
const kbdList = (keys) => keys.split(' + ').map((k) => `<kbd>${esc(k)}</kbd>`).join(' + ');

function fmtTime(t) {
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function errorListHTML(list) {
  if (!list.length) return '<p class="err-empty">Kayıtlı hata yok. Bir şey ters giderse son 20 hata burada görünür.</p>';
  return `<ol class="err-list">${list.slice().reverse().map((e) => `<li><time datetime="${new Date(e.at).toISOString()}">${esc(fmtTime(e.at))}</time> <span class="err-route">${esc(e.route || '/')}</span><span class="err-msg">${esc(e.message)}</span>${e.source ? `<span class="err-src">${esc(e.source)}</span>` : ''}</li>`).join('')}</ol>`;
}

export function settingsView() {
  const learned = learnedCount();
  return `<section class="settings" aria-labelledby="pageTitle">
    <header class="page-head">
      <p class="crumb"><a href="/">← Bugün</a></p>
      <h1 id="pageTitle" tabindex="-1">Ayarlar</h1>
      <p class="lede">Tema, yedek ve sıfırlama. Giriş yapmadıkça her şey yalnızca bu tarayıcıda saklanır.</p>
    </header>

    ${accountSection()}

    <div class="set-card card">
      <h2>Tema</h2>
      <p class="hint">Seçimin bu tarayıcıda kalır. Varsayılan açık temadır.</p>
      <div class="seg" role="group" aria-label="Tema" id="themeSeg">${themeButtons()}</div>
    </div>

    <div class="set-card card">
      <h2>Uygulamayı yükle</h2>
      <p class="hint">Çevrimdışı çalışır ve ana ekrandan tek dokunuşla açılır.</p>
      <div id="installBox" aria-live="polite">${installBody()}</div>
    </div>

    <div class="set-card card">
      <h2>Veri yedeği</h2>
      <p class="hint">İlerleme (öğrendiklerin, kart kutuları, mülakat geçmişi, günlük etkinlik, proje aşamaları) tarayıcı verisiyle birlikte silinebilir. Yedeği indirip saklarsan başka cihaza da taşıyabilirsin. Dosya biçimi: sürüm ${SCHEMA_VERSION}.</p>
      <div class="set-row">
        <button type="button" class="btn btn-primary" id="exportBtn">Yedeği indir (JSON)</button>
      </div>
      <hr class="set-sep">
      <h3>Yedekten yükle</h3>
      <div class="set-row">
        <label class="file-pick" for="importFile">
          <span class="file-label">Yedek dosyası</span>
          <input type="file" id="importFile" accept="application/json,.json">
        </label>
      </div>
      <fieldset class="mode">
        <legend>Mevcut verinle nasıl birleşsin?</legend>
        <label class="radio"><input type="radio" name="importMode" value="merge" checked><span><strong>Birleştir</strong> (önerilen): yedekteki kayıtlar eklenir, ikisinde de olan kartta en son çalışılan kalır; bu cihazda sonradan kaldırdığın işaretler kaldırılmış kalır.</span></label>
        <label class="radio"><input type="radio" name="importMode" value="replace"><span><strong>Üzerine yaz</strong>: şimdiki ilerlemen silinir, yalnızca dosyadaki kalır.</span></label>
      </fieldset>
      <div class="set-row">
        <button type="button" class="btn" id="importBtn" disabled aria-expanded="false" aria-controls="importConfirm">İçe aktar</button>
      </div>
      <div class="confirm import-confirm" id="importConfirm" role="alertdialog" aria-labelledby="importAsk" aria-describedby="importSummary" hidden>
        <p id="importAsk"><strong>İçe aktarılsın mı?</strong></p>
        <div id="importSummary"></div>
        <div class="set-row">
          <button type="button" class="btn btn-primary" id="importYes">Evet, uygula</button>
          <button type="button" class="btn" id="importNo">Vazgeç</button>
        </div>
      </div>
      <p class="set-msg" id="importMsg" role="status" aria-live="polite"></p>
    </div>

    <div class="set-card card set-danger">
      <h2>İlerlemeyi sıfırla</h2>
      <p class="hint">Şu an ${learned} terim öğrenildi olarak işaretli. Sıfırlama bütün işaretleri, kart kutularını, mülakat geçmişini, proje aşamalarını ve seriyi siler; geri alınamaz. Tema ayarı korunur.</p>
      <div class="set-row">
        <button type="button" class="btn btn-danger" id="resetBtn" aria-expanded="false" aria-controls="resetConfirm">İlerlemeyi sıfırla…</button>
      </div>
      <div class="confirm" id="resetConfirm" role="alertdialog" aria-labelledby="resetAsk" hidden>
        <p id="resetAsk"><strong>Emin misin?</strong> Bütün ilerleme kalıcı olarak silinecek. İstersen önce yedeği indir.</p>
        <div class="set-row">
          <button type="button" class="btn btn-danger btn-solid" id="resetYes">Evet, hepsini sil</button>
          <button type="button" class="btn" id="resetNo">Vazgeç</button>
        </div>
      </div>
    </div>

    <div class="set-card card">
      <h2>Klavye kısayolları</h2>
      <p class="hint">Masaüstünde çalışır; yazı alanındayken devre dışıdır.</p>
      <label class="radio"><input type="checkbox" id="charKeys"${charKeysOff() ? '' : ' checked'}><span>Tek tuş kısayolları açık (/, ?, 1–4, N)</span></label>
      <div class="keymap">
        ${keymapHTML()}
      </div>
    </div>

    <div class="set-card card">
      <h2>Hata kaydı</h2>
      <p class="hint">Sayfada bir hata olursa son 20 tanesi yalnızca bu tarayıcıda tutulur; hiçbir yere gönderilmez. Bir sorunu bildirirken "Kopyala" ile metni ekleyebilirsin.</p>
      <div id="errBox" aria-live="polite">${errorListHTML(getErrors())}</div>
      <div class="set-row">
        <button type="button" class="btn" id="errCopy">Kopyala</button>
        <button type="button" class="btn btn-danger" id="errClear">Temizle</button>
      </div>
    </div>

    <div class="set-card card">
      <h2>Tanıtım turu</h2>
      <p class="hint">Leitner kartları, rotalar ve mülakat puanlaması için 3 adımlık kısa turu yeniden açar.</p>
      <div class="set-row">
        <button type="button" class="btn" id="tourBtn">Turu yeniden göster</button>
        <a class="btn" href="/tanitim">Tanıtım sayfası</a>
      </div>
    </div>

    <div class="set-card card">
      <h2>Gizlilik</h2>
      <p class="hint">İlerlemen ve hata kaydın bu tarayıcıda durur; giriş yapmadıkça uygulama kodu onları göndermez. Giriş yaparsan yalnız ilerlemen hesabınla eşitlenmek üzere sunucuya gider. Yayındaki sitede Vercel Web Analytics sayfa görüntüleme verisi alır.</p>
      <p class="hint"><a href="/gizlilik">Gizlilik sayfasının tamamı</a></p>
    </div>
  </section>`;
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* yedek yol */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* yok say */ }
  ta.remove();
  return ok;
}

const UNCHANGED = 'Mevcut verin değiştirilmedi.';
const COUNT_LABELS = [['learned', 'Öğrenilen terim'], ['cards', 'Kart'], ['interview', 'Mülakat oturumu'], ['days', 'Etkinlik günü'], ['stages', 'Proje aşaması']];
const skippedText = ({ entries, fields }) => [
  entries ? `${entries} geçersiz ya da fazla kayıt alınmayacak.` : '',
  fields ? `${fields} tanınmayan alan yok sayılacak.` : '',
].filter(Boolean).join(' ');

function summaryHTML(p) {
  const rows = COUNT_LABELS.map(([k, label]) => `<li>${label}: dosyada ${p.counts[k]}, şimdi ${p.current[k]}, sonra ${p.after[k]}</li>`).join('');
  const note = p.mode === 'replace'
    ? '<p><strong>Üzerine yaz:</strong> şimdiki ilerlemen silinir, geri alınamaz. İstersen önce yedeği indir.</p>'
    : '<p><strong>Birleştir:</strong> mevcut ilerlemen korunur.</p>';
  const skipped = skippedText(p.skipped);
  return `${p.exportedAt === null ? '' : `<p>Yedek tarihi: ${esc(fmtTime(p.exportedAt))}</p>`}<ul>${rows}</ul>${skipped ? `<p>${esc(skipped)}</p>` : ''}${note}`;
}

export function mountSettings(root) {
  const $ = (id) => root.querySelector(`#${id}`);
  let text = null;
  let pick = 0; // art arda dosya seçilirse yalnızca sonuncusu geçerli

  const syncTheme = () => root.querySelectorAll('[data-theme-set]').forEach((b) => b.setAttribute('aria-pressed', String(themeNow() === b.dataset.themeSet)));
  const onTheme = () => syncTheme();
  window.addEventListener(THEME_EVENT, onTheme);

  const syncInstall = () => { const b = $('installBox'); if (b) b.innerHTML = installBody(); };
  window.addEventListener(INSTALL_EVENT, syncInstall);

  const msg = (t, bad = false) => { const m = $('importMsg'); m.textContent = t; m.classList.toggle('is-bad', bad); };

  const closeImport = () => { $('importConfirm').hidden = true; $('importBtn').setAttribute('aria-expanded', 'false'); };
  const clearImport = () => { closeImport(); text = null; $('importBtn').disabled = true; };
  const importMode = () => root.querySelector('input[name="importMode"]:checked').value;

  const onClick = (e) => {
    const t = e.target.closest('button');
    if (!t || !root.contains(t)) return;
    if (t.dataset.themeSet) {
      setTheme(t.dataset.themeSet === 'dark' ? 'dark' : null);
      window.dispatchEvent(new Event(THEME_EVENT));
    } else if (t.id === 'installBtn') {
      promptInstall();
    } else if (t.id === 'exportBtn') {
      const d = new Date();
      const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      download(`fullstack-atlas-yedek-${stamp}.json`, exportJSON());
      toast('Yedek indirildi');
    } else if (t.id === 'importBtn' && text !== null) {
      const p = previewImport(text, importMode());
      if (!p.ok) { msg(`${p.error} ${UNCHANGED}`, true); return; }
      $('importSummary').innerHTML = summaryHTML(p);
      $('importConfirm').hidden = false;
      t.setAttribute('aria-expanded', 'true');
      $('importNo').focus();
    } else if (t.id === 'importNo') {
      closeImport();
      msg(`İçe aktarma iptal edildi. ${UNCHANGED}`);
      $('importBtn').focus();
    } else if (t.id === 'importYes' && text !== null) {
      const mode = importMode();
      const res = importData(text, mode);
      if (!res.ok) { closeImport(); msg(`${res.error} ${UNCHANGED}`, true); $('importBtn').focus(); return; }
      const c = res.counts;
      msg(`${mode === 'merge' ? 'Birleştirildi' : 'Üzerine yazıldı'}: ${c.learned} öğrenilen terim, ${c.cards} kart, ${c.interview} mülakat oturumu, ${c.days} gün etkinliği, ${c.stages} proje aşaması.`);
      toast('Yedek yüklendi');
      clearImport(); $('importFile').value = '';
      $('importFile').focus();
      root.querySelector('.set-danger .hint').textContent = `Şu an ${learnedCount()} terim öğrenildi olarak işaretli. Sıfırlama bütün işaretleri, kart kutularını, mülakat geçmişini, proje aşamalarını ve seriyi siler; geri alınamaz. Tema ayarı korunur.`;
    } else if (t.id === 'errCopy') {
      copyText(errorsText()).then((ok) => toast(ok ? 'Hata kaydı kopyalandı' : 'Kopyalanamadı'));
    } else if (t.id === 'errClear') {
      clearErrors();
      toast('Hata kaydı temizlendi');
    } else if (t.id === 'tourBtn') {
      window.dispatchEvent(new CustomEvent('atlas:tour', { detail: { trigger: t } }));
    } else if (t.id === 'resetBtn') {
      closeImport();
      $('resetConfirm').hidden = false;
      t.setAttribute('aria-expanded', 'true');
      $('resetNo').focus();
    } else if (t.id === 'resetNo') {
      $('resetConfirm').hidden = true;
      $('resetBtn').setAttribute('aria-expanded', 'false');
      $('resetBtn').focus();
    } else if (t.id === 'resetYes') {
      resetAll();
      $('resetConfirm').hidden = true;
      $('resetBtn').setAttribute('aria-expanded', 'false');
      toast('İlerleme sıfırlandı');
      const h1 = root.querySelector('#pageTitle');
      root.querySelector('.set-danger .hint').textContent = 'İlerleme sıfırlandı. Şu an hiçbir terim öğrenildi olarak işaretli değil.';
      if (h1) h1.focus({ preventScroll: true });
    }
  };

  const onChange = async (e) => {
    if (e.target.id === 'charKeys') {
      try { if (e.target.checked) localStorage.removeItem(KEYS_OFF); else localStorage.setItem(KEYS_OFF, 'off'); } catch { /* özel mod */ }
      return;
    }
    if (e.target.name === 'importMode') { closeImport(); return; }
    if (e.target.id !== 'importFile') return;
    const mine = ++pick;
    clearImport();
    const f = e.target.files && e.target.files[0];
    if (!f) { msg(''); return; }
    if (f.size > MAX_BACKUP_BYTES) { msg(`Dosya çok büyük (en fazla 5 MB). ${UNCHANGED}`, true); return; }
    let raw;
    try { raw = await f.text(); } catch { if (mine === pick) msg(`Dosya okunamadı. ${UNCHANGED}`, true); return; }
    if (mine !== pick) return;
    const res = parseBackup(raw);
    if (!res.ok) { msg(`${res.error} ${UNCHANGED}`, true); return; }
    text = raw;
    $('importBtn').disabled = false;
    const c = res.counts;
    const skipped = skippedText(res.skipped);
    msg(`Dosya geçerli: ${c.learned} öğrenilen terim, ${c.cards} kart, ${c.interview} mülakat oturumu, ${c.days} gün, ${c.stages} proje aşaması. ${skipped ? `${skipped} ` : ''}Modu seçip "İçe aktar"a bas.`);
  };

  const onErrors = () => {
    const box = $('errBox');
    if (box) box.innerHTML = errorListHTML(getErrors());
  };
  window.addEventListener('atlas:errors', onErrors);

  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  const unmountAccount = mountAccount(root);
  return () => {
    unmountAccount();
    window.removeEventListener(THEME_EVENT, onTheme);
    window.removeEventListener('atlas:errors', onErrors);
    window.removeEventListener(INSTALL_EVENT, syncInstall);
    root.removeEventListener('click', onClick);
    root.removeEventListener('change', onChange);
  };
}
