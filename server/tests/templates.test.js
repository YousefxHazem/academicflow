// School and university Word templates: upload, who can see and change them, which one a new
// material uses, the AI prompt, and the Word file built inside the template.
const { describe, test, before, after } = require('node:test');
const { expect } = require('./expect');
const request = require('supertest');
const JSZip = require('jszip');
const { Document, Packer, Paragraph, TextRun, HeadingLevel, Header, Footer } = require('docx');
const { start, stop } = require('./setup');

let app, teacher, teacherB, adminA, adminB, tplBuf;
const login = async (email) => `Bearer ${(await request(app).post('/api/auth/login').send({ email, password: 'Password123!' })).body.token}`;
const bin = (res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); };
const docXml = async (buf) => (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');
const allText = (xml) => (xml.match(/<w:t\b[^>]*>[^<]*<\/w:t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join('');

before(async () => {
  await start();
  app = require('../src/app');
  await require('../src/seedData').seedDatabase({ log: () => {} });
  teacher = await login('teacher.asu@academicflow.bh');
  teacherB = await login('noor.hasan@asu.academicflow.bh');
  adminA = await login('admin.asu@academicflow.bh');
  adminB = await login('admin.isa@academicflow.bh');
  // Word splits "{{school}}" across runs on purpose, the way Word itself often does.
  tplBuf = await Packer.toBuffer(new Document({ sections: [{
    headers: { default: new Header({ children: [new Paragraph({ children: [new TextRun('{{sch'), new TextRun({ text: 'ool}}', bold: true })] })] }) },
    footers: { default: new Footer({ children: [new Paragraph('Prepared by {{teacher}}, week {{week}}')] }) },
    children: [
      new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun('{{title}}')] }),
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('Lesson objectives')] }),
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('Main activity')] }),
      new Paragraph('{{content}}'),
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('Reflection')] }),
    ],
  }] }));
});
after(stop);

