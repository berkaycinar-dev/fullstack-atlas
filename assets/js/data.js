// İçerik yükleme. Yol köke göre mutlaktır: /terim/x gibi iç içe adreslerde de aynı dosyalar okunur.

const CONTENT = '/content/';

/** @type {{categories: any[], terms: Map<string, any>, order: string[]}} */
export const atlas = { categories: [], terms: new Map(), order: [], paths: [], projects: [] };

async function getJSON(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

function isValidTerm(t) {
  return t && typeof t.id === 'string' && typeof t.term === 'string' && typeof t.card === 'string';
}

/**
 * Aşamalı yükleme: katalog gelince Bugün/Konular gibi sayfalar çizilebilir (LCP); konu dosyaları sonra dolar.
 * Dosyası henüz gelmemiş terim "okunabilir" sayılır; dosya gelmezse ya da terim dosyada yoksa işaret kalkar.
 */
export async function loadCatalog() {
  // Rotalar katalogla aynı anda istenir (ek gidiş-dönüş olmasın).
  const pathsRequest = getJSON(CONTENT + 'paths.json').catch(() => null);
  const projectsRequest = getJSON(CONTENT + 'projects.json').catch(() => null);
  const catalog = await getJSON(CONTENT + 'catalog.json');
  atlas.categories = catalog.categories.map((c, i) => ({
    id: c.id,
    title: c.title,
    desc: c.desc,
    index: i + 1,
    color: `var(--c${(i % 16) + 1})`,
    on: `var(--c${(i % 16) + 1}-on)`,
    termIds: c.terms.map((t) => t.id),
    readyCount: c.terms.length,
    available: c.terms.length > 0,
  }));

  // Katalogdaki her terim bir iskelet olarak yer alır; içerik gelince doldurulur.
  for (const cat of atlas.categories) {
    const src = catalog.categories[cat.index - 1].terms;
    src.forEach((t, j) => {
      atlas.terms.set(t.id, { id: t.id, term: t.term, category: cat.id, pos: j + 1, ready: true, pending: true });
      atlas.order.push(t.id);
    });
  }

  // Öğrenme rotaları isteğe bağlıdır: dosya yoksa ya da bozuksa site rotasız çalışır.
  try { atlas.paths = normalizePaths(await pathsRequest); } catch { atlas.paths = []; }
  // Mini projeler de isteğe bağlıdır; rotası olmayan proje gösterilmez.
  try { atlas.projects = normalizeProjects(await projectsRequest); } catch { atlas.projects = []; }

  return atlas;
}

const categoryLoads = new Map();

/** Tek konunun içeriğini (bir kez) yükler; hata atmaz. */
export function loadCategory(catId) {
  if (!categoryLoads.has(catId)) {
    categoryLoads.set(catId, getJSON(`${CONTENT}${catId}.json`)
      .then((v) => { if (v && Array.isArray(v.terms)) mergeTerms(v.terms); })
      .catch(() => null)
      .then(() => {
        const cat = getCategory(catId);
        for (const id of cat.termIds) {
          const t = atlas.terms.get(id);
          if (t.pending) { t.pending = false; t.ready = false; }
        }
        countReady(cat);
      }));
  }
  return categoryLoads.get(catId);
}

/** İstenmiş konu dosyaları inince çözülür: toplu indirme ekrandaki sayfanın dosyasıyla yarışmasın. */
export const pendingLoads = () => Promise.all(categoryLoads.values());

let allLoad = null;
let allDone = false;
export const atlasLoaded = () => allDone;

/** Bütün konular (katalog yüklendikten sonra çağrılır). */
export function loadAtlas() {
  allLoad ||= Promise.all(atlas.categories.map((c) => loadCategory(c.id))).then(async () => {
    // Yalnızca geliştirme: index.html?dev ile content/_sample.json da yüklenir.
    if (/[?&]dev\b/.test(location.search)) {
      try {
        const sample = await getJSON(CONTENT + '_sample.json');
        mergeTerms(sample.terms || [], true);
        atlas.categories.forEach(countReady);
      } catch { /* örnek dosya yok */ }
    }
    allDone = true;
    return atlas;
  });
  return allLoad;
}

function countReady(cat) {
  cat.readyCount = cat.termIds.filter((id) => atlas.terms.get(id).ready).length;
  cat.available = cat.readyCount > 0;
}

/** Katalogda olmayan terimleri ayıklar; boş kalan rotayı düşürür. */
function normalizePaths(raw) {
  if (!raw || !Array.isArray(raw.paths)) return [];
  return raw.paths.map((p, i) => {
    const cat = getCategory(p.category);
    const steps = (Array.isArray(p.steps) ? p.steps : [])
      .filter((s) => s && atlas.terms.has(s.id))
      .map((s) => ({ id: s.id, note: typeof s.note === 'string' ? s.note : '' }));
    return { id: String(p.id), title: String(p.title || p.id), desc: String(p.desc || ''), index: i + 1,
      color: cat ? cat.color : 'var(--c1)', on: cat ? cat.on : 'var(--c1-on)', steps };
  }).filter((p) => p.id && p.steps.length);
}

function normalizeProjects(raw) {
  if (!raw || !Array.isArray(raw.projects)) return [];
  const text = (x) => (typeof x === 'string' ? x : '');
  return raw.projects.filter((p) => p && getPath(p.path) && Array.isArray(p.stages) && p.stages.length).map((p) => ({
    id: String(p.id), title: text(p.title), path: p.path, level: p.level,
    summary: text(p.summary), goal: text(p.goal), run: text(p.run), notes: text(p.notes),
    prereq: (p.prereq || []).filter((id) => atlas.terms.has(id)),
    stages: p.stages.filter((s) => s && s.id),
    checks: (p.checks || []).filter((c) => typeof c === 'string'),
    files: (p.files || []).filter((f) => f && /^[\w-]+\.[a-z]+$/.test(f.name)),
  }));
}

function mergeTerms(list, onlyMissing = false) {
  let n = 0;
  for (const t of list) {
    if (!isValidTerm(t)) continue;
    const base = atlas.terms.get(t.id);
    if (!base) continue; // katalogda olmayan terim gösterilmez
    if (onlyMissing && base.ready && !base.pending) continue;
    Object.assign(base, normalize(t), { ready: true, pending: false });
    n++;
  }
  return n;
}

function isValidQuiz(x) {
  return x && typeof x.q === 'string' && Array.isArray(x.options) && x.options.length === 4
    && x.options.every((o) => typeof o === 'string' && o.trim())
    && Number.isInteger(x.answer) && x.answer >= 0 && x.answer < 4;
}

function normalize(t) {
  return {
    term: t.term,
    aka: Array.isArray(t.aka) ? t.aka.filter((x) => typeof x === 'string') : [],
    level: ['temel', 'orta', 'ileri'].includes(t.level) ? t.level : 'temel',
    card: t.card || '',
    analogy: typeof t.analogy === 'string' ? t.analogy : '',
    explain: typeof t.explain === 'string' ? t.explain : '',
    technical: Array.isArray(t.technical) ? t.technical.filter((x) => typeof x === 'string') : [],
    example: t.example && typeof t.example.code === 'string' ? t.example : null,
    interview: typeof t.interview === 'string' ? t.interview : '',
    keyPoints: Array.isArray(t.keyPoints) ? t.keyPoints.filter((k) => k && typeof k.label === 'string' && Array.isArray(k.match) && k.match.some((m) => typeof m === 'string' && m.trim())) : [],
    questions: Array.isArray(t.questions) ? t.questions.filter((q) => q && q.q && q.a) : [],
    quiz: Array.isArray(t.quiz) ? t.quiz.filter(isValidQuiz) : [],
    related: Array.isArray(t.related) ? t.related.filter((x) => typeof x === 'string') : [],
    sources: Array.isArray(t.sources) ? t.sources.filter((s) => s && typeof s.title === 'string' && typeof s.url === 'string' && s.url.startsWith('https://')) : [],
    reviewed: /^\d{4}-\d{2}-\d{2}$/.test(t.reviewed) ? t.reviewed : '',
  };
}

/** Konu rengi değişkenleri (satır içi style için): --c dolgu, --c-on üstündeki yazı. */
export const tint = (x) => `--c:${x.color};--c-on:${x.on}`;
export const getCategory = (id) => atlas.categories.find((c) => c.id === id);
export const getTerm = (id) => atlas.terms.get(id);
export const getPath = (id) => atlas.paths.find((p) => p.id === id);
export const getProject = (id) => atlas.projects.find((p) => p.id === id);
export const projectsOfPath = (pathId) => atlas.projects.filter((p) => p.path === pathId);
/** Terimin bulunduğu rotalar: [{ path, i }] (i: rotadaki sıra, 0'dan) */
export function pathsOfTerm(id) {
  const out = [];
  for (const path of atlas.paths) {
    const i = path.steps.findIndex((s) => s.id === id);
    if (i > -1) out.push({ path, i });
  }
  return out;
}
export const readyTerms = (catId) =>
  (catId ? getCategory(catId)?.termIds || [] : atlas.order)
    .map((id) => atlas.terms.get(id))
    .filter((t) => t && t.ready);
