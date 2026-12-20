// Export generated Markdown-style content to PDF (pdfkit) or PPTX (pptxgenjs).
const PDFDocument = require('pdfkit');
const PptxGenJS = require('pptxgenjs');
const path = require('path');
const { mathToText } = require('../utils/mathText');

// DejaVu Sans covers maths symbols (∫ √ ≤ π ² ₁ ...) that the built-in PDF fonts cannot show.
const FONT = path.join(__dirname, '..', '..', 'assets', 'fonts', 'DejaVuSans.ttf');
const FONT_BOLD = path.join(__dirname, '..', '..', 'assets', 'fonts', 'DejaVuSans-Bold.ttf');

function parse(text) {
  return text.split('\n').map((raw) => {
    const line = mathToText(raw.replace(/\*\*/g, '').replace(/^_|_$/g, '').replace(/^\s*(\$\$|\\\[|\\\]|\$\$)\s*$/, ''));
    if (line.startsWith('# ')) return { kind: 'h1', text: line.slice(2) };
    if (line.startsWith('## ')) return { kind: 'h2', text: line.slice(3) };
    if (line.startsWith('### ')) return { kind: 'h3', text: line.slice(4) };
    if (/^\s*[-*] /.test(line)) return { kind: 'bullet', text: line.replace(/^\s*[-*] /, '') };
    if (/^\s*\d+[.)] /.test(line)) return { kind: 'num', text: line.trim() };
    if (!line.trim()) return { kind: 'blank' };
    return { kind: 'p', text: line };
  });
}

function toPdf(item) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: item.topic, Author: 'AcademicFlow' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.registerFont('Body', FONT); doc.registerFont('Bold', FONT_BOLD);

    for (const b of parse(item.contentText)) {
      switch (b.kind) {
        case 'h1': doc.font('Bold').fontSize(18).fillColor('#1e3a5f').text(b.text).moveDown(0.5); break;
        case 'h2': doc.moveDown(0.4).font('Bold').fontSize(14).fillColor('#1e3a5f').text(b.text).moveDown(0.2); break;
        case 'h3': doc.font('Bold').fontSize(12).fillColor('#333').text(b.text); break;
        case 'bullet': doc.font('Body').fontSize(11).fillColor('#222').text(`•  ${b.text}`, { indent: 12 }); break;
        case 'num': doc.font('Body').fontSize(11).fillColor('#222').text(b.text, { indent: 6 }); break;
        case 'blank': doc.moveDown(0.3); break;
        default: doc.font('Body').fontSize(11).fillColor('#222').text(b.text);
      }
    }
    doc.end();
  });
}

async function toPptx(item) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  const blocks = parse(item.contentText);
  const title = (blocks.find((b) => b.kind === 'h1') || { text: item.topic }).text;

  const cover = pptx.addSlide();
  cover.background = { color: 'F4F7FB' };
  cover.addText(title, { x: 0.6, y: 2.4, w: 12, h: 1.2, fontSize: 36, bold: true, color: '1E3A5F' });
  cover.addText('Generated with AcademicFlow', { x: 0.6, y: 3.7, w: 12, h: 0.5, fontSize: 18, color: '5B6B7F' });

  let slide = null;
  let lines = [];
  const flush = () => {
    if (slide && lines.length) {
      slide.addText(lines.slice(0, 10).map((t) => ({ text: t, options: { bullet: true } })), {
        x: 0.6, y: 1.4, w: 12, h: 5.4, fontSize: 18, color: '222222', valign: 'top',
      });
    }
    lines = [];
  };
  for (const b of blocks) {
    if (b.kind === 'h2') {
      flush();
      slide = pptx.addSlide();
      slide.background = { color: 'FFFFFF' };
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.33, h: 0.12, fill: { color: '2F80ED' } });
      slide.addText(b.text, { x: 0.6, y: 0.4, w: 12, h: 0.8, fontSize: 28, bold: true, color: '1E3A5F' });
    } else if (slide && ['bullet', 'num', 'p'].includes(b.kind)) {
      lines.push(b.text);
    }
  }
  flush();
  return pptx.write({ outputType: 'nodebuffer' });
}

module.exports = { toPdf, toPptx, parse };
