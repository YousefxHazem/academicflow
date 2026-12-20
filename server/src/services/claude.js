// Claude API integration (Anthropic Node.js SDK) with a built-in offline mock
// so the system can be demonstrated without an API key.
const { buildPrompt, TEMPLATES } = require('./templates');

let client = null;
function getClient() {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  if (!client) {
    const Anthropic = require('@anthropic-ai/sdk');
    client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return client;
}

const model = () => process.env.CLAUDE_MODEL || 'claude-haiku-4-5';

// PDFs to send with a request: a single Buffer (the syllabus) or a list of { buffer, title }
// (syllabus, the week's lesson plan, the course specification).
const pdfList = (pdfs, title) => (!pdfs ? [] : Buffer.isBuffer(pdfs) ? [{ buffer: pdfs, title }] : pdfs.filter((p) => p && p.buffer));

function buildMessages(params, pdfs, prompt) {
  const content = pdfList(pdfs, params.syllabusFileName || 'Syllabus').map((p) => ({
    type: 'document',
    source: { type: 'base64', media_type: 'application/pdf', data: p.buffer.toString('base64') },
    title: p.title || 'Document',
  }));
  content.push({ type: 'text', text: prompt || buildPrompt(params) });
  return [{ role: 'user', content }];
}

// One-off request that returns plain text (used to read a term plan). Returns null in offline mode.
async function complete(prompt, pdfs, { maxTokens = 8000 } = {}) {
  const c = getClient();
  if (c) {
    const msg = await c.messages.create({ model: model(), max_tokens: maxTokens, messages: buildMessages({}, pdfs, prompt) });
    return msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  }
  if (process.env.GEMINI_API_KEY) return (await geminiGenerate({ prompt }, pdfs)).text;
  return null;
}

/**
 * Generate content. onText (optional) receives text chunks as they stream in.
 * Returns { text, model }.
 */
async function generate(params, pdfBuffer, onText) {
  const c = getClient();
  if (!c && process.env.GEMINI_API_KEY) return geminiGenerate(params, pdfBuffer, onText);
  if (!c) return mockGenerate(params, onText);

  const stream = c.messages.stream({
    model: model(),
    max_tokens: 8000,
    messages: buildMessages(params, pdfBuffer),
  });
  if (onText) stream.on('text', onText);
  const final = await stream.finalMessage();
  const text = final.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return { text, model: final.model };
}

// Google Gemini (free tier key from aistudio.google.com), used when no Claude key is set.
// Streams over server-sent events; the syllabus PDF is sent inline.
// Google's free tier sometimes answers 503 (busy) or 429 (rate limit) for a few seconds.
// Each model is retried with growing waits; then a lighter model is tried. A missing model (404)
// skips straight to the next one. Retries only happen before any text has been streamed.
const sleep = (ms) => new Promise((r) => setTimeout(r, process.env.NODE_ENV === 'test' ? 0 : ms));
async function geminiGenerate(params, pdfBuffer, onText) {
  const models = [...new Set([process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'].filter(Boolean))];
  const waits = [2000, 4000];
  let last;
  for (const model of models) {
    for (let attempt = 0; attempt <= waits.length; attempt++) {
      try { return await geminiOnce(model, params, pdfBuffer, onText); } catch (e) {
        last = e;
        if (e.notFound) break;                       // try the next model
        if (!e.busy || e.streamed) throw e;          // real error, or text already sent
        if (attempt < waits.length) await sleep(waits[attempt]);
      }
    }
  }
  if (last?.notFound) throw Object.assign(new Error('No Gemini model is available for this key.'), { status: 502 });
  throw Object.assign(new Error('The AI service is busy right now. Your inputs are kept, press Try again in a minute.'), { status: 503, busy: true });
}
async function geminiOnce(model, params, pdfBuffer, onText) {
  const parts = pdfList(pdfBuffer).map((p) => ({ inline_data: { mime_type: 'application/pdf', data: p.buffer.toString('base64') } }));
  parts.push({ text: params.prompt || buildPrompt(params) });
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { maxOutputTokens: 8000 } }),
  });
  if (res.status === 404) throw Object.assign(new Error(`Gemini model ${model} not found`), { notFound: true, status: 502 });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    if ([429, 500, 503, 504].includes(res.status)) throw Object.assign(new Error(`Gemini busy (${res.status})`), { busy: true, status: 503 });
    const msg = res.status === 429 ? 'The free Gemini limit has been reached. Wait a minute and try again.'
      : res.status === 400 || res.status === 403 ? 'Gemini rejected the request. Check GEMINI_API_KEY in server/.env.'
      : `Gemini returned an error (${res.status}).`;
    const err = new Error(msg); err.status = 502; err.detail = detail.slice(0, 300); throw err;
  }
  let text = '', buf = '';
  const decoder = new TextDecoder();
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      try {
        const j = JSON.parse(line.slice(5));
        const t = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
        if (t) { text += t; if (onText) onText(t); }
        if (j.error) throw Object.assign(new Error(j.error.message || 'Gemini error'), { status: 502, streamed: Boolean(text), busy: j.error.code === 503 });
      } catch (err) { if (err.status) throw err; /* partial line, ignore */ }
    }
  }
  if (!text) throw Object.assign(new Error('Gemini returned no text. Try again.'), { status: 502 });
  return { text, model };
}

