
Agent instructions:

> You should fix each of these with at least one commit per item. If you feel like you should break it up into multiple commits, that's also okay. I want you to go ahead and do all of them in a separate branch and then file a GitHub PR request. And it's the PR request is what I'll approve. You don't need to wait for me. If there's any questions, ask me along the way. And then I want you to, when you complete the to-do in this markdown file, I want you to add the ISO date y Y dash mm dash dd uh at the end of the line. Um anything else? No. Do them in order, but if the order seems definitely wrong, then you feel free to switch the order. 

### Cujs

Day 1:

- [x] if it has been more than one hour since I opened the app, then open the app on the list screen with the search box focused and ready to type — 2026-12-29
- [x] if it has been less than an hour since I opened the app, then open the app on the most recently opened file. If there is no such file, then do the former behavior use the list screen with the search box focused, and ready to type. — 2026-12-29
- [x] support the new user empty state which is that you login and you don’t have any recent files and you’ve never searched for anything in this case. Let’s have a little intro message. — 2026-12-29
- [x] Visual issue only: when you focus the search area, the space below the search area appears white or empty instead of continuing that dark blue color. It’s just a visual effect, but it would be nice if that color continued underneath everything. — 2026-12-29
- [x] do you show recent files even if the search is active but exclude any files that are already in the search results from the display of recent files just temporarily so we just don’t want duplicate files to be in the recent file display — 2026-12-29
- [x] bring back the clear button on the search field. I don’t know what happened to it. It used to be there. — 2026-12-29
- [x] add a little edit link to the right of the recent files header and the point of that is when I click edit it’ll go into that mode and let me close or remove some entries from recent files in case I opened something and either is private. I just don’t want it in my list anymore. — 2026-12-29
- [x] I think there’s a size class for text of small. It’s at a size class of tiny and we’re gonna use that to make the file path even tinier cause it’s too big. — 2026-12-29
- [x] Move. The modified date stamp into the header of the single file view. It’ll usually be hidden from the file list, but I guess let’s do show it if the modified day is newer than seven days to kinda highlight recent activity files. — 2026-12-29
- [x] When doing the search query against the search V2 point with Dropbox filter the extensions to just MD and text — 2026-12-29
- [x] create an option screen for the app. The options are gonna get persistent to local storage so add a separate service like the other ones for the local storage persistence. The only option we need right now is the list of extensions that we search against and those are gonna default to MD, text. Just a single text area, separated is a fine way to specify this. — 2026-12-29
- [x] render marked down in the single file view, but only if the file extension is dot MD. Moana pull independency that uses JavaScript to render markdown source choose the dependency that is the combination of popular but also very lightweight. It doesn’t need to be super full featured. It just needs to be pretty pretty simple and lightweight without a lot of dependency of it’s onwn — 2026-12-29 (marked)

Day 2:

- [x] I want the search box available and focused even even while the app is loading. We won't be able to execute the search, but the user could in theory be able to type and then there will be less cheer once the app does load. So our happy path is we assume the Dropbox is going to load and that by the time they type in what they want to search for, everything will be kind of loaded already. So what we want to do basically is move that loading indication into the line below the search box and not have the layout shift. And this way the search is open and ready to type as as soon as the user opens it. 
- [x] on iOS native sometimes when I do a search the results are up and above off screen. This makes it look like the search result hasn’t returned yet.  something about the way the keyboard comes up in the available Space is not working well. (failed day 1 attempt) — 2027-01-01
- [ ] a search that matches exactly one file could jump straight to showFile(file) instead of listing it.

## Sticklers

- [ ] on iOS native it’s confusing to have the checkmark and the uptown arrows, which seemed to be a thing for navigating multi field forms. I’m only ever gonna have one field here so turn that off if possible. (failed day 1 attempt) (seems no way to turn this off? need workarounds, analyze tradeoffs)