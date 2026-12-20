// Writes Word and PowerPoint files for every type into the ft folder.
const fs = require('fs');
const OUT = process.argv[2];
const S = require('./src/services/samples');
const { documentDocx } = require('./src/services/doc/docx');
const { buildDeck } = require('./src/services/deck');
const src = fs.readFileSync('tests/layout.test.js', 'utf8');
const LONG_Q = /const LONG_Q = '([^']+)'/.exec(src)[1];
const STRESS = eval('`' + /const STRESS = `([\s\S]*?)`;\n/.exec(src)[1] + '`');
const who = { name: 'Mr. Hazem Abdulwahed', role: 'Mathematics Teacher, NCST' };
const cases = {
  stress: ['worksheet', STRESS], lesson: ['lesson_plan', S.SAMPLE_LESSON('Integration by parts', 'Math 2')], exam: ['midterm_exam', S.SAMPLE_EXAM('Integration by parts', 'Math 2')],
  homework: ['homework', S.GENERIC('Homework', 'Percentages', 'Grade 9', ['## Questions', '## Answer key'])],
};
(async () => {
  for (const [k, [type, text]] of Object.entries(cases)) {
    for (const answers of [true, false]) fs.writeFileSync(`${OUT}/${k}-${answers ? 't' : 's'}.docx`, await documentDocx({ contentType: type, topic: k, gradeLevel: 'Grade 11', contentText: text }, { answers, who, school: 'NCST' }));
  }
  const long = `# Long\n## Learning outcomes\n- Understand a\n- Understand b\n## Section 1: A\n### Example 1\nQuestion: ${LONG_Q}\n${Array.from({ length: 14 }, (_, i) => `Step ${i + 1}: ${LONG_Q.slice(0, 50 + i * 6)} $\\frac{${i}}{7}$`).join('\n')}\nAnswer: 42\n### Your turn 1 (4 minutes)\nQuestion: ${LONG_Q}\nStep 1: a\nStep 2: b\nAnswer: c`;
  fs.writeFileSync(`${OUT}/deck.pptx`, await buildDeck({ topic: 'Integration', contentText: S.SAMPLE_DECK('Integration by parts', 'Math 2') }, who, { animate: false }));
  fs.writeFileSync(`${OUT}/deck-long.pptx`, await buildDeck({ topic: 'Long', contentText: long }, who, { animate: false }));
  console.log('made');
})().catch((e) => { console.error(e); process.exit(1); });
