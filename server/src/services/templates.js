// Structured output templates for each content type.
// Every template forces the model to stay inside the uploaded syllabus and to use
// a fixed Markdown structure so exports (PDF/PPTX) are predictable.

// The syllabus is optional (teachers may generate from the topic alone).
const SYLLABUS_RULES = `
- Base everything ONLY on the attached syllabus and the requested topic. If the syllabus does not cover the topic, say so in one line at the top and stay as close as possible to the nearest syllabus unit.
- Quote the syllabus unit or learning outcome codes you are covering in a "Syllabus alignment" line.`;
const NO_SYLLABUS_RULES = `
- No syllabus was attached. Base the content on the topic and grade level using standard curriculum expectations for that level.
- In the "Syllabus alignment" line write "No syllabus attached: aligned to typical outcomes for this level".`;
const FORMAT_RULES = `
- Use Markdown: "#" for the title, "##" for sections, "-" for bullet points, numbered lists for questions.
- Write every mathematical expression in LaTeX: inline maths between single dollar signs, for example $\\frac{d}{dx}[c \\cdot f(x)] = c \\cdot f'(x)$, and important equations on their own line between double dollar signs. Never write maths as plain text such as x^2 or 1/2.
- Use clear, age-appropriate English in a natural, human teacher's voice. Never use em dashes. Avoid stock phrases such as "crucial", "delve", "robust", "it is important to note". Do not include any preamble or closing remarks.
- Show the marks for every question in square brackets at the end of the question, for example [3 marks].
- In the answer key or mark scheme, number each answer like its question and write every step on its own line starting "Step 1:", "Step 2:" and so on, then a line "Answer: ..." with the final answer. Put marks in square brackets, for example [M1] or [A1]. Students are beginners, so show every step.
- Use a Markdown table (| column | column |) only when a table really helps, for example a frequency table.`;

const TEMPLATES = {
  lesson_plan: {
    label: 'Lesson plan',
    structure: `# Lesson Plan: <topic>
Syllabus alignment: <units / outcomes>
## Learning objectives (3 to 5, measurable)
## Prior knowledge
## Resources and materials
## Lesson timeline (table-like list: time, activity, teacher role, student role)
## Differentiation (support and extension)
## Assessment for learning (checks for understanding)
## Homework / follow-up`,
  },
  worksheet: {
    label: 'Worksheet',
    structure: `# Worksheet: <topic>
Syllabus alignment: <units / outcomes>
## Instructions
## Section A: Recall (5 questions)
## Section B: Application (5 questions)
## Section C: Challenge (2 questions)
## Answer key`,
  },
  classwork: {
    label: 'Classwork',
    structure: `# Classwork: <topic>
Syllabus alignment: <units / outcomes>
## Warm-up (2 questions)
## Guided practice (4 questions with worked hints)
## Independent practice (6 questions)
## Exit ticket (1 question)
## Answer key`,
  },
  homework: {
    label: 'Homework',
    structure: `# Homework: <topic>
Syllabus alignment: <units / outcomes>
## Instructions and due date placeholder
## Questions (8 questions, increasing difficulty)
## Answer key`,
  },
  quiz: {
    label: 'Quiz',
    structure: `# Quiz: <topic>
Syllabus alignment: <units / outcomes>
Time allowed: <minutes> | Total marks: <marks>
## Formulas (only if the students need them)
## Choose the correct answer
1. <question> [marks]
   (A) ... (B) ... (C) ... (D) ...
(8 to 10 multiple-choice questions covering every case of the topic, easy to medium)
## Answer key (the correct letter and a short step-by-step working for every question)`,
  },
  mock_exam: {
    label: 'Mock exam',
    structure: `# Mock Exam: <topic>
Syllabus alignment: <units / outcomes>
Time allowed: <minutes> | Total marks: <marks>
## Instructions to candidates
## Section A: Multiple choice (10 questions, 1 mark each, options A to D)
## Section B: Short answer (5 questions, marks shown in brackets)
## Section C: Extended response (2 questions, marks shown in brackets)
## Mark scheme (answer and mark allocation for every question)`,
  },
  midterm_exam: {
    label: 'Midterm exam',
    structure: `# Midterm Examination: <topic>
Syllabus alignment: <units covered up to mid-term>
Time allowed: <minutes> | Total marks: <marks>
## Instructions to candidates
## Section A: Multiple choice (15 questions)
## Section B: Short answer (6 questions)
## Section C: Extended response (2 questions)
## Mark scheme (answer and mark allocation for every question)`,
  },
  final_exam: {
    label: 'Final exam',
    structure: `# Final Examination: <topic>
Syllabus alignment: <all units>
Time allowed: <minutes> | Total marks: <marks>
## Instructions to candidates
## Section A: Multiple choice (20 questions)
## Section B: Short answer (8 questions)
## Section C: Extended response (3 questions)
## Mark scheme (answer and mark allocation for every question)`,
  },
  presentation: {
    label: 'Presentation',
    structure: `# <Short title of the lesson>
Course: <course or grade>
## Learning outcomes
- Understand <outcome 1>
- Understand <outcome 2>
(2 or 3 outcomes only. Every outcome starts with "Understand". Never use the word "Solve".)
## Starter (3 minutes)
Question: <a short, fun puzzle or question that pairs of students can answer in 3 minutes; it leads into today's topic>
Answer: <the answer>
## Key words
- **<word>**: <meaning in 12 words or fewer>
(3 to 5 key words)
## Real-life examples
- <one short sentence showing where this is used in daily life or at work>
(2 or 3 examples)
## Section 1: <first idea, matching learning outcome 1>
### Explanation
- <short point, 15 words or fewer>
(3 to 5 points)
### Example 1
Question: <question>
Step 1: <what to do, in a few words, with the maths>
Step 2: <next step>
Answer: <final answer with units>
### Example 2
(same layout as Example 1, a slightly different case)
### Your turn 1 (3 minutes)
Question: <a question like the examples for students to try in pairs>
Step 1: <step>
Answer: <answer>
### Summary
- <key point to remember>
(2 to 4 points)
## Section 2: <second idea, matching learning outcome 2>
(same layout as Section 1. Use one section per learning outcome.)
## Conclusion
- <main point of the whole lesson>
(3 to 5 points)
## Worksheet
### Question 1 (4 minutes)
Question: <question>
Step 1: <step>
Answer: <answer>
(4 to 6 questions from easy to hard that together cover every case taught. Each heading ends with its time in minutes.)`,
    rules: `
- The students are beginners. Show every example and every answer step by step, one small step per line, never just the final answer.
- Always use the simplest method a beginner can follow. Never use advanced methods or shortcuts.
- Keep every step short: a few words plus the maths. One idea per step.
- Write the lines "Question:", "Step 1:", "Step 2:" and "Answer:" exactly like this so each one can go on its own click in PowerPoint.
- Use short real-life contexts in examples where they help.
- Write in plain, natural classroom English. Never use em dashes.`,
  },
  presentation_outline: {
    label: 'Presentation outline',
    structure: `# <Presentation title>
Syllabus alignment: <units / outcomes>
## Slide 1: <title>
- <3 to 5 bullet points>
(repeat "## Slide N: <title>" for 8 to 12 slides; each slide gets bullets and one "Speaker note:" line)`,
  },
};

