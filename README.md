# Fullstack Atlas

**English** | [Türkçe](README.tr.md)

A study guide for full-stack fundamentals. It covers 397 terms across 16 categories. Each term has a short definition, an analogy, a plain-language explanation, technical details, example code, a sample interview answer and interview questions. The site also offers flashcards (Leitner spaced repetition), a multiple-choice quiz and instant search. Progress is stored only in the browser's `localStorage`.

The content is written in Turkish. The interface and code conventions are documented in English here.

There is no build step and no dependencies: plain HTML, CSS and ES modules.

## Screenshots

| | |
|---|---|
| ![Home page with the term map and category list](docs/screenshots/home.png) | ![Term page with definition, explanation, analogy and technical details](docs/screenshots/term-detail.png) |
| Home: term map and categories | Term page: definition, explanation, analogy, technical details |
| ![Flashcard view with Leitner review](docs/screenshots/flashcards.png) | ![Multiple-choice quiz question](docs/screenshots/quiz.png) |
| Flashcards (Leitner review) | Multiple-choice quiz |

Mobile layout (390 px wide):

![Home page on a mobile viewport](docs/screenshots/mobile-home.png)

## Running locally

Content is loaded with `fetch`, so do not open `index.html` directly from the file system. Use a static server:

```sh
python -m http.server 8000    # then open http://localhost:8000
# or
npx serve .
```

Routes use the URL hash: `#k-<category-id>`, `#t-<term-id>`, `#kartlar`, `#kartlar-<category-id>`, `#test`, `#test-<category-id>`, `#arama`. All paths are relative, so the site also works when served from a sub-path.

Shortcuts: `/` opens search. On flashcards, `Space` flips, `1` `2` `3` rate a card (don't know, hard, easy), `Left` goes back, `Right` skips. In the quiz, `1`-`4` selects an answer.

## Structure

```
index.html
assets/css/   tokens.css (colors, type, 16 category colors) · base.css · views.css
assets/js/    app.js (routing, theme) · data.js (content loading) · md.js (Markdown + highlighting)
              views.js (home, category, term) · cards.js · quiz.js · search.js · store.js · ui.js
content/      catalog.json (categories and term ids) · <category-id>.json · SCHEMA.md
scripts/      validate-content.mjs
```

If a category file is missing or malformed, the app keeps working and shows that category as "coming soon".

## Adding content

1. Add the term to the relevant category in `content/catalog.json` (`id` in kebab-case, `term` is the display name). Ordering is defined here.
2. Add the term object with the same `id` to the `terms` array of `content/<category-id>.json`. Fields and writing rules are described in `content/SCHEMA.md`.
3. Validate:

```sh
node scripts/validate-content.mjs                    # all category files
node scripts/validate-content.mjs content/dns.json   # a single file
node scripts/validate-content.mjs --quiet            # summary only
```

The script exits with code 1 on errors. Warnings (item counts, missing terms, HTML tags outside backticks) do not affect the exit code.

For development, sample terms can be placed in `content/_sample.json` (git-ignored). Opening `index.html?dev` fills in only the terms that have no content yet.
