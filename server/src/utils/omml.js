// Converts the LaTeX the AI writes ($\frac{1}{2}$, x^{2}, \sqrt{x}, \int_0^1 ...) into Office Math
// (OMML), the native equation format of PowerPoint. Fractions come out stacked, and the teacher can
// still click an equation in PowerPoint and edit it. Only the everyday school subset is handled;
// anything unknown is kept as plain text so nothing is ever lost.
const { tex: texToText } = require('./mathText');

const SYM = {
  cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈',
  equiv: '≡', sim: '∼', propto: '∝', infty: '∞', partial: '∂', nabla: '∇', to: '→', rightarrow: '→', leftarrow: '←',
  Rightarrow: '⇒', Leftrightarrow: '⇔', implies: '⇒', iff: '⇔', in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', cup: '∪',
  cap: '∩', emptyset: '∅', varnothing: '∅', forall: '∀', exists: '∃', therefore: '∴', because: '∵', angle: '∠', degree: '°',
  circ: '°', perp: '⊥', parallel: '∥', triangle: '△', ldots: '…', cdots: '⋯', dots: '…', percent: '%', prime: '′',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', lambda: 'λ',
  mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  '%': '%', '$': '$', '&': '&', '#': '#', '_': '_', '{': '{', '}': '}', lbrace: '{', rbrace: '}', '|': '‖',
};
const SPACE = { ',': ' ', ':': ' ', ';': ' ', ' ': ' ', quad: ' ', qquad: '  ', '!': '' };
const FUNCS = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'ln', 'log', 'exp', 'lim', 'max', 'min', 'det', 'mod', 'gcd']);
const NARY = { int: '∫', iint: '∬', iiint: '∭', oint: '∮', sum: '∑', prod: '∏', bigcup: '⋃', bigcap: '⋂' };
const TEXTCMD = new Set(['text', 'textrm', 'mathrm', 'textbf', 'mathbf', 'textit', 'mathit', 'operatorname', 'mbox', 'textsf', 'mathsf']);
const RELS = new Set(['=', '<', '>', '≤', '≥', '≠', '≈', '→', '⇒', '⇔', '≡', '∝']);

// Unicode mathematical italic letters, the way PowerPoint itself stores equation variables.
const italic = (ch) => {
  if (ch === 'h') return 'ℎ';
  const c = ch.charCodeAt(0);
  if (c >= 97 && c <= 122) return String.fromCodePoint(0x1D44E + c - 97);
  if (c >= 65 && c <= 90) return String.fromCodePoint(0x1D434 + c - 65);
  return ch;
};