function buildPrompt({ contentType, topic, gradeLevel, extraInstructions, syllabusFileName, context, classMinutes, schoolTemplate }) {
  const t = TEMPLATES[contentType];
  if (!t) throw new Error(`Unknown content type: ${contentType}`);
  return `You are an experienced teacher in the GCC preparing a ${t.label.toLowerCase()}.
Topic: ${topic}
Grade / level: ${gradeLevel || (syllabusFileName ? 'as stated in the syllabus' : 'not specified, choose a sensible level for the topic')}

${classMinutes ? `Class time: the lesson lasts ${classMinutes} minutes. Fit every timing (starter, explanation, activities, worksheet questions) into ${classMinutes} minutes and show the minutes for each part. If the teacher's lesson plan gives its own timings, follow the lesson plan.
` : ''}${context ? `${context}
` : ''}${schoolTemplate ? `The teacher's school uses its own template for this material. The template's text is below in order (lines starting with # are headings, lines with | are table rows, {{...}} are fields filled in automatically):
--- SCHOOL TEMPLATE ---
${schoolTemplate.slice(0, 8000)}
--- END OF SCHOOL TEMPLATE ---
Follow the template exactly: use its section headings, in its order and with its wording, as the Markdown headings of your answer, and fill every section it asks for. Do not repeat the school name, logo text, header lines or {{...}} fields, because the template already prints them. Where the template has no place for something the material needs, use the AcademicFlow structure below for that part only.
AcademicFlow structure:
${t.structure}` : `Produce the ${t.label.toLowerCase()} using exactly this structure:
${t.structure}`}
Rules:${syllabusFileName ? SYLLABUS_RULES : NO_SYLLABUS_RULES}${FORMAT_RULES}${t.rules || ''}${extraInstructions ? `

The teacher's own instructions (follow every one of them; where they differ from the defaults above, the teacher's instructions win, for example the number of questions, sections, examples or minutes. Keep the same Markdown headings and the "Question:", "Step 1:" and "Answer:" line labels so the document still works in AcademicFlow):
${extraInstructions.trim()}` : ''}`;
}

module.exports = { TEMPLATES, buildPrompt };
