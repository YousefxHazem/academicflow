// Builds a Word file inside a school or university template. The material written by AcademicFlow
// goes where the template has a {{content}} line (or at the end of the body when there is none),
// and {{title}}, {{topic}}, {{teacher}}, {{school}}, {{class}}, {{course}}, {{week}}, {{date}},
// {{subject}} and {{type}} are filled in, in the body, headers and footers. The template's own
// page size, margins, headers, footers, logo and styles are kept, and the material uses the
// template's fonts instead of AcademicFlow's.
const JSZip = require('jszip');

const FIELDS = ['title', 'topic', 'teacher', 'school', 'class', 'course', 'week', 'date', 'subject', 'type', 'content'];
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const PARA = /<w:p\b(?:[^>]*\/>|[^>]*>[\s\S]*?<\/w:p>)/g;
const textOf = (p) => unesc((p.match(/<w:t\b[^>]*>[^<]*<\/w:t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join(''));

// Word often splits "{{title}}" over several runs. Join the text of any paragraph holding "{{"
// into its first text run, then replace the fields.
function fill(xml, values) {
  return xml.replace(PARA, (p) => {
    const full = textOf(p);
    if (!/\{\{\s*[a-z]+\s*\}\}/i.test(full)) return p;
    const out = full.replace(/\{\{\s*([a-z]+)\s*\}\}/gi, (m, k) => (k.toLowerCase() in values ? values[k.toLowerCase()] : m));
    let first = true;
    return p.replace(/<w:t\b[^>]*>[^<]*<\/w:t>/g, () => {
      if (!first) return '<w:t></w:t>';
      first = false;
      return `<w:t xml:space="preserve">${esc(out)}</w:t>`;
    });
  });
}

// What the AI is told about the template: its lines in order, headings marked.
async function readTemplate(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const doc = await zip.file('word/document.xml')?.async('string');
  if (!doc) throw new Error('not a Word file');
  const lines = [];
  const fields = new Set();
  const body = doc.slice(doc.indexOf('<w:body'));
  const parts = body.split(/(<w:tbl>[\s\S]*?<\/w:tbl>)/);
  for (const part of parts) {
    if (part.startsWith('<w:tbl>')) {
      for (const row of part.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || []) {
        const cells = (row.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || []).map((c) => (c.match(PARA) || []).map(textOf).join(' ').trim());
        if (cells.some(Boolean)) lines.push(`| ${cells.join(' | ')} |`);
      }
      continue;
    }
    for (const p of part.match(PARA) || []) {
      const tx = textOf(p).trim();
      if (!tx) continue;
      const style = (p.match(/<w:pStyle w:val="([^"]+)"/) || [])[1] || '';
      const lvl = /title/i.test(style) ? 1 : /heading\s*1$/i.test(style) ? 2 : /heading/i.test(style) ? 3 : 0;
      const head = lvl ? `${'#'.repeat(lvl)} ` : '';
      lines.push(head + tx);
    }
  }
  for (const xml of [doc, ...(await Promise.all(Object.keys(zip.files).filter((n) => /word\/(header|footer)\d*\.xml$/.test(n)).map((n) => zip.file(n).async('string'))))]) {
    for (const p of xml.match(PARA) || []) for (const m of textOf(p).matchAll(/\{\{\s*([a-z]+)\s*\}\}/gi)) fields.add(m[1].toLowerCase());
  }
  return { text: lines.join('\n').slice(0, 12000), fields: [...fields].filter((f) => FIELDS.includes(f)), hasContentMarker: fields.has('content') };
}

// Moves the body of an AcademicFlow Word file into the template.
async function intoTemplate(templateBuf, materialBuf, values) {
  const [tpl, mat] = await Promise.all([JSZip.loadAsync(templateBuf), JSZip.loadAsync(materialBuf)]);
  let doc = await tpl.file('word/document.xml').async('string');
  const src = await mat.file('word/document.xml').async('string');

  // The material's body without its own page settings, using the template's fonts.
  let body = src.slice(src.indexOf('>', src.indexOf('<w:body')) + 1, src.lastIndexOf('</w:body>'));
  body = body.replace(/<w:sectPr\b[\s\S]*?<\/w:sectPr>\s*$/, '').replace(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g, '');
  body = body.replace(/<w:rFonts\b[^>]*\/>/g, '');

  // Namespaces the material uses (maths, Word 2010 extras) must exist in the template.
  const rootOf = (x) => x.match(/<w:document\b[^>]*>/)[0];
  const need = [...rootOf(src).matchAll(/\sxmlns:([a-z0-9]+)="([^"]+)"/gi)];
  let root = rootOf(doc);
  const add = need.filter(([, k]) => !new RegExp(`\\sxmlns:${k}=`).test(root)).map(([, k, v]) => ` xmlns:${k}="${v}"`).join('');
  if (add) { const next = root.replace(/>$/, `${add}>`); doc = doc.replace(root, next); root = next; }

  // Fill the fields first, then put the material where {{content}} is.
  doc = fill(doc, { ...values, content: '{{content}}' });
  let placed = false;
  doc = doc.replace(PARA, (p) => {
    if (placed || !/\{\{\s*content\s*\}\}/i.test(textOf(p))) return p;
    placed = true;
    return body;
  });
  if (!placed) {
    const end = doc.lastIndexOf('</w:body>');
    const sect = doc.lastIndexOf('<w:sectPr', end);
    const at = sect > -1 && doc.slice(sect, end).includes('</w:sectPr>') && !doc.slice(sect, end).includes('</w:p>') ? sect : end;
    doc = doc.slice(0, at) + body + doc.slice(at);
  }
  tpl.file('word/document.xml', doc);
  // A .dotx template gives a normal .docx.
  const types = await tpl.file('[Content_Types].xml').async('string');
  tpl.file('[Content_Types].xml', types.replace('wordprocessingml.template.main+xml', 'wordprocessingml.document.main+xml'));
  for (const n of Object.keys(tpl.files).filter((x) => /word\/(header|footer)\d*\.xml$/.test(x))) {
    tpl.file(n, fill(await tpl.file(n).async('string'), values));
  }
  return tpl.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

module.exports = { readTemplate, intoTemplate, FIELDS };
