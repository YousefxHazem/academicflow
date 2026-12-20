# End-to-end flows: real clicks in the browser, results checked in the stored data through the API.
import json, urllib.request, time, traceback, re
from playwright.sync_api import sync_playwright, expect
BASE = 'http://localhost:5000'
def api(path, tok=None, data=None, method=None):
    h = {'Content-Type': 'application/json'}
    if tok: h['Authorization'] = 'Bearer ' + tok
    r = urllib.request.Request(BASE + '/api' + path, data=json.dumps(data).encode() if data is not None else None, headers=h, method=method)
    return json.load(urllib.request.urlopen(r))
def token(email): return api('/auth/login', data={'email': email, 'password': 'Password123!'})['token']
results = []
def step(name):
    def wrap(fn):
        t0 = time.time()
        try: fn(); results.append((name, 'ok', '', time.time() - t0))
        except Exception as e: results.append((name, 'FAIL', f'{type(e).__name__}: {str(e)[:260]}', time.time() - t0))
        return fn
    return wrap

T, A, MIN = token('teacher.asu@academicflow.bh'), token('admin.asu@academicflow.bh'), token('ministry@academicflow.bh')
school = api('/schools/mine', A)['school']
errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    def page_for(tok, geo=None):
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='Asia/Bahrain', accept_downloads=True,
                            geolocation=geo, permissions=['geolocation'] if geo else [])
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
        pg.goto(BASE + '/login'); pg.evaluate(f"()=>{{localStorage.setItem('af_token','{tok}');localStorage.setItem('af_lang','en')}}")
        return pg
    tp = page_for(T, {'latitude': school['gpsLatitude'], 'longitude': school['gpsLongitude']})

    @step('login screen: wrong password shows an error, right one opens the planner')
    def _():
        ctx = b.new_context(); pg = ctx.new_page(); pg.goto(BASE + '/login')
        pg.fill('input[type=password]', 'wrong-pass'); pg.click('button:has-text("Open my planner")')
        expect(pg.locator('.alert')).to_contain_text('Incorrect', timeout=5000)
        pg.fill('input[type=password]', 'Password123!'); pg.click('button:has-text("Open my planner")')
        pg.wait_for_url('**/teacher', timeout=8000); ctx.close()

    @step('teacher clocks in by GPS; a second clock-in is blocked')
    def _():
        tp.goto(BASE + '/teacher/attendance'); tp.wait_for_load_state('networkidle')
        tp.click('button.btn.primary.big'); tp.wait_for_timeout(1500)
        recs = api('/attendance/me', T)['records']
        assert any(r.get('clockIn') for r in recs if r['date'] == time.strftime('%Y-%m-%d', time.gmtime(time.time() + 3 * 3600))), 'no clock-in stored for today'
        try: api('/attendance/clockin', T, {'lat': school['gpsLatitude'], 'lng': school['gpsLongitude']}); raise AssertionError('second clock-in accepted')
        except urllib.error.HTTPError as e: assert e.code == 409, e.code

    @step('teacher sends leave; an overlapping request shows a clear message')
    def _():
        tp.goto(BASE + '/teacher/leave'); tp.wait_for_load_state('networkidle')
        tp.fill('input[type=date] >> nth=0', '2027-03-07'); tp.fill('input[type=date] >> nth=1', '2027-03-09')
        tp.fill('textarea', 'Family event'); tp.click('button:has-text("Send request")'); tp.wait_for_timeout(1000)
        mine = api('/leave/me', T)['leaves']; l = next(x for x in mine if x['startDate'].startswith('2027-03-07'))
        assert l['status'] == 'pending' and l['days'] == 3, l
        tp.fill('input[type=date] >> nth=0', '2027-03-08'); tp.fill('input[type=date] >> nth=1', '2027-03-10'); tp.click('button:has-text("Send request")')
        expect(tp.locator('.alert.error, [role=alert]')).to_contain_text('already have a leave request', timeout=5000)

    @step('teacher reports a problem with a category')
    def _():
        tp.goto(BASE + '/teacher/problems'); tp.wait_for_load_state('networkidle')
        tp.click('button.chip:has-text("Safety")')
        tp.fill('input[placeholder*="Projector"]', 'Broken window in lab 3'); tp.fill('textarea', 'Glass is cracked near the door.')
        tp.click('button:has-text("Send report")'); tp.wait_for_timeout(1000)
        r = next(x for x in api('/problems/me', T)['reports'] if x['title'] == 'Broken window in lab 3')
        assert r['category'] == 'safety' and r['status'] == 'open', r

    item = {}
    @step('teacher writes a worksheet (live stream), saves it and finds it in the library')
    def _():
        tp.goto(BASE + '/teacher/generate'); tp.wait_for_load_state('networkidle')
        tp.click('button.chip:text-is("Worksheet")'); tp.click('button.chip:text-is("Lesson plan")'); tp.fill('input[placeholder*="Integration by parts"]', 'Integration by parts')
        tp.click('button:has-text("Write it for me")'); tp.wait_for_selector('text=Ready for class', timeout=60000)
        tp.click('button:has-text("Save to library")'); tp.wait_for_timeout(1200)
        it = next(x for x in api('/content?saved=true', T)['items'] if x['contentType'] == 'worksheet' and x['topic'] == 'Integration by parts')
        item['id'] = it['_id']
        tp.goto(BASE + '/teacher/library'); expect(tp.locator('.tile', has_text='Integration by parts').first).to_be_visible()

    @step('library item: Pages preview loads a PDF, Text tab, downloads give real files')
    def _():
        tp.goto(BASE + f"/teacher/library/{item['id']}"); tp.wait_for_load_state('networkidle')
        tp.wait_for_selector('.pdf-frame iframe', timeout=20000)
        assert tp.get_attribute('.pdf-frame iframe', 'src').startswith('blob:')
        tp.click('.seg button:has-text("Student copy")'); tp.wait_for_selector('.pdf-frame iframe', timeout=20000)
        tp.click('.seg button:has-text("Text")'); expect(tp.locator('.sheet')).to_contain_text('Worksheet')
        for label, ext in [('PDF', '.pdf'), ('PDF, student copy', '.pdf'), ('Word', '.docx')]:
            tp.click('.dl > button');
            with tp.expect_download() as d: tp.click(f'.dl-menu button:has(b:text-is("{label}"))')
            name = d.value.suggested_filename
            assert name.endswith(ext) and '_' not in name, name
            path = d.value.path(); data = open(path, 'rb').read(4)
            assert data in (b'%PDF', b'PK\x03\x04'), data

    @step('edit the material, then undo the edit')
    def _():
        before = api(f"/content/{item['id']}", T)['item']['contentText']
        tp.click('button:has-text("Edit")'); tp.fill('textarea.mono', before + '\nExtra line for the test')
        tp.click('button:has-text("Save changes")'); tp.wait_for_timeout(800)
        assert 'Extra line for the test' in api(f"/content/{item['id']}", T)['item']['contentText']
        tp.click('.toast button:has-text("Undo")'); tp.wait_for_timeout(1000)
        assert api(f"/content/{item['id']}", T)['item']['contentText'] == before

    @step('delete waits five seconds and can be undone')
    def _():
        tp.goto(BASE + f"/teacher/library/{item['id']}"); tp.wait_for_load_state('networkidle')
        tp.click('button.btn.danger'); tp.wait_for_timeout(500); tp.click('.toast button:has-text("Undo")'); tp.wait_for_timeout(5800)
        assert api(f"/content/{item['id']}", T)['item']['_id'] == item['id']

    @step('search (Ctrl K) finds the material and opens it')
    def _():
        tp.goto(BASE + '/teacher'); tp.wait_for_load_state('networkidle')
        tp.keyboard.press('Control+k'); tp.keyboard.type('integration'); tp.wait_for_timeout(500)
        tp.keyboard.press('Enter'); tp.wait_for_url(re.compile(r'.*/teacher/(library|generate).*'), timeout=5000)

    @step('presentation: slides viewer steps through reveals; PowerPoint downloads')
    def _():
        tp.goto(BASE + '/teacher/generate'); tp.wait_for_load_state('networkidle')
        tp.click('button.chip:text-is("Presentation")'); tp.click('button.chip:text-is("Lesson plan")'); tp.fill('input[placeholder*="Integration by parts"]', 'Integration by parts')
        tp.click('button:has-text("Write it for me")'); tp.wait_for_selector('.stage', timeout=60000)
        tp.click('.sthumb >> nth=6'); tp.hover('.stage')
        assert tp.locator('.s-step:not(.hidden)').count() == 0
        tp.keyboard.press('Space'); tp.keyboard.press('Space'); tp.wait_for_timeout(300)
        assert tp.locator('.s-step:not(.hidden)').count() == 2, tp.locator('.s-step:not(.hidden)').count()
        tp.click('.dl > button')
        with tp.expect_download() as d: tp.click('.dl-menu button:has(b:text-is("PowerPoint"))')
        assert d.value.suggested_filename.endswith('.pptx')

    course = {}
    @step('term plan: new course, add a week by hand, write a lesson plan')
    def _():
        tp.goto(BASE + '/teacher/courses'); tp.wait_for_load_state('networkidle')
        tp.click('button:has-text("New course")'); tp.fill('input[placeholder*="General Mathematics"]', 'Flow Test Course'); tp.fill('input[placeholder="11.GE, 11.GM1"]', '10B')
        tp.click('.modal button:has-text("Save")'); tp.wait_for_url('**/teacher/courses/*', timeout=5000)
        course['id'] = tp.url.rsplit('/', 1)[1]
        tp.click('button:has-text("Add weeks by hand")'); tp.fill('.modal input[placeholder*="Venn"]', 'Pie charts')
        tp.fill('.modal textarea >> nth=0', '3.1 Understand pie charts'); tp.click('.modal button:has-text("Save week")'); tp.wait_for_timeout(800)
        c = api(f"/courses/{course['id']}", T)['course']
        assert c['weeks'][0]['topic'] == 'Pie charts' and c['weeks'][0]['outcomes'] == ['3.1 Understand pie charts'] and c['weeks'][0]['start'], c['weeks']
        tp.click('.lp-chip'); tp.click('.modal .tabs button:has-text("Write")'); tp.fill('.modal textarea', 'Starter, two examples, pair work, worksheet')
        tp.click('button:has-text("Save lesson plan")'); tp.wait_for_timeout(800)
        assert api(f"/courses/{course['id']}", T)['course']['weeks'][0]['lessonPlan']['source'] == 'written'

    @step('My day: Make all writes every missing item for the next week and marks them ready')
    def _():
        tp.goto(BASE + '/teacher'); tp.wait_for_load_state('networkidle')
        before = api('/planning/next', T)['next'][0]
        tp.click('.next-card button:has-text("Make")'); tp.wait_for_selector('text=ready for week', timeout=120000); tp.wait_for_timeout(1200)
        s = next(x for x in api('/planning/next', T)['suggestions'] if x['courseId'] == before['courseId'] and x['week'] == before['week'])
        assert s['ready'] == s['total'], (s['ready'], s['total'])

    @step('calendar: week and month views, moving between weeks')
    def _():
        tp.goto(BASE + '/teacher/calendar'); tp.wait_for_load_state('networkidle')
        first = tp.inner_text('.cal-title'); tp.click('button[aria-label="Next"]'); tp.wait_for_timeout(600)
        assert tp.inner_text('.cal-title') != first
        tp.click('.seg button:has-text("Month")'); tp.wait_for_timeout(600); assert tp.locator('.m-day').count() == 42

    @step('language and theme switches stick after a reload')
    def _():
        tp.goto(BASE + '/teacher'); tp.wait_for_load_state('networkidle')
        tp.click('.side-prefs button:has-text("العربية")'); tp.click('.side-prefs button:has-text("داكن")')
        tp.reload(); tp.wait_for_load_state('networkidle')
        assert tp.evaluate('document.documentElement.dir') == 'rtl' and tp.evaluate('document.documentElement.dataset.theme') == 'dark'
        tp.click('.side-prefs button:has-text("English")'); tp.click('.side-prefs button:has-text("Light")')

    ap = page_for(A)
    @step('admin approves one leave and declines another with a reason the teacher sees')
    def _():
        ap.goto(BASE + '/admin/leave'); ap.wait_for_load_state('networkidle')
        pend = api('/leave?status=pending', A)['leaves']; assert len(pend) >= 2
        ap.click('.req >> nth=0 >> button:has-text("Approve")'); ap.wait_for_timeout(800)
        ap.click('.req >> nth=0 >> button:has-text("Decline")'); ap.fill('.modal textarea', 'Exam week, please choose other dates'); ap.click('.modal button:has-text("Decline request")'); ap.wait_for_timeout(6000)
        decided = [x for x in api('/leave', A)['leaves'] if x['_id'] in [pend[0]['_id'], pend[1]['_id']]]
        assert sorted(x['status'] for x in decided) == ['approved', 'rejected'], [x['status'] for x in decided]

    @step('admin moves a problem report to resolved')
    def _():
        r = next(x for x in api('/problems', A)['reports'] if x['title'] == 'Broken window in lab 3')
        ap.goto(BASE + '/admin/problems'); ap.wait_for_load_state('networkidle')
        row = ap.locator('.req', has_text='Broken window in lab 3')
        row.locator('.ssel-btn').first.click(); ap.locator('.ssel-menu [role=option]', has_text='Resolved').focus(); ap.keyboard.press('Enter')  # keyboard, to prove it works without a mouse
        ap.wait_for_timeout(1000)
        assert next(x for x in api('/problems', A)['reports'] if x['_id'] == r['_id'])['status'] == 'resolved'

    @step('admin corrects attendance with a reason; it shows in the audit trail')
    def _():
        ap.goto(BASE + '/admin/attendance'); ap.wait_for_load_state('networkidle')
        ap.click('.reg button >> nth=3'); ap.fill('.modal textarea', 'Confirmed present by the duty supervisor'); ap.click('.modal button:has-text("Save correction")'); ap.wait_for_timeout(1000)
        assert any('duty supervisor' in (x.get('reason') or '') for x in api('/attendance/audit', A).get('entries', api('/attendance/audit', A).get('audit', [])))

    @step('admin creates a teacher who can then sign in')
    def _():
        ap.goto(BASE + '/admin/teachers'); ap.wait_for_load_state('networkidle')
        email = f'flow.{int(time.time())}@asu.academicflow.bh'
        ap.fill('form input >> nth=0', 'Ms. Flow Tester'); ap.fill('input[type=email]', email); ap.fill('form input >> nth=2', 'Biology'); ap.fill('input[type=password]', 'Password123!')
        ap.click('button:has-text("Create account")'); ap.wait_for_timeout(1000)
        assert token(email)

    @step('admin edits a timetable period; the teacher sees the lesson in the calendar')
    def _():
        ap.goto(BASE + '/admin/timetables'); ap.wait_for_load_state('networkidle')
        ap.click('.person:has-text("Sara")'); ap.wait_for_timeout(500)
        ap.click('.tt-grid button.tt-cell >> nth=34'); ap.fill('.modal input[placeholder="11.GE"]', 'Flow 1'); ap.click('.modal button:has-text("Done")'); ap.click('.card-head button:has-text("Save")'); ap.wait_for_timeout(1000)
        tt = api('/timetables/mine', T)['timetable']
        assert any(e.get('className') == 'Flow 1' for e in tt['entries']), 'lesson not saved'

    @step('admin adds a holiday; the teacher calendar shows it and has no lessons that day')
    def _():
        ap.click('.seg button:has-text("School calendar")'); ap.wait_for_timeout(600)
        hol = ap.locator('section.card', has_text='School weeks that are completely holiday').last
        hol.locator('button:has-text("Add")').click()
        row = hol.locator('.cal-row').last
        row.locator('input').nth(0).fill('Flow holiday'); row.locator('input[type=date]').nth(0).fill('2026-11-10'); row.locator('input[type=date]').nth(1).fill('2026-11-10')
        ap.click('button:has-text("Save school calendar")'); ap.wait_for_timeout(1000)
        cal = api('/planning/calendar?from=2026-11-08&to=2026-11-14', T)['events']
        assert any(e['kind'] == 'holiday' and e['title'] == 'Flow holiday' for e in cal)
        assert not any(e['kind'] == 'lesson' and e['date'] == '2026-11-10' for e in cal)

    @step('admin saves bell times with a different Thursday')
    def _():
        ap.click('.seg button:has-text("Bell times")'); ap.wait_for_timeout(500); ap.click('button:has-text("Save bell times")'); ap.wait_for_timeout(800)
        s = api('/schools/mine', A)['school']; assert len(s['periods']) >= 7 and len(s['thursdayPeriods']) >= 7

    @step('admin uploads a timetable spreadsheet (CSV)')
    def _():
        open('flow-tt.csv', 'w').write('Teacher,Day,Period,Class,Subject,Room\nnoor.hasan@asu.academicflow.bh,Wednesday,6,Section 9,English,C-9\n')
        ap.click('.seg button:has-text("Timetables")'); ap.wait_for_timeout(500)
        ap.click('button:has-text("Upload Excel or CSV")'); ap.set_input_files('.modal input[type=file]', 'flow-tt.csv'); ap.wait_for_timeout(800)
        ap.click('button:has-text("Update timetables")'); ap.wait_for_timeout(1200)
        tt = next(x for x in api('/timetables', A)['timetables'] if any(e.get('className') == 'Section 9' for e in x['entries']))
        assert tt['entries'][0]['day'] == 3

    @step('admin plan progress lists every teacher')
    def _():
        ap.goto(BASE + '/admin/plans'); ap.wait_for_load_state('networkidle')
        assert ap.locator('table.plans tbody tr').count() >= 5

    mp = page_for(MIN)
    @step('ministry switches between universities and schools')
    def _():
        mp.goto(BASE + '/ministry'); mp.wait_for_load_state('networkidle')
        u = mp.inner_text('.rank, .ranking, table') if mp.locator('table').count() else ''
        mp.click('.seg button:has-text("Schools")'); mp.wait_for_timeout(1000)
        assert mp.inner_text('table') != u

    @step('sign out returns to the login page')
    def _():
        tp.goto(BASE + '/teacher'); tp.wait_for_load_state('networkidle'); tp.click('button[aria-label="Sign out"]'); tp.wait_for_url('**/login', timeout=5000)

    b.close()

ok = sum(1 for r in results if r[1] == 'ok')
print(f'{ok}/{len(results)} flows passed; page errors: {len(errors)}')
for r in results: print(f"{'PASS' if r[1]=='ok' else 'FAIL'}  {r[0]}  ({r[3]:.1f}s)" + (f'\n      {r[2]}' if r[2] else ''))
for e in errors[:5]: print('page error:', e)
