# ProspectIQ client UI/UX audit

*Read-only audit, 24 December 2026, at commit `16d30b0`. Internal: this file is not one of the pages served at `/docs`.*

No P0 blockers were found, but there are 12 P1 issues. Nothing in the project was changed during the audit: no files, commits, pushes or deploys.

**How it was done**

- **Code:** two reviewers read the whole client codebase; the code behind every P1 that rests on code was re-read by the lead.
- **Live link** (`…/prospectiq/?key=[REDACTED]`): observe-only, 8 screens. Every non-GET request was refused in the browser except the link's own sign-in, so nothing was searched, saved or pushed on the live account.
- **Local sample copy of the same commit:** 35 screens and states at 1440, 1280, 768 and 390 px, with full interaction. The stylesheet file name matched the live one.
- **Evidence tags:** [seen] = observed in the browser, [code] = read in source, [unverified] = inferred.
- **Paths** are relative to the repo root; line numbers are as of the commit above.

## Fix status (25 December 2026)

A first batch of fixes is in the working tree, built and checked in a browser against a local sample copy (52 targeted checks plus the audit's own follow-up checks, all passing; server tests 148 of 148). The findings below are left as written at the audit commit; this table says what has changed since.

| Status | Findings |
|---|---|
| Fixed | W-1, W-2, W-3, F-1, R-1, R-2, A-1, A-2, A-3, A-4 (P1); W-7, F-7, M-1, M-6, D-1, D-4, R-3, R-4, R-6, R-8, P-2, P-3 |
| Fixed in part | **W-4** (P1): Run now and Remove ask in the page with the name and the cost; no Undo. **F-2** (P1): background inert, "Still working" after 15 s, a search can be stopped, Push/Save/Run off while busy; there is no automatic timeout, and a push cannot be cancelled by design. **F-5**: the step text stops on its last line; the steps are still chosen from the message. **F-6**: warnings have their own style; notices still cannot be closed. **N-5**: a pasted key is now stored; the admin field is still on the sign-in page. **W-10**: ticks clear after a successful push; the "pre-selected" wording is unchanged. |
| Open | Everything else, including the structural items (D-2, P-1, P-4, N-1 to N-4, A-5 to A-12, W-5, W-6). |

The full sweep (35 screens at four widths) was run again on the fixed build: screens that scroll sideways 9 → 0, links without an address 236 → 0, contrast entries 438 → 152. Most of the 152 that remain are white button labels on the violet gradient, which the script cannot measure; the avatar initials at 4.48:1 are real and open. The scripts are in `tools/qa/`.

Not checked on the live site: these changes are not deployed.

## 1. Executive summary

**Maturity: solid on desktop for mouse users; weak on phones, for keyboard users, and at the moments where money is spent.**

What works well:

- Every search survives Back, tab switches and reload with no second request [seen].
- The access key is stripped from the address [seen].
- The People drawer is a correct dialog: focus moves in, is trapped, Escape closes it, focus returns [seen].
- All fields are labelled, no control is unnamed, and layout shift on load is near zero [seen].

**Top 5 systemic issues**

1. **Four stacked stylesheets override each other's phone and tablet rules.** This one cause breaks the finder row, the admin sidebar, the Scout landing, the push bar and the progress bar.
2. **Feedback cannot be trusted where credits are spent.** A push that wrote nothing shows a green "Pushed to Launchpad."; errors appear off-screen; "Run now" spends in one click.
3. **Keyboard access is incomplete.** About 20 controls are links without an address, secondary and ghost buttons show no focus ring, and admin rows are click-only.
4. **One colour token fails contrast.** Muted text is 4.24:1 on white: 971 text nodes on 31 screens.
5. **Slow first load and dead-end errors.** One 400 KB script that includes the whole admin; usable after 5.7 to 11.1 s on five cold loads from the test location; boot and list errors offer no retry.

**Quick wins (under a day each)**

- Append phone rules for the finder row, admin sidebar and Scout landing (R-1, R-2, R-3).
- Darken the muted token and add one focus-ring rule (A-2, A-3).
- Show a failed push as a red notice, and disable Push while busy (W-1, F-2).
- Rename the clashing animation, fix the push bar margin (F-7, D-1).
- Set a one-year cache on hashed files; load one logo colouring at the right size (P-2, P-3).
- Fix the shadowed `setKey` on the login page and the Activity plurals (N-5, M-6).

**Structural bets**

- Merge the four stylesheets into one, with tokens and scales (D-2).
- Replace the blocking overlay with cancellable, timed loading and central handling of a lost session (F-2, N-2).
- Do a link/button, landmark, heading and page-title pass (A-1, A-5).
- Split the admin out of the client bundle and self-host the font (P-1, P-4).
- Add finder editing, confirmation with cost, copy and sort (W-4, W-5, W-6).

## 2. Surface inventory

| Surface | User's job | Health |
|---|---|---|
| Link entry (`?key=`, `?loc=&k=`) | Sign in from the CRM menu | Good; errors are Poor |
| Bad key / bad link | Understand what went wrong | Poor: one sentence, no heading, no way forward |
| Not switched on | Know who to ask | Fair |
| Trial ended | Choose a plan | Good |
| Sign in (`/login`) | Paste a key | Fair: clients see the admin field |
| Scout landing (`/`) | Type a request, reuse a recent one | Good desktop, Fair phone |
| Scout results | Tick leads, push, save a finder | Good desktop, Fair phone |
| People drawer | See and push people at one company | Good |
| People / Companies / Industries | Filter search and push | Fair: no retry, no zero-result state |
| Company lookup (+ name chooser) | One company, its people, note, push | Fair: carried-over findings |
| Local businesses | Find places, push as companies | Fair: off for the live account, checked locally only |
| Daily finders | Run, pause, remove | Poor on phones; no edit |
| Targeting | Define the ideal customer | Fair: no unsaved-change guard |
| Activity | Read the log | Fair |
| Usage | Read consumption | Fair: overflows on phones, agency wording |
| "Hang tight" overlay | Wait for a search or push | Poor: no cancel, no timeout |
| Admin (overview, clients, client tabs, costs, waterfall, settings) | Run accounts | Good at 1280+; Poor at 768 and below |
| Docs pages | Read the guides | Good |

## 3. Detailed findings

Severity: **P0** blocker, **P1** major, **P2** minor, **P3** polish.

### 3.1 Information architecture and navigation

| ID · Sev | Location | User impact | Evidence | Fix |
|---|---|---|---|---|
| N-1 · P2 | [App.tsx:58-81](../client/src/App.tsx#L58) | A bad or rotated link shows a bare sentence, no logo, retry or contact. | [seen] bad-key screen has no heading and no control. | Boot error page with logo, plain sentence, "Try again", and who to ask. |
| N-2 · P2 | [api.ts:46](../client/src/api.ts#L46) | After a key rotation or trial end mid-session, each action fails separately with "Sign in with your access key." | [code] nothing reacts to 401 or `trial_ended`. | On 401 show a full-page "Reopen from the Launchpad menu"; on 402 trial-ended, reload so the trial page appears. |
| N-3 · P2 | [index.html:17](../client/index.html#L17), [App.tsx:109](../client/src/App.tsx#L109) | Every tab and history entry has the same title; a mistyped address lands on Scout silently; `/usage` shows only an error when switched off. | [seen] one title across 35 screens; `/no/such/page` shows Scout; live `/usage` answers 403. | Set the title per route; show "page not found"; redirect `/usage` when off. |
| N-4 · P2 | [api.ts:22-24](../client/src/api.ts#L22) | A demo opened with `?sample=1` turns live after a reload, with real pushes enabled. | [code] the flag lives in memory only. | Keep it in sessionStorage beside the key. |
| N-5 · P2 | [Login.tsx:13,29,56](../client/src/pages/Login.tsx#L13) | A pasted key is never stored where cookies are refused; clients see an "Admin key" field mentioning the server's `.env`. | [code] the state setter shadows the imported `setKey`. | Rename the state variable; show the admin form only on `?admin=1`. |

### 3.2 Core workflows

| ID · Sev | Location | User impact | Evidence | Fix |
|---|---|---|---|---|
| W-1 · P1 | [ui.tsx:111-138](../client/src/components/ui.tsx#L111), [push.ts:78,84](../server/src/push.ts#L78) | When nothing was written, the user still sees green "Pushed to Launchpad." and the ticks are cleared. | [code] server returns 200 with no results and an error line; the notice is always the success kind; `has_launchpad` is never read. | Red "Nothing was pushed" with reasons; "Pushed 3 of 5" for partial; disable Push when the CRM is not connected. |
| W-2 · P1 | [Research.tsx:92-135](../client/src/pages/Research.tsx#L92) | After a failed search, pressing Search again does nothing; Search with no filters does nothing and says nothing. | [seen] Search on empty Companies: 0 requests, 0 messages. [code] same query string means no re-run. | Re-run when the query is unchanged; "Try again" in the error; "Add at least one filter" under the button. |
| W-3 · P1 | [Lookup.tsx:20,35-36,114](../client/src/pages/Lookup.tsx#L20) | Findings typed for one company are written into the next company's CRM record. | [code] the text is kept per client for the whole visit and sent on every push. | Keep it per lookup and clear it when the company changes; move the field beside the note. |
| W-4 · P1 | [FindersList.tsx:76-79](../client/src/components/FindersList.tsx#L76) | "Run now" pushes leads and can spend credits in one click beside "Pause"; Remove relies on a browser dialog that does not name the finder. | [code]. Whether the dialog is suppressed in the CRM frame is [unverified]. | Inline confirm: "Adds up to N leads, uses up to N credits"; in-page remove with Undo. |
| W-5 · P2 | [FindersList.tsx:76-79](../client/src/components/FindersList.tsx#L76), [Scout.tsx:362-375](../client/src/pages/Scout.tsx#L362) | Changing a finder's time or size means deleting and rebuilding it. | [code] actions are Run, ICP, Pause, Remove only. | Add Edit with the same form, and "New finder" on the tab. |
| W-6 · P2 | [Lookup.tsx:272-280](../client/src/pages/Lookup.tsx#L272), [Research.tsx:323](../client/src/pages/Research.tsx#L323) | The connection message must be selected by hand; results cannot be sorted or exported. | [code] no clipboard or download code on client pages; plain table headers. | Copy buttons on note and message; sortable Size and Revenue. |
| W-7 · P2 | [ui.tsx:53](../client/src/components/ui.tsx#L53) | A filter group snaps shut under the cursor when its last value is removed. | [seen] Seniority: open after tick, closed after untick. | Keep open state in the component; change it only on toggle. |
| W-8 · P2 | [Chips.tsx:14-22](../client/src/components/Chips.tsx#L14) | "purchasing manager, plant manager" becomes one value that matches nothing, while the placeholder shows a comma list. | [code]. | Split on commas for titles, industries, technologies; show "Press Enter to add" everywhere. |
| W-9 · P2 | [Scout.tsx:193](../client/src/pages/Scout.tsx#L193) | A finder name typed early is overwritten by the search summary. | [code] the name resets whenever results update. | Set the default only when the search changes and the field is untouched. |
| W-10 · P3 | [Lookup.tsx:77,114-117](../client/src/pages/Lookup.tsx#L77) | Five people are pre-ticked and stay ticked after a push. | [seen] "5 selected" on arrival. | Say "5 pre-selected"; clear after a successful push. |
| W-11 · P2 | [AdminClient.tsx:32-92](../client/src/pages/AdminClient.tsx#L32) | Admin: edits on one tab are lost silently; reload returns to the first tab; a double-click on Add grants a bonus twice. | [code]. Group rename losing focus per keystroke is [unverified]. | Per-tab dirty marker; write the tab to the address; disable while posting. |

### 3.3 Feedback, latency and resilience

| ID · Sev | Location | User impact | Evidence | Fix |
|---|---|---|---|---|
| F-1 · P1 | [Scout.tsx:180-205](../client/src/pages/Scout.tsx#L180) | After a failed push or refused finder save, the error is at the top while the user is at the bottom bar; they click again. | [code] errors set page-top state with no scroll. | Show the error inside the push bar and the finder form. |
| F-2 · P1 | [Busy.tsx:26-61](../client/src/components/Busy.tsx#L26), [api.ts:28-48](../client/src/api.ts#L28) | A hung request traps the user behind the overlay; keyboard users can still reach and activate the page behind it. | [seen] overlay has no button; Tab lands on six links behind it; background not inert. [code] no timeout or abort; Push is not disabled while busy. | Timeout and Cancel for searches; "Still working…" after 15 s; make the background inert; add busy to every Push and Run button. |
| F-3 · P2 | [Research.tsx:207-236](../client/src/pages/Research.tsx#L207) | Zero matches shows "0 people", an empty table and a push bar. | [code]; sample mode always returns rows, so not seen. | Reuse Scout's empty states with "remove a filter" suggestions. |
| F-4 · P2 | [FindersList.tsx:24-35](../client/src/components/FindersList.tsx#L24), [Usage.tsx:26](../client/src/pages/Usage.tsx#L26) | A failed first load shows "Loading…" forever, or replaces the whole page with the error. | [code]. | Error with "Try again" in place of the loading text. |
| F-5 · P2 | [Busy.tsx:10-16](../client/src/components/Busy.tsx#L10) | The overlay's step text is invented: saving a finder says "Writing them into Launchpad…". | [code] steps chosen by pattern match and cycled on a timer. | Pass the action kind; stop on the last step. |
| F-6 · P2 | [ui.tsx:12-14](../client/src/components/ui.tsx#L12) | Notices cannot be closed and warnings look like successes. | [seen] a sample-mode warning in success green on every results screen. | Add a warning style and a close button. |
| F-7 · P2 | [extra.css:63](../client/src/extra.css#L63), [theme.css:448](../client/src/theme.css#L448) | The thin progress bar no longer sweeps across. | [seen] two animations named `piq-slide` in the live stylesheet; the later one wins. | Rename the drawer's animation. |
| F-8 · P2 | [Scout.tsx:97-106](../client/src/pages/Scout.tsx#L97), [Motion.tsx:7-27](../client/src/components/Motion.tsx#L7) | Cards grow when the written reasons arrive, moving checkboxes under the pointer. | [code]. Load shift itself is fine: 0 to 0.011 [seen]. | Reserve space with a placeholder line while reasons are pending. |

### 3.4 Forms, validation and microcopy

| ID · Sev | Location | User impact | Evidence | Fix |
|---|---|---|---|---|
| M-1 · P2 | [api.ts:136-138](../client/src/api.ts#L136) | A trial user at zero is told their "monthly credits reset", which is untrue. | [code] the client text ignores the trial flag. | Branch on trial: "You have used all N trial credits…". |
| M-2 · P2 | [Scout.tsx:257,290](../client/src/pages/Scout.tsx#L257), [Usage.tsx:42-151](../client/src/pages/Usage.tsx#L42) | Clients read agency wording: "Requests are read by GPT", "No research key for this client yet", "GPT tokens". | [seen] on the live landing and local results. | Client wording; hide token and endpoint tables from clients. |
| M-3 · P2 | [App.tsx:184](../client/src/App.tsx#L184), [Finders.tsx:9](../client/src/pages/Finders.tsx#L9) | The same thing has several names, and the credit rule is stated three ways. | [seen] tab "Daily finders", heading "Daily Leads Finders". | One name, one verb, one rule sentence everywhere. |
| M-4 · P2 | [Research.tsx:289-295](../client/src/pages/Research.tsx#L289) | "$10M" must be typed as 10000000; a minimum above the maximum is accepted. | [code]. | Accept "10M"; echo the value; inline range check. |
| M-5 · P2 | [Targeting.tsx:15-39](../client/src/pages/Targeting.tsx#L15) | Clicking another tab drops all targeting edits. | [code] no leave guard. | Confirm on leave while unsaved; add "Discard changes". |
| M-6 · P3 | [Activity.tsx:11,41](../client/src/pages/Activity.tsx#L11) | Count labels are misspelt. | [seen] "1 events"; [code] "pushs", "searchs", "creditss". | A plural map. |
| M-7 · P3 | [Scout.tsx:200](../client/src/pages/Scout.tsx#L200), [api.ts:82-89](../client/src/api.ts#L82) | Dates and times are formatted several ways, often with no time zone. | [code]. | One formatter with a short zone label. |

### 3.5 Layout, hierarchy and design system

| ID · Sev | Location | User impact | Evidence | Fix |
|---|---|---|---|---|
| D-1 · P2 | [styles.css:269](../client/src/styles.css#L269) | The push bar runs edge to edge while cards sit inset, and is tall on phones. | [seen] bar 0 to 1280 px, cards 43 to 1237; 164 px high at 390 (19% of the screen). | Remove the negative margin; hide the detail sentence on phones. |
| D-2 · P2 | [main.tsx:5-8](../client/src/main.tsx#L5) | Four layered stylesheets with dead and repeated rules; no scale for type, radius or spacing. | [code] 23 font sizes, 14 radii, 8 button heights, 10 breakpoints, 216 distinct colours, 77 inline styles. Root cause of R-1, R-2, R-3, F-7, D-1. | One stylesheet with tokens; responsive rules beside their base rule. |
| D-3 · P2 | [extra.css:77,148-153,246](../client/src/extra.css#L77) | Colours from the old blue layer still render: a second violet pill, a blue share bar, grey tracks. | [code]. | Map them to the theme tokens. |
| D-4 · P2 | [theme.css:210-225](../client/src/theme.css#L210) | Dark admin: status pills lose their background, and warning and error text is 2.5 to 3.4:1. | [seen] pill backgrounds transparent in dark. [code] status text colours not redefined. | Delete the `revert-layer` line; add dark values for the status text tokens. |
| D-5 · P2 | [styles.css:233](../client/src/styles.css#L233), [App.tsx:166](../client/src/App.tsx#L166) | The filter rail slides under the sticky header; at 900 px wide the header is 132 px and still sticks. | [seen] rail top 78 against header bottom 86; 132 px sticky at 900 wide. | Offset the rail by the real header height; un-stick below 1024 px; shorten the repeated sub-line. |
| D-6 · P2 | [polish.css:22](../client/src/polish.css#L22) | The client app has a flat background while sign-in and admin have the gradient; the header blur does nothing. | [seen] body background is none on the client app. | Pick one look; drop the blur if flat. |
| D-7 · P3 | [App.tsx:190](../client/src/App.tsx#L190), [styles.css:62-70](../client/src/styles.css#L62) | Text lines run past 200 characters on wide screens; buttons have no pressed state. | [code]. | Cap page and paragraph width; add an active state. |

### 3.6 Responsive behaviour

| ID · Sev | Location | User impact | Evidence | Fix |
|---|---|---|---|---|
| R-1 · P1 | [polish.css:149](../client/src/polish.css#L149), [styles.css:315](../client/src/styles.css#L315) | On a phone the finder's name and details collapse to nothing and the buttons sit on top of the text. | [seen] live and local at 390: name column is 0 px wide. | Add a one-column rule for the finder row at 900 px and below. |
| R-2 · P1 | [theme.css:195,244](../client/src/theme.css#L195), [extra.css:166](../client/src/extra.css#L166) | Admin on a tablet opens on an empty panel; on a phone it scrolls sideways. | [seen] at 768 the sidebar is 876 px tall and content starts at 900; at 390 the page is 245 to 358 px too wide. | Apply the compact sidebar rule from 900 px down. |
| R-3 · P2 | [theme.css:172,175](../client/src/theme.css#L172) | On a phone the Scout prompt starts 63% down the first screen. | [seen] 34 px heading; prompt top at 531 of 844. | Smaller heading and padding at 700 px and below. |
| R-4 · P2 | [Usage.tsx:106-136](../client/src/pages/Usage.tsx#L106), [AdminCosts.tsx:58](../client/src/pages/AdminCosts.tsx#L58) | Tables push the whole page sideways. | [seen] Usage is 156 px too wide at 390; admin Costs overflows at 768. | Wrap each table in the existing scroll container. |
| R-5 · P2 | [styles.css:222](../client/src/styles.css#L222), [polish.css:115](../client/src/polish.css#L115) | Mis-taps on phones. | [seen] at 390, 107 of 109 controls on People are under 44 px and 56 under 24 px (20 px checkboxes, 14 to 16 px chip remove buttons). | Larger hit areas on touch devices. |
| R-6 · P2 | [styles.css:203](../client/src/styles.css#L203) | iPhone zooms the page when a filter field is focused. | [seen] filter inputs compute to 14 px; only the Scout box is 16. | 16 px inputs at 700 px and below. |
| R-7 · P2 | [Scout.tsx:271](../client/src/pages/Scout.tsx#L271), [Places.tsx:160-181](../client/src/pages/Places.tsx#L160) | On phones the recent searches are cut to about 14 characters and business names are cut off. | [seen] live and local at 390. | Stack the count under the request; let names wrap. |
| R-8 · P2 | [extra.css:138](../client/src/extra.css#L138) | Admin tiles are six across at 1024 px and clip their numbers. | [seen] 112 px tiles, one number clipped. | Auto-fit tiles with a minimum width. |
| R-9 · P3 | [App.tsx:131-154](../client/src/App.tsx#L131) | Tabs off-screen are signalled only by a fade. | [seen] 356 of 984 px visible at 390. | Acceptable; consider a "More" control. |

### 3.7 Accessibility (WCAG 2.1 AA)

| ID · Sev | Location | User impact | Evidence | Fix |
|---|---|---|---|---|
| A-1 · P1 | [ui.tsx:35,37](../client/src/components/ui.tsx#L35), [Scout.tsx:228-347](../client/src/pages/Scout.tsx#L228) | Keyboard and screen-reader users cannot change page, pick a recent search or template, or clear filters (2.1.1, 4.1.2). | [seen] 15 links without an address on the live landing, none in the tab order. [code] about 20 in total. | Real buttons for actions, router links for navigation. |
| A-2 · P1 | [styles.css:59,66](../client/src/styles.css#L59), [theme.css:101](../client/src/theme.css#L101) | Secondary and ghost buttons show nothing when focused (2.4.7). | [seen] no style change on keyboard focus for "Refresh", "Remove", "Sign out". Inputs keep only a 1.37:1 halo [code]. | One `:focus-visible` outline rule in the brand violet. |
| A-3 · P1 | [theme.css:19-20](../client/src/theme.css#L19) | Hints, sub-lines and table headers are hard to read (1.4.3). | [seen] muted text 4.24:1 on white and 3.6 to 3.9 on tints: 971 text nodes on 31 screens; placeholders 2.42. | Muted to `#686582` (5.57:1); placeholders use muted. |
| A-4 · P1 | [Admin.tsx:64](../client/src/pages/Admin.tsx#L64), [AdminOverview.tsx:61](../client/src/pages/AdminOverview.tsx#L61) | A keyboard user cannot open any client in admin (2.1.1). | [seen] 38 to 41 click-only rows with no control inside. | Make the client name a link. |
| A-5 · P2 | [App.tsx:165,190](../client/src/App.tsx#L165), [Usage.tsx:39-41](../client/src/pages/Usage.tsx#L39) | No main landmark, no skip link, the only h1 is the logo, Usage has two (1.3.1, 2.4.1). | [seen] no `main` on any client screen; 11 tab stops before content. | Add `main` and a skip link; give each page its own h1. |
| A-6 · P2 | [Scout.tsx:262-291](../client/src/pages/Scout.tsx#L262) | Sub-tabs and filter chips do not say which is selected (4.1.2). | [code] tab roles without selected state or panels. | Complete the tab pattern, or use pressed buttons. |
| A-7 · P2 | [Scout.tsx:329-332](../client/src/pages/Scout.tsx#L329) | A result card's checkbox is named by the entire card text. | [code] one label wraps the whole card. | An article with a labelled checkbox. |
| A-8 · P2 | [Motion.tsx:39-47](../client/src/components/Motion.tsx#L39), [ui.tsx:305](../client/src/components/ui.tsx#L305) | The credits pill announces a counting number; reset date and match reasons exist only in hover tooltips. | [code]. | Announce the final value once; print the reasons in the card. |
| A-9 · P2 | [Research.tsx:272,332](../client/src/pages/Research.tsx#L272) | Checkbox groups have no group label; up to 100 selects share the name "Role". | [code]. | Fieldset and legend; "Role for <name>". |
| A-10 · P2 | [Scout.tsx:177-179](../client/src/pages/Scout.tsx#L177) | After a push, focus stays on a now-disabled button and the result is not announced (2.4.3, 4.1.3). | [code]. | Move focus to the notice; one persistent status region. |
| A-11 · P2 | [Charts.tsx:43-87](../client/src/components/Charts.tsx#L43) | Unselected chart dots are 1.3 to 1.5:1 against the card (1.4.11). | [code] computed from the token values. | Darker soft colours or outlined dots. |
| A-12 · P2 | [Scout.tsx:111-129](../client/src/pages/Scout.tsx#L111) | The typing placeholder animates indefinitely with no pause (2.2.2); some transitions ignore reduced motion. | [seen] three transitions still active under reduced motion. | Stop after one pass; cover the rest. |
| A-13 · P3 | [styles.css:52](../client/src/styles.css#L52) | Some text is 11 px. | [seen] badges and counters on 21 screens. | 12 px minimum. |
| A-14 · P3 | [docs.ts:128,151](../server/src/docs.ts#L128) | The docs print button has no focus ring; docs can open dark from a light app. | [code]. | Add the ring; keep the docs light. |

### 3.8 Perceived performance

| ID · Sev | Location | User impact | Evidence | Fix |
|---|---|---|---|---|
| P-1 · P2 | [App.tsx:7-29](../client/src/App.tsx#L7), [vite.config.ts:24-32](../client/vite.config.ts#L24) | Every client downloads the whole admin before anything shows. | [seen] one 400 KB script (107 KB compressed); usable after 5.7 to 11.1 s on five cold loads from the test location; the script alone took 3.5 to 6.8 s. | Load the admin routes on demand. |
| P-2 · P2 | [index.ts:51](../server/src/index.ts#L51) | Returning users re-download the script and stylesheet every hour. | [seen] hashed files served with `max-age=3600`. | One year, immutable, for hashed files. |
| P-3 · P2 | [Logo.tsx:23-33](../client/src/components/Logo.tsx#L23) | The header loads four logo pictures to show two, each about 7× larger than displayed. This came in with the 24 December logo change. | [seen] 6 images, 120 KB on the live entry; mark 247×256 shown at 35×36. | One colouring in the page; export at twice display size. |
| P-4 · P2 | [index.html:14-16](../client/index.html#L14), [App.tsx:50-83](../client/src/App.tsx#L50) | First paint waits on a third-party font stylesheet, then an empty page, then three round trips. | [seen] chain: page, script, sign-in, account and options, about 240 ms each from the test location. | Self-host the font; put a static header in the page shell. |
| P-5 · P2 | [keep.ts:66-84](../client/src/keep.ts#L66), [Scout.tsx:85-88](../client/src/pages/Scout.tsx#L85) | Each tick or keystroke rewrites the whole result to storage; lag grows with page size. | [code]; [seen] 5.4 KB entry for 10 rows. Typing lag not measured. | Delay the storage write; store ticks separately. |

## 4. Cross-cutting matrices

**Severity by category**

| Category | P0 | P1 | P2 | P3 |
|---|---|---|---|---|
| Navigation | 0 | 0 | 5 | 0 |
| Workflows | 0 | 4 | 6 | 1 |
| Feedback | 0 | 2 | 6 | 0 |
| Forms and copy | 0 | 0 | 5 | 2 |
| Layout and design system | 0 | 0 | 6 | 1 |
| Responsive | 0 | 2 | 6 | 1 |
| Accessibility | 0 | 4 | 8 | 2 |
| Performance | 0 | 0 | 5 | 0 |
| **Total (66)** | **0** | **12** | **47** | **7** |

**Effort against impact**

| | High impact | Medium impact |
|---|---|---|
| **Under a day** | W-1, W-2, W-3, R-1, R-2, A-2, A-3, A-4, F-1 | F-7, D-1, R-3, R-4, R-6, P-2, P-3, N-5, M-1, M-6, D-4 |
| **Days** | F-2, A-1, W-4, N-1, N-2 | W-5, W-6, A-5, A-6, A-7, F-3, F-4, M-2, M-3, R-5 |
| **Weeks** | D-2, P-1 with P-4 | A-8 to A-11, D-5, W-11 |

**State coverage** (✓ handled, ~ partial, ✗ missing)

| Surface | Loading | Empty | Error | Success | Edge |
|---|---|---|---|---|---|
| Entry / boot | ✓ | n/a | ~ no retry | ✓ | ✗ lost session |
| Scout | ~ overlay only | ✓ | ~ off-screen | ✓ | ✓ search widened |
| People / Companies / Industries | ~ overlay only | ✗ zero results | ✗ no retry | ✓ | ~ |
| Company lookup | ~ overlay only | ✓ | ✓ | ✓ | ✓ name chooser |
| Local businesses | ~ overlay only | ✓ | ~ | ✓ | n/a |
| Daily finders | ✓ | ✓ | ✗ stuck on "Loading…" | ✓ | ✗ phone layout |
| Targeting | ✓ | ✓ | ✓ | ✓ | ✗ unsaved changes |
| Activity / Usage | ✓ | ✓ | ~ | n/a | ✗ Usage when off |
| People drawer | ✓ | ✓ | ✓ | ✓ | ✓ |
| Push | ~ no cancel | n/a | ✗ false success | ✓ | ✗ double press |

**Accessibility checklist**

| Check | Result |
|---|---|
| Page language, zoom not locked | Pass [seen] |
| Fields have labels; controls have names; images have alt text | Pass [seen] |
| Dialog focus handling (drawer) | Pass [seen] |
| Main landmark, skip link, heading per page, page titles | Fail (A-5, N-3) |
| All actions reachable by keyboard | Fail (A-1, A-4) |
| Visible focus on every control | Fail (A-2) |
| Text contrast 4.5:1 | Fail for muted text and placeholders (A-3) |
| State exposed on tabs and toggles | Fail (A-6) |
| Status messages announced | Partial (A-8, A-10) |
| Reduced motion | Partial (A-12) |
| Touch targets | Fail on phones (R-5) |

## 5. Open questions and unverified areas

- **Pushes were not exercised anywhere.** Sample mode disables them and the live account was not touched. W-1, F-1 and the double-press risk rest on code; whether a double push can spend credits twice is unverified.
- **Inside the CRM frame:** not tested. Open points are whether the Remove dialog is suppressed, how tall the frame is, and whether auto-focus works across origins.
- **Zero-result and upstream-failure screens on live data** were not seen, because sample mode always returns rows.
- **Load times** were measured from one location with about 240 ms round trips to the server. A US visitor will see less; the bundle and caching findings hold regardless.
- **Live admin** was not opened (no admin key was used). Admin findings come from the local copy.
- **Local businesses and Usage are switched off** for the live account that was inspected, so those tabs were checked locally only.
- **Screen-reader output** was not listened to; those findings are from markup.
- **Outside UI scope, for whoever owns key handling:** the access key is kept in the browser's session storage, and the admin "Open as this client" link carries it in the address.
