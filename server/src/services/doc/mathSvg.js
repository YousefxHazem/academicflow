// Typesets LaTeX as SVG (MathJax, no browser needed) for the PDF files, so fractions are stacked
// and powers raised exactly as in a printed textbook. Results are cached.
const { mathjax } = require('mathjax-full/js/mathjax.js');
const { TeX } = require('mathjax-full/js/input/tex.js');
const { SVG } = require('mathjax-full/js/output/svg.js');
const { liteAdaptor } = require('mathjax-full/js/adaptors/liteAdaptor.js');
const { RegisterHTMLHandler } = require('mathjax-full/js/handlers/html.js');
const { AllPackages } = require('mathjax-full/js/input/tex/AllPackages.js');

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const doc = mathjax.document('', { InputJax: new TeX({ packages: AllPackages.filter((p) => !['bussproofs', 'html', 'require'].includes(p)) }), OutputJax: new SVG({ fontCache: 'none' }) });
const cache = new Map();

// Returns { svg, w, h, d } in points for the given font size; d is the depth below the baseline.
function texSvg(tex, { display = false, size = 12, color = '#111111' } = {}) {
  const key = `${display}|${size}|${color}|${tex}`;
  if (cache.has(key)) return cache.get(key);
  let out;
  try {
    const node = doc.convert(tex, { display, em: size, ex: size / 2, containerWidth: 80 * size });
    const svgEl = adaptor.firstChild(node);
    const attr = (n) => adaptor.getAttribute(svgEl, n) || '';
    const exToPt = (v) => parseFloat(v) * (size * 0.431); // MathJax ex height relative to em
    const w = exToPt(attr('width')), h = exToPt(attr('height'));
    const va = /vertical-align:\s*(-?[\d.]+)ex/.exec(attr('style'));
    const d = va ? -exToPt(va[1]) : 0;
    let svg = adaptor.outerHTML(svgEl).replace(/currentColor/g, color)
      // Give the SVG its exact size in points so it is drawn exactly as wide as it was measured.
      .replace(/ width="[^"]*"/, ` width="${w.toFixed(3)}"`).replace(/ height="[^"]*"/, ` height="${h.toFixed(3)}"`).replace(/ style="[^"]*"/, '');
    if (!/xmlns=/.test(svg)) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    if (/merror|data-mjx-error/.test(svg)) throw new Error('bad tex');
    out = { svg, w, h, d, ok: true };
  } catch {
    out = { ok: false };
  }
  cache.set(key, out);
  if (cache.size > 3000) cache.delete(cache.keys().next().value);
  return out;
}

module.exports = { texSvg };
