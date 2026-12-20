// Turns LaTeX maths ($...$, $$...$$, \(...\), \[...\]) into readable Unicode for the PDF and
// PowerPoint downloads, e.g. $\frac{d}{dx}[x^2] = 2x$ becomes d/dx[x²] = 2x.
// The in-app view and Print use KaTeX instead, which typesets real stacked fractions.
const SYM = {
  cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈',
  equiv: '≡', sim: '∼', propto: '∝', infty: '∞', int: '∫', iint: '∬', oint: '∮', sum: 'Σ', prod: 'Π', partial: '∂', nabla: '∇',
  to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', Leftrightarrow: '⇔', implies: '⇒', iff: '⇔', mapsto: '↦',
  in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', cup: '∪', cap: '∩', emptyset: '∅', forall: '∀', exists: '∃', therefore: '∴',
  angle: '∠', degree: '°', circ: '°', perp: '⊥', parallel: '∥', triangle: '△', ldots: '…', cdots: '⋯', dots: '…',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', lambda: 'λ',
  mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  sin: 'sin', cos: 'cos', tan: 'tan', sec: 'sec', csc: 'csc', cot: 'cot', ln: 'ln', log: 'log', exp: 'exp', lim: 'lim',
  max: 'max', min: 'min', quad: '  ', qquad: '    ', ',': ' ', ';': ' ', '!': '', ' ': ' ', left: '', right: '', displaystyle: '',
  '{': '{', '}': '}', '%': '%', '$': '$', '&': '&', '#': '#', '_': '_', lbrace: '{', rbrace: '}', prime: '′',
};
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ', x: 'ˣ', '′': '′' };
const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎', n: 'ₙ', i: 'ᵢ', x: 'ₓ' };

// Read one argument: {group} or a single character / command.
function arg(s, i) {
  while (s[i] === ' ') i++;
  if (s[i] === '{') {
    let d = 1, j = i + 1;
    while (j < s.length && d) { if (s[j] === '{') d++; else if (s[j] === '}') d--; j++; }
    return [s.slice(i + 1, j - 1), j];
  }
  if (s[i] === '\\') { const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i)); return [m[0], i + m[0].length]; }
  return [s[i] || '', i + 1];
}
const simple = (x) => /^[\w.′]+$/.test(x) || /^[^\s+\-=·×/]+$/.test(x);
const wrap = (x) => (simple(x) ? x : `(${x})`);
const script = (x, map, mark) => ([...x].every((c) => map[c]) ? [...x].map((c) => map[c]).join('') : `${mark}${wrap(x)}`);

function tex(s) {
  let out = '', i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '\\') {
      const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i)); const name = m[1]; i += m[0].length;
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
        const [a, j] = arg(s, i); const [b, k] = arg(s, j); i = k;
        out += `${wrap(tex(a))}/${wrap(tex(b))}`;
      } else if (name === 'sqrt') {
        let n = ''; if (s[i] === '[') { const e = s.indexOf(']', i); n = s.slice(i + 1, e); i = e + 1; }
        const [a, j] = arg(s, i); i = j;
        out += `${n ? script(tex(n), SUP, '^') : ''}√${wrap(tex(a))}`;
      } else if (['text', 'mathrm', 'textbf', 'mathbf', 'mathit', 'operatorname', 'boldsymbol', 'vec', 'hat', 'bar', 'overline', 'mathbb'].includes(name)) {
        const [a, j] = arg(s, i); i = j;
        const v = name.startsWith('text') || name === 'mathrm' || name === 'operatorname' ? a : tex(a);
        out += name === 'vec' ? `${v}⃗` : name === 'hat' ? `${v}̂` : name === 'bar' || name === 'overline' ? `${v}̄` : name === 'mathbb' ? ({ R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ' }[v] || v) : v;
      } else if (name in SYM) {
        out += SYM[name];
        if (/^[a-z]{2,}$/.test(SYM[name]) && /[A-Za-z0-9(\\]/.test(s[i] === ' ' ? s[i + 1] : s[i] || '')) out += ' ';
      } else out += name;
    } else if (c === '^' || c === '_') {
      const [a, j] = arg(s, i + 1); i = j;
      out += script(tex(a), c === '^' ? SUP : SUB, c);
    } else if (c === '{' || c === '}') { i++; }
    else if (c === "'") { out += '′'; i++; }
    else { out += c; i++; }
  }
  return out.replace(/\s+/g, ' ').trim();
}

const MATH = /\$\$([^$]+?)\$\$|\\\[(.+?)\\\]|\\\((.+?)\\\)|\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g;
const mathToText = (line) => line.replace(MATH, (_, a, b, c, d) => tex(a ?? b ?? c ?? d));

module.exports = { mathToText, tex };
