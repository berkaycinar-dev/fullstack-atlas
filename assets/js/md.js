// Küçük Markdown çevirici. İçerik veridir: önce HTML kaçışı yapılır,
// sonra yalnızca izinli biçimler (paragraf, **kalın**, `kod`, "- " liste,
// ``` kod bloğu) etiketlenir.

export function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Satır içi biçim: girdi HAM metin, çıktı güvenli HTML. */
export function inline(text) {
  const parts = String(text).split(/(`[^`\n]+`)/g);
  return parts
    .map((p, i) => {
      if (i % 2 === 1) return `<code>${esc(p.slice(1, -1))}</code>`;
      return esc(p).replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
    })
    .join('');
}

/** Blok biçim. */
export function md(text) {
  if (!text) return '';
  const src = String(text).replace(/\r\n?/g, '\n');
  const out = [];
  // Önce kod bloklarını ayır.
  const chunks = src.split(/^```[ \t]*([\w+-]*)[ \t]*\n([\s\S]*?)^```[ \t]*$/m);
  for (let i = 0; i < chunks.length; i += 3) {
    out.push(blocks(chunks[i]));
    if (i + 2 < chunks.length) out.push(codeBlock(chunks[i + 2].replace(/\n$/, ''), chunks[i + 1]));
  }
  return out.join('');
}

function blocks(text) {
  return text
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean)
    .map((b) => {
      const lines = b.split('\n');
      if (lines.every((l) => /^\s*[-*] /.test(l))) {
        return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*] /, ''))}</li>`).join('')}</ul>`;
      }
      // Karışık blok: liste satırları ile düz satırları grupla.
      const html = [];
      let list = [];
      let para = [];
      const flushList = () => { if (list.length) { html.push(`<ul>${list.join('')}</ul>`); list = []; } };
      const flushPara = () => { if (para.length) { html.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; } };
      for (const l of lines) {
        if (/^\s*[-*] /.test(l)) { flushPara(); list.push(`<li>${inline(l.replace(/^\s*[-*] /, ''))}</li>`); }
        else { flushList(); para.push(l); }
      }
      flushPara(); flushList();
      return html.join('');
    })
    .join('');
}

export function codeBlock(code, lang = '') {
  return `<pre class="code" data-lang="${esc(lang)}"><code>${highlight(code, lang)}</code></pre>`;
}

// ---------- Minimal sözdizimi vurgusu ----------
const KW = {
  js: 'async await break case catch class const continue default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while yield null undefined true false',
  sql: 'select from where insert into values update set delete create table index primary key foreign references join left right inner outer on group by order having limit offset as and or not null is in exists distinct count sum avg begin commit rollback transaction unique default alter drop add constraint returning with union all varchar int integer text serial timestamp boolean',
  py: 'def return if elif else for while in import from as class try except finally with lambda yield None True False and or not is pass raise async await',
  sh: 'if then else fi for do done case esac echo export cd sudo npm npx node git docker curl run install',
  css: '',
  json: 'true false null',
  html: '',
  go: 'func package import return if else for range var const type struct interface map chan go defer select case default nil true false',
};
const ALIAS = { javascript: 'js', jsx: 'js', ts: 'js', tsx: 'js', typescript: 'js', mjs: 'js', node: 'js', bash: 'sh', shell: 'sh', zsh: 'sh', console: 'sh', python: 'py', postgres: 'sql', postgresql: 'sql', mysql: 'sql', yml: 'sh', yaml: 'sh', dockerfile: 'sh', http: 'sh', golang: 'go' };

export function highlight(code, lang) {
  const l = ALIAS[(lang || '').toLowerCase()] || (lang || '').toLowerCase();
  if (l === 'html' || l === 'xml') return highlightMarkup(code);
  const kw = new Set((KW[l] || KW.js).split(' '));
  const caseless = l === 'sql';
  const comment = l === 'sql' ? '--[^\\n]*' : (l === 'py' || l === 'sh') ? '#[^\\n]*' : l === 'css' ? '\\/\\*[\\s\\S]*?\\*\\/' : '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/';
  const re = new RegExp(`(${comment})|("(?:\\\\.|[^"\\\\\\n])*"|'(?:\\\\.|[^'\\\\\\n])*'|\`(?:\\\\.|[^\`\\\\])*\`)|(\\b\\d+(?:\\.\\d+)?\\b)|([A-Za-z_$][\\w$]*)`, 'g');
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(code))) {
    out += esc(code.slice(last, m.index));
    const [tok] = m;
    if (m[1]) out += `<span class="tk-c">${esc(tok)}</span>`;
    else if (m[2]) out += `<span class="tk-s">${esc(tok)}</span>`;
    else if (m[3]) out += `<span class="tk-n">${esc(tok)}</span>`;
    else if (kw.has(caseless ? tok.toLowerCase() : tok)) out += `<span class="tk-k">${esc(tok)}</span>`;
    else out += esc(tok);
    last = re.lastIndex;
  }
  return out + esc(code.slice(last));
}

function highlightMarkup(code) {
  const re = /(<!--[\s\S]*?-->)|(<\/?[\w-]+)|("[^"\n]*")|(\/?>)/g;
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(code))) {
    out += esc(code.slice(last, m.index));
    if (m[1]) out += `<span class="tk-c">${esc(m[0])}</span>`;
    else if (m[2] || m[4]) out += `<span class="tk-k">${esc(m[0])}</span>`;
    else out += `<span class="tk-s">${esc(m[0])}</span>`;
    last = re.lastIndex;
  }
  return out + esc(code.slice(last));
}
