// Saves an AI key into server/.env so content generation uses a real model.
// Run with "Set AI key.command" (Mac) or "Set AI key.bat" (Windows), or: npm run setkey
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const envPath = path.join(__dirname, '..', '.env');
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((r) => rl.question(q, (a) => r(a.trim())));

function save(name, value) {
  const lines = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8').split(/\r?\n/) : [];
  const keep = lines.filter((l) => l && !/^(GEMINI_API_KEY|ANTHROPIC_API_KEY)=/.test(l));
  if (value) keep.push(`${name}=${value}`);
  fs.writeFileSync(envPath, keep.join('\n') + '\n');
}

async function checkGemini(key) {
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': key } });
    return r.ok ? 'ok' : r.status === 400 || r.status === 403 ? 'bad' : 'unknown';
  } catch { return 'offline'; }
}

(async () => {
  console.log('\nAcademicFlow: set the AI key for content generation');
  console.log('Paste your key and press Enter. Claude keys start with sk-ant. Any other key is treated as a Google Gemini key (AIza... or AQ...).');
  console.log('Leave it empty and press Enter to go back to offline sample mode.\n');
  const key = await ask('Key: ');
  if (!key) {
    save(null, null);
    console.log('\nKey removed. AcademicFlow will use offline sample content.');
  } else if (key.startsWith('sk-ant')) {
    save('ANTHROPIC_API_KEY', key);
    console.log('\nSaved as a Claude key.');
  } else if (key.length >= 20 && !/\s/.test(key)) {
    save('GEMINI_API_KEY', key);
    const status = await checkGemini(key);
    console.log({ ok: '\nSaved. Google accepted the key.', bad: '\nSaved, but Google rejected this key. Check you copied all of it and run this again.',
      offline: '\nSaved. Could not reach Google to test it (no internet?). It will be used when you are online.', unknown: '\nSaved.' }[status]);
  } else {
    console.log('\nThat does not look like a complete key (too short or contains spaces). Nothing was saved.');
    rl.close(); process.exitCode = 1; return;
  }
  console.log('Close AcademicFlow if it is running and start it again for the change to take effect.\n');
  rl.close();
})();
