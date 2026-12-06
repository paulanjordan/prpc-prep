# PRPC Prep

A calm, focused study app for the Herman & Wallace **Pelvic Rehabilitation Practitioner Certification (PRPC)** exam. It's a web app that installs on a phone or laptop and works offline. No account is needed, and all progress is stored on the device.

## What's inside

| Tab | What it does |
|---|---|
| **Today** | One suggested next step chosen by what's left today, progress toward your daily question and flashcard goals, an "Up next" list, the current week of the 12-week study plan (the full plan with checkboxes expands below), streak, mastery by domain and an 8-week activity map |
| **Quiz** | 797 practice questions across all 8 domains. Practice by domain, a random mix or case questions only. Unseen questions come first, and you can review your misses |
| **Cards** | Spaced-repetition flashcards built from the recall questions, plus cards you add yourself. Rate each card Again, Hard, Good or Easy |
| **Exam** | 150-question, 4-hour mock exam weighted like the blueprint (~28% cases), with flag/return, a question grid, resume-later and a results breakdown by domain. A 75-question half exam is also available |
| **Guide** | The full PRPC Study Guide with section jump chips, search with highlighting, and a Quiz/Flashcards button on every domain section |

Content comes from the "PRPC Study Guide" and "PRPC Quiz" artifacts: `data/guide.html` and `data/questions.json`.

## Run it

It's a static site with no build step. Serve the folder with any static host, for example:

```sh
python3 -m http.server 8000   # then open http://localhost:8000
```

To use it on your phone, host it. This repo deploys to **GitHub Pages** through `.github/workflows/pages.yml` on every push to `main`. It needs a one-time setup: **Settings → Pages → Source: GitHub Actions**. Pages on a private repo requires GitHub Pro; otherwise make the repo public. Then open it in Safari or Chrome and choose **Add to Home Screen** / **Install app**.

## Your data

Progress lives in the browser's localStorage. Use **Today → Settings → Export** to back it up or move it to another device, and **Import** to restore it.

## Question format

`data/questions.json` is an array of `{ id, d, c, q, o, e, v? }`:
- `d` is the domain: `anat` `phys` `patho` `interv` `tm` `pharm` `med` `prof`
- `c` is 1 for a case question
- `o[0]` is always the correct option (options are shuffled on screen)
- `e` is the explanation
- `v` is an optional "verify against your Blueprint" note
