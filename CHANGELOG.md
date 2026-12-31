# Changelog

## Unreleased (31 December 2026)

### Fixed in the app

- Starting about ten audits at the same moment could stop the whole app until a restart. Each one held a database connection while it waited for a second one.
- Saving a finding without changing anything marked it as edited.
- A written number was accepted if its digits appeared anywhere in the evidence, so "8" passed because the evidence said "1800". Whole numbers are compared now.
- After an audit failed or was cancelled, the client stayed on "auditing" for good.
- The report summary called every client "Fieldwork Studio".
- The email draft listed raw measurements such as "1 affected elements; rule heading-order". It now lists the findings you approved, in your words.
- Unsaved edits were lost when you opened another finding.
- Reload and the Back button always returned to the overview. Every page and tab has its own address now.
- A PDF that failed could not be made again without a new report.
- The browser was left running when a capture failed early.
- Error messages say what to change, for example "Check this: display name cannot be empty."
- Setup uses ports 45432 and 46379. Windows sometimes reserves the old ones, and Docker then could not start. An older `.env` keeps working.

### Fixed in the public page checker

- A tracking picture inside `<noscript>`, which the Meta pixel adds to many sites, was reported as an image without a description.
- No more false alarms for icon links with a label, decorative images, hidden form fields, empty IDs, scripts for old browsers, and Arabic inside a right to left block.
- It now notices `googlebot` and `none` in the robots tag, and a zoom limit below two times.

### Accessibility

- Pale text is darker, page regions have names, tabs work with the arrow keys, and the screenshot can be scrolled with the keyboard. A new check runs axe on every page and tab at desktop and phone size.

### Tests and packages

- 48 tests, up from 35. Nine of them use a real database.
- React 19.3, axe-core 4.14, ioredis 6.2, BullMQ 6.9.11 and pg 8.23.