// ---------- parser: TeX string -> small tree ----------
function parse(src) {
  let i = 0;
  const peek = () => src[i];
  const skipWs = () => { while (src[i] === ' ' || src[i] === '\n') i++; };

  function readCmd() { const m = /^\\([a-zA-Z]+|.)/.exec(src.slice(i)); i += m ? m[0].length : 1; return m ? m[1] : ''; }
  function readGroupRaw() { // returns raw text of {...} (or one char) without parsing
    skipWs();
    if (src[i] !== '{') { const c = src[i]; i++; return c || ''; }
    let d = 1, j = i + 1;
    while (j < src.length && d) { if (src[j] === '\\') { j += 2; continue; } if (src[j] === '{') d++; else if (src[j] === '}') d--; j++; }
    const raw = src.slice(i + 1, j - 1); i = j; return raw;
  }
  // One argument as a parsed list: {group} or a single atom.
  function readArg() {
    skipWs();
    if (src[i] === '{') { i++; const list = parseList('}'); i++; return list; }
    const a = atom(); return a ? [a] : [];
  }
  function scripts(base) {
    let sub = null, sup = null;
    for (;;) {
      skipWs();
      if (src[i] === '^' && !sup) { i++; sup = readArg(); }
      else if (src[i] === '_' && !sub) { i++; sub = readArg(); }
      else if (src[i] === "'" ) { i++; sup = [...(sup || []), { t: 'run', text: '′', p: true }]; }
      else break;
    }
    if (!sub && !sup) return base;
    return { t: 'scr', base: [base], sub, sup };
  }
  function atom() {
    skipWs();
    const c = peek();
    if (c === undefined) return null;
    if (c === '{') { i++; const list = parseList('}'); i++; return { t: 'grp', list }; }
    if (c === '\\') {
      const name = readCmd();
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac' || name === 'cfrac') { const num = readArg(); const den = readArg(); return { t: 'frac', num, den }; }
      if (name === 'sqrt') {
        skipWs(); let deg = null;
        if (src[i] === '[') { const e = src.indexOf(']', i); deg = parse(src.slice(i + 1, e)); i = e + 1; }
        return { t: 'rad', deg, body: readArg() };
      }
      if (TEXTCMD.has(name)) return { t: 'run', text: readGroupRaw(), p: true, b: name.endsWith('bf') };
      if (name === 'left') { skipWs(); let beg = src[i] === '\\' ? (readCmd(), '') : src[i++]; if (beg === '.') beg = ''; const list = parseList('\\right'); i += 6; skipWs(); let end = src[i] === '\\' ? (readCmd(), '') : src[i++]; if (end === '.') end = ''; return { t: 'd', beg: beg === '{' ? '{' : beg, end: end === '}' ? '}' : end, list }; }
      if (name in NARY) return { t: 'nary', chr: NARY[name], ...narylimits() };
      if (FUNCS.has(name)) return { t: 'run', text: name, p: true, fn: true };
      if (name in SPACE) return { t: 'run', text: SPACE[name], p: true };
      if (name in SYM) return { t: 'run', text: SYM[name], p: !/^[a-zα-ω]$/i.test(SYM[name]) };
      if (['vec', 'hat', 'bar', 'overline', 'dot', 'tilde', 'underline'].includes(name)) return { t: 'acc', chr: { vec: '⃗', hat: '̂', bar: '̅', overline: '̅', dot: '̇', tilde: '̃', underline: '̲' }[name], body: readArg() };
      if (['mathbb'].includes(name)) { const r = readGroupRaw(); return { t: 'run', text: { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ' }[r] || r, p: true }; }
      if (['displaystyle', 'textstyle', 'limits', 'nolimits', 'right', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr'].includes(name)) return { t: 'run', text: '', p: true };
      return { t: 'run', text: name, p: true };
    }
    if (c === '}') return null;
    i++;
    if (/[a-zA-Z]/.test(c)) return { t: 'run', text: c, it: true };
    if (/[0-9.]/.test(c)) { let s = c; while (/[0-9.]/.test(src[i] || '') && !(src[i] === '.' && !/[0-9]/.test(src[i + 1] || ''))) s += src[i++]; return { t: 'run', text: s, p: true }; }
    if (c === '-') return { t: 'run', text: '−', p: true };
    if (c === '*') return { t: 'run', text: '×', p: true };
    if (c === '~') return { t: 'run', text: ' ', p: true };
    if (c === '^' || c === '_') { i--; return { t: 'run', text: '', p: true }; }
    return { t: 'run', text: c, p: true };
  }
  function narylimits() {
    let sub = null, sup = null;
    for (;;) {
      skipWs();
      if (src.startsWith('\\limits', i) || src.startsWith('\\nolimits', i)) { readCmd(); continue; }
      if (src[i] === '_' && !sub) { i++; sub = readArg(); } else if (src[i] === '^' && !sup) { i++; sup = readArg(); } else break;
    }
    // The body of an integral or sum runs until the next relation sign (=, <, ...) or the end.
    const body = [];
    for (;;) {
      skipWs();
      if (i >= src.length || src[i] === '}' || src.startsWith('\\right', i)) break;
      const save = i; const a = atom();
      if (!a) break;
      if (a.t === 'run' && RELS.has(a.text)) { i = save; break; }
      body.push(scripts(a));
    }
    return { sub, sup, body };
  }
  function parseList(stop) {
    const list = [];
    for (;;) {
      skipWs();
      if (i >= src.length) break;
      if (stop === '}' && src[i] === '}') break;
      if (stop === '\\right' && src.startsWith('\\right', i)) break;
      if (src[i] === '^' || src[i] === '_') { const s = scripts({ t: 'run', text: '', p: true }); list.push(s); continue; }
      const a = atom();
      if (!a) { if (src[i] === '}') { if (stop !== '}') { i++; continue; } break; } continue; }
      list.push(scripts(a));
    }
    return list;
  }
  return parseList(null);
}

// ---------- writer: tree -> OMML XML ----------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// flavor 'a' = PowerPoint (size in 1/100 pt), 'w' = Word (size in half points).
function toOmml(tex, { size = 2800, color = '222222', bold = false, flavor = 'a' } = {}) {
  const rpr = flavor === 'w'
    ? `<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>${bold ? '<w:b/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr>`
    : `<a:rPr lang="en-US" sz="${size}"${bold ? ' b="1"' : ''} dirty="0"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Cambria Math" panose="02040503050406030204" pitchFamily="18" charset="0"/><a:cs typeface="Cambria Math"/></a:rPr>`;
  const ctrl = `<m:ctrlPr>${rpr}</m:ctrlPr>`;
  const run = (text, plain) => (text === '' ? '' : `<m:r>${plain ? '<m:rPr><m:sty m:val="p"/></m:rPr>' : ''}${rpr}<m:t>${esc(text)}</m:t></m:r>`);
  const list = (nodes) => (nodes || []).map(node).join('');
  const arg = (tag, nodes) => `<m:${tag}>${list(nodes)}</m:${tag}>`;
  function node(n) {
    switch (n.t) {
      case 'run':
        if (n.it) return run(italic(n.text), false);
        return run(n.fn ? n.text + '⁡' : n.text, true);
      case 'grp': return list(n.list);
      case 'frac': return `<m:f><m:fPr>${ctrl}</m:fPr>${arg('num', n.num)}${arg('den', n.den)}</m:f>`;
      case 'rad': return n.deg
        ? `<m:rad><m:radPr>${ctrl}</m:radPr>${arg('deg', n.deg)}${arg('e', n.body)}</m:rad>`
        : `<m:rad><m:radPr><m:degHide m:val="1"/>${ctrl}</m:radPr><m:deg/>${arg('e', n.body)}</m:rad>`;
      case 'scr':
        if (n.sub && n.sup) return `<m:sSubSup><m:sSubSupPr>${ctrl}</m:sSubSupPr>${arg('e', n.base)}${arg('sub', n.sub)}${arg('sup', n.sup)}</m:sSubSup>`;
        if (n.sup) return `<m:sSup><m:sSupPr>${ctrl}</m:sSupPr>${arg('e', n.base)}${arg('sup', n.sup)}</m:sSup>`;
        return `<m:sSub><m:sSubPr>${ctrl}</m:sSubPr>${arg('e', n.base)}${arg('sub', n.sub)}</m:sSub>`;
      case 'nary': {
        const loc = n.chr === '∫' || n.chr === '∬' || n.chr === '∭' || n.chr === '∮' ? 'subSup' : 'undOvr';
        return `<m:nary><m:naryPr><m:chr m:val="${n.chr}"/><m:limLoc m:val="${loc}"/>${n.sub ? '' : '<m:subHide m:val="1"/>'}${n.sup ? '' : '<m:supHide m:val="1"/>'}${ctrl}</m:naryPr>${arg('sub', n.sub)}${arg('sup', n.sup)}${arg('e', n.body)}</m:nary>`;
      }
      case 'd': return `<m:d><m:dPr><m:begChr m:val="${esc(n.beg)}"/><m:endChr m:val="${esc(n.end)}"/>${ctrl}</m:dPr>${arg('e', n.list)}</m:d>`;
      case 'acc': return `<m:acc><m:accPr><m:chr m:val="${n.chr}"/>${ctrl}</m:accPr>${arg('e', n.body)}</m:acc>`;
      default: return '';
    }
  }
  let body;
  try { body = list(parse(tex)); } catch { body = run(texToText(tex), true); }
  return body || run(texToText(tex), true);
}

const NS = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"';
// Inline equation, placed inside a text paragraph next to normal text runs.
const inlineMath = (tex, o) => `<a14:m><m:oMath ${NS}>${toOmml(tex, o)}</m:oMath></a14:m>`;
// Display equation on its own line, centred.
const displayMath = (tex, o) => `<a14:m><m:oMathPara ${NS}><m:oMathParaPr><m:jc m:val="centerGroup"/></m:oMathParaPr><m:oMath>${toOmml(tex, o)}</m:oMath></m:oMathPara></a14:m>`;

// Word: the equation goes straight into the paragraph (m namespace is declared on the document).
const wordInline = (tex, o) => `<m:oMath>${toOmml(tex, { ...o, flavor: 'w' })}</m:oMath>`;
const wordDisplay = (tex, o) => `<m:oMathPara><m:oMathParaPr><m:jc m:val="center"/></m:oMathParaPr><m:oMath>${toOmml(tex, { ...o, flavor: 'w' })}</m:oMath></m:oMathPara>`;

module.exports = { toOmml, inlineMath, displayMath, wordInline, wordDisplay, parse };
