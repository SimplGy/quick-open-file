## Agent Instructions

We want to take a screenshot of every screen and major state in the app every time we make any change, and we want to keep those over time at the granularity of one day.

1. Run a fast repeatable script to take a screenshot of every screen and major state in the app at the size of an iPhone 16. 
2. Name the screenshots with short names, kebab casing, and put them in a subfolder with an ISO date on it like this: `screenshots/YYYY-MM-DD/search.png`
3. It is okay that running the script again for changes in the same day will replace previous screenshots. That's the intended behavior. We want the latest version of the the application for that day in each folder. 
4. It's also okay if the dates are sparse, we're only going to have entries for times when we're making changes. 
5. And we should run this script to take the screenshots after every change and make it make those screenshot changes part of the the same commit. The idea there being you can see the state of the app at the same time. You review the code changes.

## How the commit hook is wired

- `.githooks/pre-commit` runs `npm run screenshots`, then `git add`s today's `screenshots/YYYY-MM-DD/` folder into the commit being made.
- It only runs when the staged changes touch `src/ui/` or `src/index.html`; any other commit skips it straight away.
- A failing screenshot run aborts the commit (fix the problem, or `git commit --no-verify` to skip the hook for that commit).
- `git config core.hooksPath .githooks` is what turns the hook on; `npm install` does it via the `prepare` script, so a fresh clone gets the hook after installing.
- The script writes each PNG over the same-named file in the day's folder — it never deletes the folder, so files it does not name are left alone.
 
