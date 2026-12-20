// Realistic sample outputs for the static demo (the real system calls Claude).
export const SAMPLE_LESSON = (topic, grade) => `# Lesson Plan: ${topic}
Syllabus alignment: ${grade || 'Math 2'}, Unit 3 Techniques of Integration, Outcome 3.2 "Evaluate integrals using integration by parts"

## Learning objectives
- State the integration by parts formula and explain where it comes from (the product rule).
- Choose u and dv correctly using the LIATE guideline.
- Evaluate integrals such as ∫x eˣ dx and ∫x cos x dx in one step.
- Apply the method twice for integrals such as ∫x² eˣ dx.

## Prior knowledge
- Product rule for differentiation.
- Standard integrals of eˣ, sin x, cos x and 1/x.

## Resources and materials
- Whiteboard and projector, this lesson's worksheet, graphing calculator (optional).

## Lesson timeline
- 0 to 5 min: Warm-up. Students differentiate x·sin x and discuss the result.
- 5 to 15 min: Derive ∫u dv = uv − ∫v du from the product rule together.
- 15 to 25 min: Worked examples ∫x eˣ dx and ∫ln x dx, with the LIATE table on the board.
- 25 to 40 min: Pairs complete worksheet Section B while the teacher circulates.
- 40 to 45 min: Exit ticket and summary.

## Differentiation
- Support: a partially completed u, du, v, dv table for each question.
- Extension: ∫eˣ sin x dx (the "loop" case that returns to the original integral).

## Assessment for learning
- Mini whiteboards: students show their choice of u before integrating.
- Exit ticket: evaluate ∫x cos x dx.

## Homework / follow-up
- Worksheet Section C, questions 1 and 2.
`;

export const SAMPLE_EXAM = (topic, grade) => `# Mock Exam: ${topic}
Syllabus alignment: ${grade || 'Math 2'}, Unit 3 Techniques of Integration, Outcomes 3.1 to 3.3
Time allowed: 60 minutes | Total marks: 40

## Instructions to candidates
- Answer all questions. Show all working.
- Calculators are allowed unless a question says otherwise.

## Section A: Multiple choice
1. Which choice of u is best for ∫x e^(2x) dx? (A) e^(2x) (B) x (C) 2x (D) x e^(2x) [1]
2. ∫ln x dx equals: (A) 1/x + C (B) x ln x + C (C) x ln x − x + C (D) ln x − x + C [1]
3. The integration by parts formula is: (A) ∫u dv = uv + ∫v du (B) ∫u dv = uv − ∫v du (C) ∫u dv = u'v' (D) ∫u dv = ∫u ∫dv [1]

## Section B: Short answer
1. Evaluate ∫x cos x dx. [4]
2. Evaluate ∫x eˣ dx. [4]
3. Evaluate ∫₀¹ x eˣ dx, giving an exact answer. [5]

## Section C: Extended response
1. Show that ∫x² eˣ dx = eˣ(x² − 2x + 2) + C. [8]
2. Let I = ∫eˣ sin x dx. Using integration by parts twice, show that I = ½eˣ(sin x − cos x) + C. [10]

## Mark scheme
- A1: B. A2: C. A3: B. [1 each]
- B1: u = x, dv = cos x dx → x sin x + cos x + C. [M1 correct u/dv, M1 formula, A2 answer]
- B2: x eˣ − eˣ + C. [M1, M1, A2]
- B3: [x eˣ − eˣ]₀¹ = 0 − (−1) = 1. [M1, M1 limits, A3]
- C1: first pass u = x² gives x² eˣ − 2∫x eˣ dx; second pass gives the result. [M2 each pass, A2, A2 simplification]
- C2: two passes return I on the right side; 2I = eˣ(sin x − cos x). [M2, M2, M2 rearranging, A4]
`;

export const GENERIC = (label, topic, grade, sections) => `# ${label}: ${topic}
Syllabus alignment: ${grade || 'Course syllabus'}, unit covering "${topic}"

${sections.map((s, i) => `${s}\n- Point ${i + 1}.1 on ${topic}, linked to the uploaded syllabus.\n- Point ${i + 1}.2 with a real-life Bahrain example.\n`).join('\n')}
_Static demo: the full system generates this with Claude from your syllabus PDF._
`;
