# Visits every page for every role, language, screen size and theme. Reports page errors, console
# errors, failed requests, sideways scrolling and text that overlaps other text.
import json, urllib.request, sys
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:5000'
def api(path, tok=None, data=None):
    h = {'Content-Type': 'application/json'}
    if tok: h['Authorization'] = 'Bearer ' + tok
    r = urllib.request.Request(BASE + '/api' + path, data=json.dumps(data).encode() if data else None, headers=h)
    return json.load(urllib.request.urlopen(r))
tok = {r: api('/auth/login', data={'email': e, 'password': 'Password123!'})['token'] for r, e in [('teacher', 'teacher.asu@academicflow.bh'), ('admin', 'admin.asu@academicflow.bh'), ('ministry', 'ministry@academicflow.bh')]}
# make sure there is one item of each kind to open
items = api('/content', tok['teacher'])['items']
course = api('/courses', tok['teacher'])['courses'][0]['_id']
exam = next((i['_id'] for i in items if i['contentType'] != 'presentation'), None)
pres = next((i['_id'] for i in items if i['contentType'] == 'presentation'), None)
ROUTES = {
    'teacher': ['/teacher', '/teacher/generate', '/teacher/library', f'/teacher/library/{exam}', f'/teacher/library/{pres}', '/teacher/courses', f'/teacher/courses/{course}', '/teacher/calendar', '/teacher/attendance', '/teacher/leave', '/teacher/problems'],
    'admin': ['/admin', '/admin/attendance', '/admin/leave', '/admin/problems', '/admin/teachers', '/admin/resources', '/admin/settings', '/admin/timetables', '/admin/plans'],
    'ministry': ['/ministry', '/ministry/resources'],
    'none': ['/login'],
}
OVERLAP_JS = r"""() => {
  const out = []; const nodes = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const n = walker.currentNode; if (!n.textContent.trim()) continue;
    const el = n.parentElement; if (!el) continue;
    if (el.closest('.katex, svg, .modal-bg, .toast, .sr-only, .s-cover, .tt-add, [aria-hidden="true"], .thumb, .spine, .skel')) continue;
    const st = getComputedStyle(el); if (st.visibility === 'hidden' || st.opacity === '0' || st.display === 'none') continue;
    const r = document.createRange(); r.selectNodeContents(n);
    // text scrolled out of sight inside a scrolling list is not visible, so it cannot overlap
    let clip = el.parentElement, hiddenByScroll = false;
    while (clip && clip !== document.body) { const cs = getComputedStyle(clip); if (/(auto|scroll|hidden)/.test(cs.overflowY + cs.overflowX)) { const cr = clip.getBoundingClientRect(), tr = r.getBoundingClientRect(); if (tr.bottom <= cr.top + 1 || tr.top >= cr.bottom - 1 || tr.right <= cr.left + 1 || tr.left >= cr.right - 1) hiddenByScroll = true; break; } clip = clip.parentElement; }
    if (hiddenByScroll) continue;
    for (const b of r.getClientRects()) if (b.width > 2 && b.height > 2 && b.bottom > 0 && b.top < innerHeight * 3) nodes.push({ b, el, t: n.textContent.trim().slice(0, 30) });
  }
  for (let i = 0; i < nodes.length && out.length < 8; i++) for (let j = i + 1; j < nodes.length; j++) {
    const A = nodes[i], B = nodes[j]; if (A.el === B.el) continue;
    // something drawn on top on purpose (dropdowns, sticky bars) is skipped by checking which is on top
    const ix = Math.min(A.b.right, B.b.right) - Math.max(A.b.left, B.b.left), iy = Math.min(A.b.bottom, B.b.bottom) - Math.max(A.b.top, B.b.top);
    if (ix > 3 && iy > 4) {
      const fixedA = A.el.closest('.tabbar, .mobile-bar, .dl-menu, .side'), fixedB = B.el.closest('.tabbar, .mobile-bar, .dl-menu, .side');
      if (fixedA !== fixedB && (fixedA || fixedB)) continue;
      out.push(`"${A.t}" / "${B.t}"`);
      if (out.length >= 8) break;
    }
  }
  return out;
}"""
results = []
with sync_playwright() as p:
    b = p.chromium.launch()
    combos = [('en', 'light', 1440, 900), ('ar', 'light', 1440, 900), ('en', 'light', 390, 844), ('ar', 'light', 390, 844), ('en', 'dark', 1440, 900)]
    for role, routes in ROUTES.items():
        for lang, theme, w, h in combos:
            ctx = b.new_context(viewport={'width': w, 'height': h}, timezone_id='Asia/Bahrain')
            pg = ctx.new_page()
            for route in routes:
                errs, bad = [], []
                pg.on('pageerror', lambda e: errs.append(str(e)[:120]))
                pg.on('console', lambda m: errs.append(m.text[:120]) if m.type == 'error' else None)
                pg.on('response', lambda r: bad.append(f'{r.status} {r.url[len(BASE):]}') if r.status >= 400 and '/api/' in r.url else None)
                pg.goto(BASE + '/login')
                pg.evaluate(f"()=>{{localStorage.setItem('af_lang','{lang}');localStorage.setItem('af_theme','{theme}');" + (f"localStorage.setItem('af_token','{tok[role]}')" if role != 'none' else "localStorage.removeItem('af_token')") + "}")
                pg.goto(BASE + route); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(500)
                over = pg.evaluate('() => document.documentElement.scrollWidth - innerWidth')
                ov = pg.evaluate(OVERLAP_JS)
                issues = []
                if errs: issues.append('errors: ' + '; '.join(errs[:3]))
                if bad: issues.append('failed: ' + ', '.join(bad[:3]))
                if over > 1: issues.append(f'scrolls sideways by {over}px')
                if ov: issues.append('overlap: ' + ' | '.join(ov[:4]))
                results.append((role, route.replace(str(exam), ':exam').replace(str(pres), ':pres').replace(course, ':course'), f'{lang}-{theme}-{w}', issues))
                pg.remove_listener('pageerror', pg.listeners('pageerror')[0]) if hasattr(pg, 'listeners') else None
            ctx.close()
    b.close()
bad = [r for r in results if r[3]]
print(f'{len(results)} page views, {len(bad)} with issues')
for r in bad: print(f'{r[0]:8} {r[1]:28} {r[2]:16} ' + ' || '.join(r[3]))
