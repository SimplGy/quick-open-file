## Agent Instructions

We want to take a screenshot of every screen and major state in the app every time we make any change, and we want to keep those over time at the granularity of one day.

1. Run a fast repeatable script to take a screenshot of every screen and major state in the app at the size of an iPhone 16. 
2. Name the screenshots with short names, kebab casing, and put them in a subfolder with an ISO date on it like this: `screenshots/YYYY-MM-DD/search.png`
3. It is okay that running the script again for changes in the same day will replace previous screenshots. That's the intended behavior. We want the latest version of the the application for that day in each folder. 
4. It's also okay if the dates are sparse, we're only going to have entries for times when we're making changes. 
5. And we should run this script to take the screenshots after every change and make it make those screenshot changes part of the the same commit. The idea there being you can see the state of the app at the same time. You review the code changes.
6. Run it with `npm run screenshots`. There is no git hook that does it for you: agents run it as part of every change, and the user reviews the updated screenshots before committing them together with the change. The script writes each PNG over the same-named file in the day's folder — it never deletes the folder, so files it does not name are left alone.
 
