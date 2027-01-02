# Release check

Issue [#58](https://github.com/Ligred/present/issues/58): what is checked before real people come. The machine's part runs in CI on every push; the rest needs a person, a phone and the hosted preview.

## By machine

`node scripts/lighthouse.mjs`, on an empty local database (`supabase start`, `vp run api#db:migrate`), fills it with the demo data and signs in. It fails if Lighthouse gives the welcome screen or Home on a phone less than 90 for performance or accessibility (SC-005; the middle of three first visits), if axe finds a fault on any screen in the light or dark theme, on a phone or at 1280 px, or if the Content-Security-Policy of `vercel.json` stops anything on the way. In CI it is the job **Speed and accessibility**, and the figures are in the run's annotations.

On 2026-12-26 on a GitHub runner: performance 96, accessibility 100, best practices 100; first paint after 0.9 s, the largest after 2.7 s, 78 ms blocked, nothing moves. axe: no faults on 16 screens in both themes.

It measures the app on the runner with a slowed network and processor. The way to Vercel and the pooler is not in it, so look at Home on the preview once with a real phone.

## By hand, on the preview

Do it after the first deploy, with an email address the app has not seen.

1. **Sign in.** Register with email: the letter comes within a minute, in Ukrainian, with a six-digit code. Sign out, reset the password, sign in with the new one. If Google is on, sign in with it in a private window.
2. **Refusals.** A wrong password and a wrong code each say so in words. `https://<preview>/api/health` and `/api/health/db` answer; `/api/me` without a session is a 401.
3. **Guest.** Make a group and an invite. Open the link in a private window as a guest, join, close the tab and open the app again: the guest is still in.
4. **Surprise.** As the guest reserve a gift of yours, then look at your own list: nothing shows.

### SC-001: a list with one wish, shared, in under 2 minutes

Ask somebody who has never seen the app. Give them a phone with the preview open and signed out, and say only: "Make a list with one thing you would like, and send it to me." Do not help.

| Step | Time from the start |
| --- | --- |
| The welcome screen is open, the clock starts | 0:00 |
| They are registered, the code is typed in | |
| The list is made | |
| The first wish is in it | |
| The link is in a chat: **the clock stops** | |

Any way counts. The two shortest ones take these taps, so that it is clear where somebody went round:

- **The list first, 11:** Списки, Створити список, its name, Далі: хто бачить, Створити список, Додати бажання, the link field (a pasted link is read at once) or “Додати вручну” (the name then waits for the keyboard), Додати в список, the share icon, Зробити доступним, Скопіювати.
- **The wish first, 6:** Додати бажання on Home, the link field or “Додати вручну”, Додати в список, the share icon, Зробити доступним, Скопіювати. The list “Мої бажання” makes itself.

Right after a list is made its screen also has “Поділитися списком”.

It passes when three people out of three need less than 2:00. Write down where each of them stopped to think. If waiting for the letter alone takes over half a minute, note that time apart: it is the mail server, not the app.

### On real phones (FR-040)

| | iPhone, Safari | Android, Chrome |
| --- | --- | --- |
| Install | Profile → Install the app: three steps, then those steps | the app's own button or the browser's menu → Install app |
| It opens from its icon with no browser bar | | |
| Still signed in after closing it and opening it again | | |
| Nothing is under the notch or the bottom bar | | |
| The same with the phone held sideways, both ways round, also in an open form | | |
| The keyboard does not cover the field or the button of a form | | |
| Dark theme, also the bar at the top | | |
| Flight mode: it says that there is no connection, and goes on when it is back | | |
| An invite link from a chat opens in the browser, and joining works | | |
| "Share" gives a link that another phone opens | | |

On an iPhone the installed app and Safari do not share a session, so somebody who signed in in Safari signs in once more. A guest cannot do that: they should save their access first (Profile).

## Result

| Date | What | Result |
| --- | --- | --- |
| 2026-12-26 | Lighthouse and axe in CI | passed: 96 and 100, no axe faults |
| | Sign-in by hand on the preview | |
| | SC-001 | |
| | iPhone | |
| | Android | |
