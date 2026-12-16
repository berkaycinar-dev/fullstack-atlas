// Tanıtım turu (3 adım) ve `?` kısayol yardımı. Sayfa içi diyalog: odak tuzağı, Esc ile kapanma,
// kapanınca odak açan öğeye döner, arka plan `inert`. İlk ziyarette bir kez kendiliğinden açılır.
import { BOX_DAYS, shouldAutoTour, markTourSeen } from './store.js';
import { getPath } from './data.js';
import { GRADE_WEAK, GRADE_GOOD } from './score.js';
import { esc } from './md.js';
import { isTyping } from './ui.js';
import { navigate, to } from './router.js';
import { keymapHTML } from './settings.js';

const START_PATH = 'web-temelleri';
const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function boxRow() {
  return `<ol class="tour-boxes" aria-label="Kutular ve tekrar aralığı">${BOX_DAYS.slice(1).map((d, i) =>
    `<li style="--b:var(--box-${i + 1})"><b>Kutu ${i + 1}</b><span>${d} gün</span></li>`).join('')}</ol>`;
}

const STEPS = [
  {
    title: 'Kartlar raf gibi yükselir',
    body: () => `<p>Her terim bir kart. Kartı çevirip cevabı kontrol eder, <strong>Bilmiyordum</strong>, <strong>Zorlandım</strong> ya da <strong>Biliyordum</strong> dersin.</p>
      ${boxRow()}
      <p>Biliyordum dersen kart bir üst kutuya çıkar ve daha geç gelir. Bilmiyordum dersen 1. kutuya döner. Bu yöntemin adı Leitner: unutmaya yakın olanı sık, iyi bildiğini seyrek tekrar edersin.</p>`,
  },
  {
    title: 'Rotalar sana sıra verir',
    body: () => `<p>Rota, bir hedef için sıralanmış terim listesidir. Terimleri sırayla okur, anladığında <strong>öğrendim</strong> diye işaretlersin; rota sayfasındaki ilerleme çubuğu dolar.</p>
      <p>Nereden başlayacağını bilmiyorsan bir rota seç; konular sayfası ise her şeye serbest göz atmak içindir.</p>`,
  },
  {
    title: 'Mülakat cevabın puanlanır',
    body: () => `<p>Mülakat modunda soruyu kendi cümlelerinle yanıtlarsın. Uygulama, terimin anahtar kavramlarından kaçını andığına bakar.</p>
      <ul class="tour-grades">
        <li><b>İyi</b> kapsama %${GRADE_GOOD} ve üstü</li>
        <li><b>İdare eder</b> %${GRADE_WEAK} ile %${GRADE_GOOD} arası</li>
        <li><b>Zayıf</b> %${GRADE_WEAK} altı</li>
      </ul>
      <p>Puan kelime eşleştirmesidir, anlamı anlamaz; haksız bulursan puanı kendin değiştirebilirsin.</p>`,
  },
];

let open = null; // { root, restore, hidden, onKey }

function setBackgroundInert(root, on) {
  const changed = [];
  if (on) {
    for (const el of Array.from(document.body.children)) {
      if (el === root || el.id === 'toast' || el.tagName === 'SCRIPT' || el.hasAttribute('inert')) continue;
      el.setAttribute('inert', ''); changed.push(el);
    }
  }
  return changed;
}

function focusables(dlg) { return Array.from(dlg.querySelectorAll(FOCUSABLE)).filter((el) => !el.hidden && el.offsetParent !== null); }

function mount(render, opener) {
  if (open) closeDialog({ restore: false });
  const root = document.createElement('div');
  root.className = 'tour';
  root.innerHTML = '<div class="tour-dialog" role="dialog" aria-modal="true" aria-labelledby="tourTitle" tabindex="-1"></div>';
  const dlg = root.firstElementChild;
  document.body.appendChild(root);
  document.body.classList.add('has-dialog');
  const hidden = setBackgroundInert(root, true);

  const onKey = (e) => {
    // Diyalog açıkken tuşlar sayfanın kısayollarına (kart, test, arama) ulaşmasın.
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); closeDialog({ done: true }); return; }
    if (e.key !== 'Tab') return;
    const f = focusables(dlg);
    if (!f.length) { e.preventDefault(); dlg.focus(); return; }
    const first = f[0]; const last = f[f.length - 1];
    const a = document.activeElement;
    if (!dlg.contains(a)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && (a === first || a === dlg || a.id === 'tourTitle')) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', stop, true);
  root.addEventListener('click', (e) => { if (e.target === root) closeDialog({ done: true }); });

  open = { root, dlg, opener, hidden, onKey };
  render(dlg);
  return dlg;
}
function stop(e) { if (open) e.stopPropagation(); }

