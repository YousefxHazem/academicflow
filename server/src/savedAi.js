// Real material written by Claude, made once with an API key and saved in
// src/demo/savedMaterials.json. Without a key, the demo library and the offline
// generator use these instead of placeholder text, so the AI work can still be seen.
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'demo', 'savedMaterials.json');
let cache = null;
const load = () => {
  if (cache) return cache;
  cache = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
  return cache;
};
const key = (contentType, topic) => `${contentType}|${String(topic || '').trim().toLowerCase()}`;

// The saved Claude text for this kind of material and topic, or null.
const find = (contentType, topic) => load()[key(contentType, topic)] || null;

// Swap placeholder text in demo library items for the saved Claude text.
async function applyToLibrary({ log = () => {} } = {}) {
  const { ContentItem } = require('./models');
  const items = await ContentItem.find({ model: 'offline-sample' }).select('contentType topic');
  let n = 0;
  for (const it of items) {
    const s = find(it.contentType, it.topic);
    if (!s) continue;
    await ContentItem.updateOne({ _id: it._id }, { $set: { contentText: s.text, model: s.model } });
    n += 1;
  }
  if (n) log(`Demo library: ${n} materials written by Claude`);
  return n;
}

module.exports = { find, applyToLibrary };
