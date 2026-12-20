# Browser and file tests

These run against a running copy of AcademicFlow (http://localhost:5000, demo data) and need
Python 3 with Playwright (`pip install playwright` then `playwright install chromium`).

- `page-sweep.py` opens every page for the teacher, admin and ministry accounts in English and
  Arabic, on desktop and phone width and in dark mode (115 page views). It reports page errors,
  failed requests, sideways scrolling and text that overlaps other text.
- `user-flows.py` clicks through 25 real tasks (clock in, leave, problem reports, making and saving
  material, preview and downloads, edit and undo, term plans, Make all, calendar, admin approvals,
  attendance correction, timetables, holidays, bell times, spreadsheet upload, ministry view) and
  checks every result in the stored data.
- `make-office-files.js` + `check-office-files.py` make Word and PowerPoint files from hard content,
  convert them with LibreOffice and check for overlapping words, words off the page, blank pages,
  answer keys on their own page and no answers in student copies.

The server tests (`npm test --prefix server`, 104 tests) need nothing else.
Last full run (6 November 2026): 104/104 server tests, 115/115 page views clean, 25/25 flows,
10/10 Word and PowerPoint files clean.