function closeDialog({ restore = true, done = false } = {}) {
  if (!open) return;
  const { root, opener, hidden, onKey, kind } = open;
  window.removeEventListener('keydown', onKey, true);
  window.removeEventListener('keyup', stop, true);
  hidden.forEach((el) => el.removeAttribute('inert'));
  root.remove();
  document.body.classList.remove('has-dialog');
  open = null;
  if (done && kind === 'tour') markTourSeen();
  if (restore) {
    const target = opener && opener.isConnected ? opener : document.getElementById('main');
    if (target) target.focus({ preventScroll: true });
  }
}

function renderStep(dlg, i) {
  const s = STEPS[i];
  const last = i === STEPS.length - 1;
  const hasPath = Boolean(getPath(START_PATH));
  dlg.innerHTML = `
    <div class="tour-top">
      <p class="tour-step" aria-live="polite">Adım ${i + 1} / ${STEPS.length}</p>
      <button type="button" class="btn btn-quiet" data-tour="skip">${last ? 'Kapat' : 'Turu atla'}</button>
    </div>
    <div class="tour-dots" aria-hidden="true">${STEPS.map((_, n) => `<i${n === i ? ' class="on"' : ''}></i>`).join('')}</div>
    <h2 id="tourTitle" tabindex="-1">${esc(s.title)}</h2>
    <div class="tour-body">${s.body()}</div>
    <div class="tour-nav">
      ${i > 0 ? '<button type="button" class="btn" data-tour="back">Geri</button>' : ''}
      ${last
    ? `${hasPath ? '<button type="button" class="btn btn-primary" data-tour="start">Web Temelleri rotasıyla başla</button>' : ''}`
    : '<button type="button" class="btn btn-primary" data-tour="next">İleri</button>'}
    </div>`;
  dlg.dataset.step = String(i);
  dlg.querySelector('#tourTitle').focus({ preventScroll: true });
}

/** Turu açar. opener: kapanınca odağın döneceği öğe. */
export function startTour(opener = document.activeElement) {
  const dlg = mount((d) => renderStep(d, 0), opener);
  open.kind = 'tour';
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tour]');
    if (!b) return;
    const i = Number(dlg.dataset.step);
    const act = b.dataset.tour;
    if (act === 'next') renderStep(dlg, Math.min(i + 1, STEPS.length - 1));
    else if (act === 'back') renderStep(dlg, Math.max(i - 1, 0));
    else if (act === 'skip') closeDialog({ done: true });
    else if (act === 'start') {
      closeDialog({ restore: false, done: true });
      navigate(to.path(START_PATH)); // rota değişince sayfa başlığına odak gider
    }
  });
}

/** `?` ile kısayol yardımı (Ayarlar'daki listeyle aynı). */
export function showShortcuts(opener = document.activeElement) {
  const dlg = mount((d) => {
    d.innerHTML = `
      <div class="tour-top">
        <p class="tour-step">Yardım</p>
        <button type="button" class="btn btn-quiet" data-tour="skip">Kapat</button>
      </div>
      <h2 id="tourTitle" tabindex="-1">Klavye kısayolları</h2>
      <p class="hint">Masaüstünde çalışır; yazı alanındayken devre dışıdır.</p>
      <div class="keymap tour-keys">${keymapHTML()}</div>`;
    d.querySelector('#tourTitle').focus({ preventScroll: true });
  }, opener);
  open.kind = 'help';
  dlg.addEventListener('click', (e) => { if (e.target.closest('[data-tour="skip"]')) closeDialog({}); });
}

export function initTour() {
  window.addEventListener('atlas:tour', (e) => startTour((e.detail && e.detail.trigger) || document.activeElement));
  document.addEventListener('keydown', (e) => {
    if (e.key === '?' && !open && !isTyping(e) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      showShortcuts(document.activeElement);
    }
  });
}

/** İlk ziyarette (kayıtlı ilerleme yok, bayrak yok) turu bir kez açar. */
export function maybeAutoTour() {
  if (shouldAutoTour()) startTour(null);
}
