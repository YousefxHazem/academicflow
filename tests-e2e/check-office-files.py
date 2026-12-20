# Word/PowerPoint check after LibreOffice conversion: overlapping words, words off the page,
# blank pages, and (Word) the answer key starting on its own page with no answers in student copies.
import subprocess, re, sys, glob, html
IGNORE = re.compile(r"^(Press|space|to|show|the|answer|\d:\d\d|Time's|up|\d+|minutes?)$")
def boxes(pdf):
    out = subprocess.run(['pdftotext', '-bbox', pdf, '-'], capture_output=True, text=True).stdout
    pages = []
    for p in re.findall(r'<page width="([\d.]+)" height="([\d.]+)">(.*?)</page>', out, re.S):
        w, h, body = float(p[0]), float(p[1]), p[2]
        words = [(float(a), float(b), float(c), float(d), html.unescape(t)) for a, b, c, d, t in re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', body)]
        pages.append((w, h, words))
    return pages
bad = 0
for pdf in sorted(glob.glob('pdf/*.pdf')):
    pages = boxes(pdf); issues = []
    deck = 'deck' in pdf
    for i, (w, h, words) in enumerate(pages):
        if not words: issues.append(f'page {i+1} is blank')
        for (x0, y0, x1, y1, t) in words:
            if x0 < 2 or y0 < 2 or x1 > w - 2 or y1 > h - 2: issues.append(f'page {i+1}: "{t}" off the page')
        ws = [x for x in words if not (deck and IGNORE.match(x[4]))]
        for a in range(len(ws)):
            for b in range(a + 1, len(ws)):
                A, B = ws[a], ws[b]
                ix = min(A[2], B[2]) - max(A[0], B[0]); iy = min(A[3], B[3]) - max(A[1], B[1])
                if A[4] in '∫∑∏' or B[4] in '∫∑∏': continue  # limits sit under/over the integral sign by design
                if ix > 1.5 and iy > 2.0: issues.append(f'page {i+1}: "{A[4]}" overlaps "{B[4]}"')
    text = subprocess.run(['pdftotext', pdf, '-'], capture_output=True, text=True).stdout
    if pdf.endswith('-s.pdf') and re.search(r'(Answer key|Mark scheme)', text): issues.append('student copy contains the answer key')
    if pdf.endswith('-t.pdf') and not deck:
        for i, (_, _, words) in enumerate(pages):
            t = ' '.join(x[4] for x in words)
            if re.search(r'Answer key|Mark scheme', t) and not re.match(r'^\s*(Answer key|Mark scheme)', t): issues.append(f'answer key does not start its page (page {i+1})')
    print(f'{pdf}: {len(pages)} pages, {len(issues)} issues'); bad += len(issues)
    for x in issues[:6]: print('   ', x)
print('TOTAL', bad)