// Offline mode: no API key or no internet. Returns a correctly structured document.
// For the topic "integration by parts" it returns a full worked sample (used in the presentation).
const { SAMPLE_LESSON, SAMPLE_EXAM, SAMPLE_DECK, GENERIC } = require('./samples');
async function mockGenerate({ contentType, topic, gradeLevel }, onText) {
  const t = TEMPLATES[contentType];
  const saved = process.env.NODE_ENV === 'test' ? null : require('../savedAi').find(contentType, topic);
  if (saved) {
    // Real Claude output saved earlier for this topic: show it the same way, streamed.
    if (onText) {
      for (const chunk of saved.text.match(/[\s\S]{1,60}/g)) {
        onText(chunk);
        await new Promise((r) => setTimeout(r, process.env.NODE_ENV === 'test' ? 0 : 12));
      }
    }
    return { text: saved.text, model: `${saved.model} (saved)` };
  }
  const sections = t.structure.split('\n').filter((l) => l.startsWith('## ')).map((l) => l.replace(/<topic>/g, topic));
  let body;
  const rich = /integrat/i.test(topic);
  if (rich && contentType === 'lesson_plan') body = SAMPLE_LESSON(topic, gradeLevel);
  else if (rich && /exam/.test(contentType)) body = SAMPLE_EXAM(topic, gradeLevel).replace('# Mock Exam', `# ${t.label}`);
  else if (contentType === 'presentation') body = rich ? SAMPLE_DECK(topic, gradeLevel) : t.structure.replace(/<Short title of the lesson>/, topic).replace(/<course or grade>/, gradeLevel || 'Course');
  else if (contentType === 'presentation_outline') {
    const titles = ['Title', 'Why it matters', 'Key idea', 'Worked example', 'Common mistakes', 'Practice', 'Real-life link', 'Summary'];
    body = GENERIC(t.label, topic, gradeLevel, titles.map((x, i) => `## Slide ${i + 1}: ${x}`));
  } else body = GENERIC(t.label, topic, gradeLevel, sections);
  if (onText) {
    for (const chunk of body.match(/[\s\S]{1,40}/g)) {
      onText(chunk);
      await new Promise((r) => setTimeout(r, process.env.NODE_ENV === 'test' ? 0 : 18));
    }
  }
  return { text: body, model: 'offline-sample' };
}

const provider = () => (process.env.ANTHROPIC_API_KEY ? 'claude' : process.env.GEMINI_API_KEY ? 'gemini' : 'offline');
module.exports = { generate, complete, provider, isLive: () => provider() !== 'offline' };
