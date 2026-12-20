// Realistic sample outputs for the static demo (the real system calls Claude).
const SAMPLE_LESSON = (topic, grade) => `# Lesson Plan: ${topic}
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

const SAMPLE_EXAM = (topic, grade) => `# Mock Exam: ${topic}
Syllabus alignment: ${grade || 'Math 2'}, Unit 3 Techniques of Integration, Outcomes 3.1 to 3.3
Time allowed: 60 minutes | Total marks: 40

## Instructions to candidates
- Answer all questions. Show all working.
- Calculators are allowed unless a question says otherwise.

## Section A: Multiple choice
1. Which choice of $u$ is best for $\\int x e^{2x}\\,dx$? (A) $e^{2x}$ (B) $x$ (C) $2x$ (D) $x e^{2x}$ [1]
2. $\\int \\ln x\\,dx$ equals: (A) $\\frac{1}{x} + C$ (B) $x \\ln x + C$ (C) $x \\ln x - x + C$ (D) $\\ln x - x + C$ [1]
3. The integration by parts formula is: (A) $\\int u\\,dv = uv + \\int v\\,du$ (B) $\\int u\\,dv = uv - \\int v\\,du$ (C) $\\int u\\,dv = u'v'$ (D) $\\int u\\,dv = \\int u \\int dv$ [1]

## Section B: Short answer
1. Evaluate $\\int x \\cos x\\,dx$. [4]
2. Evaluate $\\int x e^{x}\\,dx$. [4]
3. Evaluate $\\int_{0}^{1} x e^{x}\\,dx$, giving an exact answer. [5]

## Section C: Extended response
1. Show that
$$\\int x^{2} e^{x}\\,dx = e^{x}\\left(x^{2} - 2x + 2\\right) + C$$
[8]
2. Let $I = \\int e^{x} \\sin x\\,dx$. Using integration by parts twice, show that
$$I = \\frac{1}{2} e^{x}\\left(\\sin x - \\cos x\\right) + C$$
[10]

