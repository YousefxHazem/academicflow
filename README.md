# AcademicFlow

[![CI](https://github.com/YousefxHazem/academicflow/actions/workflows/ci.yml/badge.svg)](https://github.com/YousefxHazem/academicflow/actions/workflows/ci.yml)

**Try it live:** https://academicflow-wmmx.onrender.com (sign in with any of the demo accounts on the login page. The free server sleeps when nobody is using it, so the first visit can take about a minute to wake up.)

AcademicFlow helps teachers spend less time on paperwork. A teacher picks what they need, like a lesson plan, a worksheet or a final exam, and the app writes it from their own syllabus and school template. The same platform also handles the day to day running of a school: attendance, leave, notices and problem reports.

Designed and built by **Yousef Hazem Abdulwahed** for schools and universities in Bahrain, as my graduation project (CSC426) at Applied Science University.

## Skills this project shows

- **Generative AI in a real product.** Uses the Claude API with PDF input and streaming, so the AI reads a teacher's actual syllabus and the answer appears line by line as it's written. It switches between Claude and Google Gemini, and falls back to offline content with no key.
- **Prompting with real context.** Every request is built from the syllabus, the term plan and the school's own Word template, so the output fits the class instead of being generic.
- **RAG with vector search.** "Ask AcademicFlow" answers a teacher's questions from their own term plans and saved materials. It splits them into passages, turns each one into an embedding vector, stores the vectors in MongoDB, and ranks passages by cosine similarity mixed with a BM25 keyword score. Claude then answers from the best passages only and cites each one. The embedding model runs inside Node with no extra API.
- **Full stack JavaScript.** React 19 and Vite, Node.js and Express, MongoDB with Mongoose, built and shipped by one developer.
- **Security.** JWT sign in with bcrypt, role based access for three roles, rate limiting, secure headers with helmet, and an audit log that can't be deleted.
- **Location features.** GPS clock in, with the distance to the school gate checked on the server using the Haversine formula.
- **Document generation.** Exports to PDF, Word and PowerPoint, and fills in each school's own Word template.
- **Arabic and English.** Full right to left support, plus dark mode and a phone friendly layout.
- **Testing and quality.** 156 automated tests, browser tests with Playwright, and a usability study with real users.
- **DevOps.** Runs anywhere with Docker and docker compose, and GitHub Actions runs the tests and builds the Docker image on every push. Deployed live on Render from a Dockerfile.
- **Easy to run.** One click start on Mac and Windows that downloads and sets up everything by itself.

![Teacher dashboard](docs/screenshots/teacher.png)

## Who uses it

**Teachers** make nine kinds of material with the Claude API: lesson plans, worksheets, classwork, homework, quizzes, and mock, midterm and final exams with mark schemes, plus presentations. Everything follows their syllabus, their term plan and their school's Word template, and downloads as PDF, Word or PowerPoint. They also clock in with GPS, ask for leave and report problems, with a photo if they want.

**School admins** keep the daily attendance register. They can correct a record, but only with a reason, and every correction goes into a log that can't be deleted. They approve leave, send notices and see who has read them, and manage timetables, resources and teacher accounts.

**The ministry** gets one view across every institution. Universities are compared with universities and schools with schools. When one place has spare projectors and another is short, AcademicFlow suggests moving them.

The whole app works in English and Arabic, on phones, in light or dark mode.

| Making material | School admin | Ministry |
|---|---|---|
| ![Make material](docs/screenshots/generate.png) | ![Admin overview](docs/screenshots/admin.png) | ![Ministry view](docs/screenshots/ministry.png) |

### Ask AcademicFlow (RAG)

A teacher can ask things like "When is the next test?" or "What do my plans say about integration by parts?" and get a short answer with numbered sources that link to the term plan week or library item they came from.

1. **Passages.** Each saved material and each week of a term plan is split into passages of about 900 characters, on paragraph and sentence boundaries, with a little overlap.
2. **Embeddings.** Every passage becomes a 256 number vector using [Model2Vec potion-base-8M](https://huggingface.co/minishlab/potion-base-8M), a small open model that runs inside Node.js in about 30 MB of memory. I wrote the tokenizer and loader myself and checked the vectors match the official Python library.
3. **Storage.** Passages and vectors live in MongoDB. They are only re-made when the material or plan changes.
4. **Search.** The question is embedded the same way and passages are ranked by cosine similarity, mixed with a BM25 keyword score so exact codes like "LO2" still count. Questions about dates also always get each course's list of tests and exams. Weak matches are dropped, and each teacher only ever searches their own passages.
5. **Answer.** Claude gets only the top passages and must cite them as [1], [2] and say so when the answer isn't there. Without an API key the app still shows the best passages.

![Ask AcademicFlow](docs/screenshots/ask.png)

## How well it works

All 156 automated tests, 25 end to end browser scenarios and 161 page checks pass. Pages load in under a third of a second, and AI material starts showing up after about one second. Four people from four different roles tried it and finished every task they started, with usability scores from 75 to 87.5. GPS clock in was the one place two of them needed help, so that's next on my list.

## Built with

React and Vite on the front end, Node.js and Express on the server, MongoDB with Mongoose. Sign in uses JSON Web Tokens and bcrypt, with role based access. AI material comes from the Claude API, which reads the syllabus PDF and streams the answer. Ask AcademicFlow uses retrieval augmented generation with Model2Vec embeddings stored in MongoDB. GPS clock in uses the browser's location and the Haversine formula. Exports use pdfkit and pptxgenjs, and charts use recharts.

## Run it

Open the **Start Here** folder and double click **Start on Mac** or **Start on Windows**. That's it. You don't need to install anything or type any commands.

The first start needs internet and takes a few minutes. If the computer has no Node.js, it downloads its own copy into the `runtime` folder, then installs the libraries, builds the site and sets up the database. After that it starts in a few seconds and works offline. The browser opens http://localhost:5000 on its own. Keep the window open while you use it and close it when you're done.

If your Mac says the file can't be opened, go to System Settings, then Privacy and Security, and click Open Anyway. On Windows, if you see "Windows protected your PC", click More info, then Run anyway.

Demo accounts all use the password `Password123!`, and the login page has buttons that fill them in for you.

| Role | Email |
|---|---|
| Teacher | teacher.asu@academicflow.bh |
| School admin | admin.asu@academicflow.bh |
| Ministry | ministry@academicflow.bh |

There are more schools too, like `teacher.isa`, `teacher.hamad` and `admin.isa`.

Anything you create is saved in the `data` folder. To go back to fresh demo data, run `npm run local:reset`.

**Seeing the AI without a key.** The demo teacher's library is full of real material that Claude wrote for each week's topic: lesson plans, worksheets, classwork, homework, quizzes, exams and presentations. If you ask for one of those topics without a key, you get Claude's saved version, streamed the same way. Try "Integration by parts", which has every kind of material saved. For real content, double click **Set AI Key** in the Start Here folder, paste a Claude or Google Gemini key, and start the app again. The key stays in `server/.env` on your computer and is never uploaded.

**GPS clock in.** If you aren't at the school, tick **Demo: use school location** on the Attendance page. To test the real check, sign in as an admin, open School settings and press **Use my current location as the gate**.

### Live demo on Render

The live link runs from `Dockerfile.render` and `render.yaml`. MongoDB starts inside the same container and the demo data is loaded fresh on every start, so visitors can't break anything for the next person.

### With Docker

If you have Docker, run this in the project folder:

```bash
docker compose up --build
```

Then open http://localhost:5000. Demo logins are in the table above. Your data is kept in a Docker volume between runs. To use the AI, put your key in a `.env` file next to `docker-compose.yml` (for example `ANTHROPIC_API_KEY=...`). The file is never uploaded.

## For developers

```bash
npm run install:all   # install the server and the client
npm run demo          # build the client and start with an in-memory database
npm run dev:api       # API on port 5000 with an in-memory database
npm run dev:web       # React with hot reload on http://localhost:5173
npm test              # server tests
```

To use your own MongoDB, copy `server/.env.example` to `server/.env` and fill in `MONGODB_URI`, a long random `JWT_SECRET` and, if you want, `ANTHROPIC_API_KEY`. Then run `npm run seed --prefix server` (this wipes the database) and `npm run build && npm start`. The `deploy` folder has a PM2 and nginx setup for a Linux server.

```
client/     React app: pages for each role, Arabic and English text
server/     Express API, Mongoose models, AI and export services, tests
tests-e2e/  browser tests
deploy/     PM2 and nginx config
Start Here/ one click start for Mac and Windows
```

## Licence

MIT, see [LICENSE](LICENSE).