describe('Word templates', () => {
  let mine, school;
  test('only Word files are accepted', async () => {
    const r = await request(app).post('/api/doc-templates').set('Authorization', teacher).attach('file', Buffer.from('x'), { filename: 'a.pdf', contentType: 'application/pdf' });
    expect(r.status).toBe(400);
    const bad = await request(app).post('/api/doc-templates').set('Authorization', teacher).attach('file', Buffer.from('not a zip'), { filename: 'a.docx' });
    expect(bad.status).toBe(400);
  });
  test('a teacher adds their own template; headings and fields are read', async () => {
    const r = await request(app).post('/api/doc-templates').set('Authorization', teacher).field('name', 'My lesson plan form').field('types', 'lesson_plan')
      .attach('file', tplBuf, { filename: 'ASU lesson plan.docx' }).expect(201);
    mine = r.body.template;
    expect(mine.scope).toBe('mine');
    expect(mine.hasContentMarker).toBe(true);
    expect(mine.fields.includes('school')).toBe(true); expect(mine.fields.includes('title')).toBe(true);
    expect(mine.preview).toMatch(/## Lesson objectives/);
  });
  test('an admin adds one for the whole school; other schools never see it', async () => {
    const r = await request(app).post('/api/doc-templates').set('Authorization', adminA).attach('file', tplBuf, { filename: 'School worksheet.docx' }).expect(201);
    school = r.body.template;
    expect(school.scope).toBe('school');
    const t = await request(app).get('/api/doc-templates').set('Authorization', teacher);
    expect(t.body.templates.some((x) => x._id === mine._id) && t.body.templates.some((x) => x._id === school._id)).toBe(true);
    expect(t.body.templates.find((x) => x._id === school._id).canEdit).toBe(false);
    const b = await request(app).get('/api/doc-templates').set('Authorization', teacherB);
    expect(b.body.templates.some((x) => x._id === mine._id)).toBe(false);
    expect(b.body.templates.some((x) => x._id === school._id)).toBe(true);
    const other = (await request(app).get('/api/doc-templates').set('Authorization', adminB)).body.templates;
    expect(other.some((x) => x._id === school._id || x._id === mine._id)).toBe(false);
    expect((await request(app).delete(`/api/doc-templates/${school._id}`).set('Authorization', teacher)).status).toBe(403);
    expect((await request(app).delete(`/api/doc-templates/${mine._id}`).set('Authorization', teacherB)).status).toBe(403);
  });
  test('by default a lesson plan uses the teacher\'s own template, a worksheet the school one', async () => {
    const lp = (await request(app).post('/api/content/generate').set('Authorization', teacher).field('contentType', 'lesson_plan').field('topic', 'Direct proportion').expect(201)).body.item;
    expect(String(lp.docTemplate)).toBe(mine._id);
    const ws = (await request(app).post('/api/content/generate').set('Authorization', teacher).field('contentType', 'worksheet').field('topic', 'Direct proportion').expect(201)).body.item;
    expect(String(ws.docTemplate)).toBe(school._id);
    const none = (await request(app).post('/api/content/generate').set('Authorization', teacher).field('contentType', 'worksheet').field('topic', 'Ratio').field('templateId', 'none').expect(201)).body.item;
    expect(none.docTemplate).toBeUndefined();
    expect((await request(app).post('/api/content/generate').set('Authorization', teacherB).field('contentType', 'worksheet').field('topic', 'Ratio').field('templateId', mine._id)).status).toBe(404);
  });
  test('the prompt carries the template structure', () => {
    const { buildPrompt } = require('../src/services/templates');
    const p = buildPrompt({ contentType: 'lesson_plan', topic: 'Ratio', schoolTemplate: '# {{title}}\n## Lesson objectives\n## Main activity' });
    expect(p).toMatch(/SCHOOL TEMPLATE/); expect(p).toMatch(/Lesson objectives/);
    expect(buildPrompt({ contentType: 'lesson_plan', topic: 'Ratio' })).toMatch(/using exactly this structure/);
  });
  test('the Word file is built inside the template with every field filled', async () => {
    const lp = (await request(app).post('/api/content/generate').set('Authorization', teacher).field('contentType', 'lesson_plan').field('topic', 'Direct proportion').expect(201)).body.item;
    const r = await request(app).get(`/api/content/${lp._id}/export?format=docx`).set('Authorization', teacher).buffer().parse(bin).expect(200);
    const zip = await JSZip.loadAsync(r.body);
    const xml = await zip.file('word/document.xml').async('string');
    const text = allText(xml);
    expect(/\{\{/.test(text)).toBe(false);
    expect(text).toMatch(/Lesson objectives/); expect(text).toMatch(/Reflection/);
    expect(text.indexOf('Main activity') < text.indexOf('Reflection')).toBe(true);
    expect(/Times New Roman/.test(xml)).toBe(false); // the template's fonts apply
    const hdr = await Promise.all(Object.keys(zip.files).filter((n) => /word\/(header|footer)\d*\.xml$/.test(n)).map((n) => zip.file(n).async('string')));
    const ht = hdr.map(allText).join(' ');
    expect(ht).toMatch(/Applied Science University/); expect(ht).toMatch(/Prepared by /);
    expect(/\{\{/.test(ht)).toBe(false);
    // Still opens as a Word document: one body, one final section, maths namespace present when needed.
    expect((xml.match(/<w:body>/g) || []).length).toBe(1);
    expect(/xmlns:w=/.test(xml)).toBe(true);
  });
  test('the template can be removed from a material later', async () => {
    const ws = (await request(app).post('/api/content/generate').set('Authorization', teacher).field('contentType', 'worksheet').field('topic', 'Ratio').expect(201)).body.item;
    const r = await request(app).patch(`/api/content/${ws._id}`).set('Authorization', teacher).send({ docTemplate: 'none' }).expect(200);
    expect(r.body.item.docTemplate).toBeUndefined();
    const f = await request(app).get(`/api/content/${ws._id}/export?format=docx`).set('Authorization', teacher).buffer().parse(bin).expect(200);
    expect(/Times New Roman/.test(await docXml(f.body))).toBe(true);
  });
  test('owners edit and remove; removed templates fall back to the normal layout', async () => {
    await request(app).patch(`/api/doc-templates/${mine._id}`).set('Authorization', teacher).send({ name: 'Renamed', types: ['lesson_plan', 'nonsense'] }).expect(200);
    const list = (await request(app).get('/api/doc-templates').set('Authorization', teacher)).body.templates;
    expect(list.find((x) => x._id === mine._id).types.length).toBe(1);
    const lp = (await request(app).post('/api/content/generate').set('Authorization', teacher).field('contentType', 'lesson_plan').field('topic', 'Ratio').expect(201)).body.item;
    await request(app).delete(`/api/doc-templates/${mine._id}`).set('Authorization', teacher).expect(200);
    const f = await request(app).get(`/api/content/${lp._id}/export?format=docx`).set('Authorization', teacher).buffer().parse(bin).expect(200);
    expect(/Times New Roman/.test(await docXml(f.body))).toBe(true);
  });
});