## Mark scheme
- A1: B. A2: C. A3: B. [1 each]
- B1: $u = x$, $dv = \\cos x\\,dx \\Rightarrow x \\sin x + \\cos x + C$. [M1 correct u/dv, M1 formula, A2 answer]
- B2: $x e^{x} - e^{x} + C$. [M1, M1, A2]
- B3: $\\left[x e^{x} - e^{x}\\right]_{0}^{1} = 0 - (-1) = 1$. [M1, M1 limits, A3]
- C1: first pass $u = x^{2}$ gives $x^{2} e^{x} - 2\\int x e^{x}\\,dx$; second pass gives the result. [M2 each pass, A2, A2 simplification]
- C2: two passes return $I$ on the right side; $2I = e^{x}(\\sin x - \\cos x)$. [M2, M2, M2 rearranging, A4]
`;

const SAMPLE_DECK = (topic, grade) => `# Integration by parts
Course: ${grade || 'Math 2'}
## Learning outcomes
- Understand the integration by parts formula and where it comes from
- Understand how to choose u and dv using LIATE
- Understand how to use the formula to find integrals step by step
## Starter (3 minutes)
Question: Differentiate $y = x \\sin x$. Use the product rule: $\\frac{d}{dx}(uv) = u\\frac{dv}{dx} + v\\frac{du}{dx}$.
Answer: $\\frac{dy}{dx} = x\\cos x + \\sin x$
## Key words
- **Integral**: the reverse of differentiation, finding the original function
- **Product**: two functions multiplied together, like $x \\cdot e^{x}$
- **u and dv**: the two parts we split the product into
- **LIATE**: the order for choosing u: Log, Inverse, Algebra, Trig, Exponential
## Real-life examples
- Engineers use it to find the work done by a changing force.
- Electrical engineers use it to find the energy stored in a circuit over time.
## Section 1: The formula
### Explanation
- Integration by parts is used when we integrate a product of two functions.
- It comes from the product rule for differentiation.
- The formula is $\\int u\\,dv = uv - \\int v\\,du$.
- We choose u to differentiate and dv to integrate.
### Example 1
Question: Find $\\int x e^{x}\\,dx$.
Step 1: Choose $u = x$ and $dv = e^{x}\\,dx$
Step 2: Differentiate u: $du = dx$
Step 3: Integrate dv: $v = e^{x}$
Step 4: Use the formula: $\\int x e^{x}\\,dx = x e^{x} - \\int e^{x}\\,dx$
Step 5: Integrate the last part: $\\int e^{x}\\,dx = e^{x}$
Answer: $x e^{x} - e^{x} + C$
### Your turn 1 (3 minutes)
Question: Find $\\int x \\cos x\\,dx$.
Step 1: Choose $u = x$ and $dv = \\cos x\\,dx$
Step 2: $du = dx$ and $v = \\sin x$
Step 3: $\\int x\\cos x\\,dx = x\\sin x - \\int \\sin x\\,dx$
Answer: $x\\sin x + \\cos x + C$
### Summary
- Use integration by parts for a product of two functions.
- Remember $\\int u\\,dv = uv - \\int v\\,du$.
## Section 2: Using LIATE and limits
### Explanation
- Pick u as the function that comes first in LIATE.
- For a definite integral, put the limits into $uv$ and into the last integral.
- Always write each step on its own line.
### Example 2
Question: Find $\\int_{0}^{1} x e^{x}\\,dx$.
Step 1: From Example 1, $\\int x e^{x}\\,dx = x e^{x} - e^{x}$
Step 2: Put in the top limit: $1 \\cdot e^{1} - e^{1} = 0$
Step 3: Put in the bottom limit: $0 \\cdot e^{0} - e^{0} = -1$
Step 4: Subtract: $0 - (-1) = 1$
Answer: $1$
### Your turn 2 (3 minutes)
Question: Find $\\int \\ln x\\,dx$. Hint: write it as $\\int \\ln x \\cdot 1\\,dx$.
Step 1: Choose $u = \\ln x$ and $dv = 1\\,dx$
Step 2: $du = \\frac{1}{x}\\,dx$ and $v = x$
Step 3: $\\int \\ln x\\,dx = x\\ln x - \\int x \\cdot \\frac{1}{x}\\,dx$
Step 4: Simplify: $\\int 1\\,dx = x$
Answer: $x\\ln x - x + C$
### Summary
- LIATE tells us which part to call u.
- For limits, work out the top value minus the bottom value.
## Conclusion
- Integration by parts turns a hard integral into an easier one.
- The formula is $\\int u\\,dv = uv - \\int v\\,du$.
- Choose u with LIATE, then find du and v.
- Always add $+ C$ for an indefinite integral.
## Worksheet
### Question 1 (4 minutes)
Question: Find $\\int x e^{2x}\\,dx$.
Step 1: $u = x$, $dv = e^{2x}\\,dx$
Step 2: $du = dx$, $v = \\frac{1}{2}e^{2x}$
Step 3: $\\frac{1}{2}x e^{2x} - \\int \\frac{1}{2}e^{2x}\\,dx$
Answer: $\\frac{1}{2}x e^{2x} - \\frac{1}{4}e^{2x} + C$
### Question 2 (4 minutes)
Question: Find $\\int x \\sin x\\,dx$.
Step 1: $u = x$, $dv = \\sin x\\,dx$
Step 2: $du = dx$, $v = -\\cos x$
Step 3: $-x\\cos x + \\int \\cos x\\,dx$
Answer: $-x\\cos x + \\sin x + C$
### Question 3 (5 minutes)
Question: Find $\\int_{0}^{\\pi} x \\sin x\\,dx$.
Step 1: From Question 2, $\\int x\\sin x\\,dx = -x\\cos x + \\sin x$
Step 2: Top limit: $-\\pi\\cos\\pi + \\sin\\pi = \\pi$
Step 3: Bottom limit: $0$
Answer: $\\pi$
### Question 4 (6 minutes)
Question: Find $\\int x^{2} e^{x}\\,dx$.
Step 1: $u = x^{2}$, $dv = e^{x}\\,dx$, so $du = 2x\\,dx$ and $v = e^{x}$
Step 2: $x^{2}e^{x} - \\int 2x e^{x}\\,dx$
Step 3: From Example 1, $\\int 2x e^{x}\\,dx = 2(x e^{x} - e^{x})$
Answer: $e^{x}(x^{2} - 2x + 2) + C$
`;

const GENERIC = (label, topic, grade, sections) => `# ${label}: ${topic}
Syllabus alignment: ${grade || 'Course syllabus'}, unit covering "${topic}"

${sections.map((s, i) => `${s}\n- Point ${i + 1}.1 on ${topic}, linked to the uploaded syllabus.\n- Point ${i + 1}.2 with a real-life Bahrain example.\n`).join('\n')}
_Offline sample. With an API key and internet, Claude writes this from the uploaded syllabus._
`;
module.exports = { SAMPLE_DECK, SAMPLE_LESSON, SAMPLE_EXAM, GENERIC };
