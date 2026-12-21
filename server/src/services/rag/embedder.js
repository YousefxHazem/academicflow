// Turns text into vectors (embeddings) so AcademicFlow can find passages by meaning, not just by words.
// Uses Model2Vec potion-base-8M, a small open embedding model (MIT licence) that runs inside Node
// with no API key, no GPU and only about 30 MB of memory. The model files are downloaded the first
// time they are needed and kept in server/models/. If they can't be loaded, search falls back to
// keyword matching, so the feature still works offline.
const fs = require('fs');
const path = require('path');

const MODEL = 'minishlab/potion-base-8M';
const DIR = process.env.RAG_MODEL_DIR || path.join(__dirname, '..', '..', '..', 'models', 'potion-base-8M');
const FILES = ['tokenizer.json', 'model.safetensors'];

let loading = null;

async function download() {
  fs.mkdirSync(DIR, { recursive: true });
  for (const f of FILES) {
    const dest = path.join(DIR, f);
    if (fs.existsSync(dest)) continue;
    const res = await fetch(`https://huggingface.co/${MODEL}/resolve/main/${f}`);
    if (!res.ok) throw new Error(`Could not download ${f} (${res.status})`);
    const tmp = `${dest}.part`;
    fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
    fs.renameSync(tmp, dest);
  }
}

// Reads the embedding table from a .safetensors file: an 8 byte header length, a JSON header, then raw floats.
function readSafetensors(file) {
  const buf = fs.readFileSync(file);
  const n = Number(buf.readBigUInt64LE(0));
  const header = JSON.parse(buf.subarray(8, 8 + n).toString('utf8'));
  const meta = header.embeddings || Object.values(header).find((v) => v && v.shape);
  if (!meta || meta.dtype !== 'F32') throw new Error('Unexpected embedding file');
  const [start, end] = meta.data_offsets;
  const bytes = buf.subarray(8 + n + start, 8 + n + end);
  const table = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  return { table, rows: meta.shape[0], dim: meta.shape[1] };
}

// ---- BERT WordPiece tokenizer (the format of the model's tokenizer.json) ----
const isPunct = (ch) => {
  const c = ch.codePointAt(0);
  if ((c >= 33 && c <= 47) || (c >= 58 && c <= 64) || (c >= 91 && c <= 96) || (c >= 123 && c <= 126)) return true;
  return /\p{P}/u.test(ch);
};
const isCjk = (c) => (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || (c >= 0x20000 && c <= 0x2a6df)
  || (c >= 0xf900 && c <= 0xfaff) || (c >= 0x2f800 && c <= 0x2fa1f);

function basicTokens(text) {
  let s = '';
  for (const ch of String(text)) {
    const c = ch.codePointAt(0);
    if (c === 0 || c === 0xfffd || /\p{Cc}/u.test(ch) && !/\s/.test(ch)) continue;
    s += isCjk(c) ? ` ${ch} ` : ch;
  }
  s = s.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '');
  const out = [];
  for (const word of s.split(/\s+/)) {
    if (!word) continue;
    let cur = '';
    for (const ch of word) {
      if (isPunct(ch)) { if (cur) out.push(cur); out.push(ch); cur = ''; } else cur += ch;
    }
    if (cur) out.push(cur);
  }
  return out;
}

function makeTokenizer(json) {
  const { vocab, unk_token: unk = '[UNK]', continuing_subword_prefix: pre = '##', max_input_chars_per_word: maxChars = 100 } = json.model;
  const unkId = vocab[unk];
  return (text) => {
    const ids = [];
    for (const word of basicTokens(text)) {
      const chars = [...word];
      if (chars.length > maxChars) continue;
      const pieces = [];
      let start = 0, bad = false;
      while (start < chars.length) {
        let end = chars.length, found = null;
        while (start < end) {
          const sub = (start > 0 ? pre : '') + chars.slice(start, end).join('');
          if (vocab[sub] !== undefined) { found = vocab[sub]; break; }
          end -= 1;
        }
        if (found === null) { bad = true; break; }
        pieces.push(found);
        start = end;
      }
      if (!bad) ids.push(...pieces);
    }
    return ids.filter((id) => id !== unkId);
  };
}

async function load() {
  if (process.env.RAG_EMBEDDINGS === 'off') return null;
  if (!loading) {
    loading = (async () => {
      if (!FILES.every((f) => fs.existsSync(path.join(DIR, f)))) await download();
      const tokenize = makeTokenizer(JSON.parse(fs.readFileSync(path.join(DIR, 'tokenizer.json'), 'utf8')));
      const { table, rows, dim } = readSafetensors(path.join(DIR, 'model.safetensors'));
      return { tokenize, table, rows, dim };
    })().catch((e) => { console.warn(`Embeddings unavailable, using keyword search: ${e.message}`); return null; });
  }
  return loading;
}

// One unit-length vector per text: the average of the word-piece vectors, as Model2Vec does.
function embedWith(m, text) {
  const ids = m.tokenize(text).filter((id) => id < m.rows);
  const v = new Float32Array(m.dim);
  if (!ids.length) return v;
  for (const id of ids) {
    const o = id * m.dim;
    for (let j = 0; j < m.dim; j += 1) v[j] += m.table[o + j];
  }
  let norm = 0;
  for (let j = 0; j < m.dim; j += 1) { v[j] /= ids.length; norm += v[j] * v[j]; }
  norm = Math.sqrt(norm) || 1;
  for (let j = 0; j < m.dim; j += 1) v[j] /= norm;
  return v;
}

// Returns an array of vectors, or null when the model isn't available.
async function embed(texts) {
  const m = await load();
  if (!m) return null;
  return texts.map((t) => embedWith(m, t));
}

const cosine = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 1) s += a[i] * b[i]; return s; };

module.exports = { embed, cosine, basicTokens, MODEL, available: async () => Boolean(await load()) };
