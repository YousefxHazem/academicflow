// The Word file for a material: inside the school or university template when one was used,
// otherwise AcademicFlow's own layout.
const fs = require('fs');
const path = require('path');
const { documentDocx } = require('./docx');
const { intoTemplate } = require('./wordTemplate');
const { DocTemplate } = require('../../models');
const { TEMPLATES } = require('../templates');
const { parse } = require('./model');
const UPLOADS = path.resolve(__dirname, '../../../uploads');

async function wordFor(item, opts = {}) {
  const tplId = item.docTemplate?._id || item.docTemplate;
  const tpl = tplId && (await DocTemplate.findById(tplId));
  const file = tpl && path.join(UPLOADS, tpl.filePath);
  if (!tpl || !file.startsWith(UPLOADS) || !fs.existsSync(file)) return documentDocx(item, opts);
  const material = await documentDocx(item, { ...opts, noHeader: true, noTitle: tpl.fields.includes('title') });
  const model = parse(item.contentText, { contentType: item.contentType });
  const values = {
    title: model.title || item.topic, topic: item.topic, teacher: opts.who?.name || '', school: opts.school || '',
    class: item.gradeLevel || '', course: item.course?.name || '', week: item.week ? String(item.week) : '',
    date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bahrain' }),
    subject: item.user?.subject || '', type: (TEMPLATES[item.contentType] || {}).label || '',
  };
  try { return await intoTemplate(fs.readFileSync(file), material, values); } catch { return material; }
}

module.exports = { wordFor, UPLOADS };
