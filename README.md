# Recall — job application autofill (Chrome extension)

Free, local, deterministic. Fills job applications from a profile built from your resume, and
**remembers every answer you type**, so a question you've answered once is answered on its own next time,
on any company's form.

- No servers, no accounts, no AI calls. Everything lives in `chrome.storage.local` in your browser.
- Same question + same stored data → same answer, every time. No randomness.
- Works on Workday (custom dropdowns, search prompts, split date fields, "Add" sections), Greenhouse,
  Lever, Ashby and ordinary HTML forms.

## Install (2 minutes)

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this `recall-autofill` folder.
4. Pin the extension (puzzle icon → pin **Recall**).
5. Optional: open Recall → **Profile, answers & settings → Resume file** and add your resume PDF so it's
   attached to upload fields automatically.

After editing any file here, click the reload icon on the extension's card in `chrome://extensions`.

## Using it

- On a job site, a small **Recall** panel appears (drag it anywhere). With auto-fill on (the default for known
  job sites), each step fills itself as it loads. Otherwise click **Fill page**, press **Alt+Shift+F**, or
  right-click → *Recall: fill this page*.
- Highlights: **blue** = from your profile, **green** = your remembered answer, **amber** = answer to a
  *similar* question (glance at it), **red dashed** = needs you.
- Answer the red ones yourself. Recall notices (only from your real clicks and typing, never its own writes) and
  stores them. If the profile has an empty slot for that question (notice period, expected CTC, postal code…)
  the answer goes into the profile, so every phrasing of that question benefits.
- **Remember answers** (or Alt+Shift+L) stores everything currently on the page in one go.

## How an answer is chosen

For every field, in this fixed order:

1. **Computed rules that can't be wrong for you**, e.g. "Have you worked for <company> before?" is *Yes* only
   if that company is in your work history.
2. **Your remembered answer** to the exact question. The employer's name is replaced by `COMPANY`, so
   "Have you interviewed at Fractal in the last 6 months?" and "…at Acme…" share one answer.
3. **Profile rules**: about 70 patterns such as *First Name*, *Country Phone Code*, *Institution … State*,
   *Total years of experience* (calculated from your jobs: 7.6 today).
4. **A remembered answer to a similar question** (word and character overlap ≥ 0.80, adjustable). Questions
   with different numbers ("6 months" vs "12 months") or opposite negation don't match.

Dropdowns pick an option deterministically: exact → synonym (B.E ↔ Bachelor of Engineering, Bangalore ↔
Bengaluru, Yes ↔ "Yes, I am…") → prefix → whole word → numeric range (7.6 years → "5-8 Years") → fuzzy.

Use **Settings → Test a question** to see exactly what Recall would answer for any question, and why.

## Files

```
manifest.json
src/shared/normalize.js   text cleaning, question keys, similarity, option picking
src/shared/defaults.js    profile seeded from the resume + default settings
src/shared/rules.js       question → profile rules
src/shared/store.js       chrome.storage wrapper (profile, answers, settings, resume file)
src/content/extract.js    finds questions, their text, widget type, and Work Experience N / Education N blocks
src/content/fill.js       reads and writes each widget kind
src/content/engine.js     resolution order, learning, Workday "Add" expansion
src/content/panel.js      on-page panel
src/content/main.js       boot, job/company detection, page-change watching
src/popup, src/options    toolbar popup and settings page
test/unit.test.js         node test/unit.test.js (66 logic tests)
test/mock-workday.html    imitation Workday flow for in-browser testing
```
