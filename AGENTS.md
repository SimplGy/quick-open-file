# Rules

## SCSS: never nest

**Applies to:** SCSS files (`*.scss`) only.

NEVER nest selectors in SCSS. Every selector gets its own flat, top-level rule block — no selector block may appear inside another selector block, and do not use the `&` parent-reference syntax (it requires nesting).

Do **not** do this:

```scss
body {
  margin: 0;

  main {
    display: grid;
  }
}
```

Do this instead:

```scss
body {
  margin: 0;
}

main {
  display: grid;
}
```

If you need the specificity of a descendant selector, write the full selector flat at the top level (for example, `.sidebar .nav-item { ... }`).

## CSS: use the minimum selector needed

**Applies to:** stylesheets (`*.scss`, `*.css`) only.

NEVER add redundant scoping. Use the shortest selector that unambiguously targets the element you intend to style. Do not prepend obvious ancestors like `body`, `html`, or wrapper elements, and do not add qualifiers that aren't needed.

Do **not** do this:

```scss
body main {
  display: grid;
}

body h1 {
  color: $accent;
}
```

Do this instead:

```scss
main {
  display: grid;
}

h1 {
  color: $accent;
}
```

## CSS: never use IDs for styling

**Applies to:** stylesheets (`*.scss`, `*.css`) only.

NEVER target elements by ID in CSS. Use the native element selector if that is specific enough, otherwise add a CSS class name in the HTML and style that class. IDs are for JS hooks (`document.querySelector('#...')`), not for styling.

Do **not** do this:

```scss
#status {
  margin: 0;
}
```

Do this instead:

```scss
.status {
  margin: 0;
}
```

## CSS: never uppercase text

**Applies to:** stylesheets (`*.scss`, `*.css`), copy in markup (`*.html`, `*.ts`) and every task.

NEVER use `text-transform: uppercase` (or `capitalize`-style tricks to shout). Write the text with the casing you want in the markup and leave its case alone in CSS.

Do **not** do this:

```scss
h2 {
  text-transform: uppercase;
}
```

Do this instead:

```scss
h2 {
  font-weight: 600;
}
```

## README: keep it high-level

**Applies to:** `README.md` only.

The README is for someone who wants to know what the project is for, how it is put together and how the pieces flow — the purpose, the screens, the architecture, the auth flow, how to run and deploy it. It is NOT a changelog and NOT a mirror of the source. Do NOT put implementation details in it: no colors or hex values, no SCSS variable names, no CSS class names or selectors, no pixel/font sizes, no exact markup, no line-by-line narration of what a function does. If a reader can learn it faster by opening the file, it does not belong in the README — that belongs in the code (comments/docstrings). Add granular detail only when something is genuinely tricky and would trip someone up.

Do **not** do this:

```md
- The footer becomes the whole screen (`signed-out` on `<footer>`): yellow (`$splash-bg`), content centered vertically and horizontally.
```

Do this instead:

```md
- The footer becomes the whole screen, with the content centered.
```

## Mode switches: act mode is permission, not instruction

**Applies to:** every task, all files.

Switching from Plan mode to Act mode is NOT a go-ahead. Do NOT treat "the user approved switching to act mode" as approval to start executing a plan or to continue the previous conversation's plan. Act mode only means edits and commands are *allowed* — it does not mean any should begin.

After a Plan -> Act switch, stop and wait. Do not run commands, edit files, commit, push, or otherwise start doing anything until the user sends an explicit instruction telling you what to do (for example: "go ahead", "do it", "make that change"). If it is unclear what they want next, ask a short question instead of acting.

## Visual work: screenshot and look, every time

**Applies to:** any change that affects layout, styling, color, or visible DOM (`*.scss`, `*.css`, `index.html`, element structure/copy in `main.ts`).

ALWAYS verify visual changes by rendering the page, taking a screenshot with headless Chrome, and viewing the resulting PNG yourself — then iterate (edit -> screenshot -> look -> adjust) until it matches what the user asked for. Do not claim a visual change looks right without having looked at it.

Use headless Chrome against the dev server via the `shot` script (`scripts/shot.mjs`, which drives the installed Chrome over the DevTools protocol and sets a real 390x844 @2x phone viewport):

```bash
npm run shot                                    # -> /tmp/qof-shot.png at 390x844 @2x
npm run shot -- <url> <out.png> [width] [height]
```

Then view the PNG (read the image file). Do NOT use Chrome's `--headless --screenshot --window-size=390,844` one-liner for phone widths: Chrome clamps the window to a 500 CSS px minimum on macOS, so the layout is 500 wide and the PNG is silently cropped. If the user's dev server is not running on 5173, start one with `npx vite --port 5174 --bypass-lock` and pass that URL to the script.

## Screenshots: run the whole suite after every change

**Applies to:** every change to the app (especially any visual one).

ALWAYS run `npm run screenshots` after making a change and before finishing the task, so the dated folder (`screenshots/YYYY-MM-DD/`) is up to date with every screen and major state captured. It is not automated by a git hook — nothing runs it for you — and the user reviews the screenshots before committing them together with the change. Look at the refreshed PNGs yourself as well (see the section above) and fix what they show. `screenshots/README.md` has the details of what is captured and how it is named.

