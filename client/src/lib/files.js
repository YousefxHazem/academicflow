// Reading teachers' files in the browser: Word documents become plain text (sent with the file so
// the AI can use it), and Excel or CSV timetables become rows. The libraries load only when needed.
export const isDocx = (f) => /\.docx$/i.test(f?.name || '') || f?.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const isPdf = (f) => /\.pdf$/i.test(f?.name || '') || f?.type === 'application/pdf';

export async function docxText(file) {
  const mammoth = await import('mammoth/mammoth.browser');
  const { value } = await (mammoth.default || mammoth).extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return value.replace(/\n{3,}/g, '\n\n').trim();
}

// Rows from the first sheet, with headers matched loosely (Teacher / Day / Period / Class / Subject / Room).
const KEYS = { teacher: /teacher|name|email|المعلم/i, day: /day|اليوم/i, period: /period|lesson|الحصة/i, className: /class|section|group|الصف|الشعبة/i, subject: /subject|course|المادة/i, room: /room|location|القاعة|الغرفة/i };
export async function sheetRows(file) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  return raw.map((r) => {
    const out = {};
    for (const [k, v] of Object.entries(r)) {
      const key = Object.keys(KEYS).find((x) => KEYS[x].test(k) && out[x] === undefined);
      if (key) out[key] = typeof v === 'string' ? v.trim() : v;
    }
    return out;
  }).filter((r) => r.teacher && r.day && r.period);
}

export function downloadText(name, text, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
