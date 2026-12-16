# Admin guide

*Onboarding, credits, keys and costs for the agency. Last updated {{updated}}.*

## Signing in

Open {{app_url}}/admin and enter the admin key. The sidebar has Overview, Clients, Costs and Settings, a dark mode toggle, and **Open as** to see the app the way a client does. Add `?as=<client slug>` to any client URL to act as that client.

## Overview

Totals across all clients and the agency-wide activity feed, newest first. The feed is paged and can be filtered by kind (pushes, finder runs, searches, credits, admin changes) and by client.

![Overview](img/admin-overview.png)
*Overview. Click a client in the table to manage it.*

## Adding a client

Clients → **New client**, then work through the sections on the client page.

![A client page](img/admin-client.png)
*A client page. The sections down the left side are the steps below.*

1. **Launchpad connection**. The sub-account's location id, a private integration token, the Launchpad app address and the outreach pipeline. **Test connection** lists the sub-account's pipelines so you can pick one. Save the location id: it is how the one menu link finds this client.
2. **Profile**. What they sell, who buys it, the industries to search, the roles to assign and the outreach angles. **Draft with GPT** reads the client's website and writes a first pass; edit it before saving. The profile shapes how requests are read, which titles Company lookup searches for and what the research notes say.
3. **Templates**. Ready-made requests the client sees on the Scout tab, grouped by theme, one per line, written the way a person would ask. Up to six per group are shown.
4. **Keys & limits**. Leave the keys blank to use the agency keys from Settings. Set the daily cap on automatic pushes and how many finders may run at a time, and switch the email waterfall on if the client should get it.
5. **Access & links**. The client's own menu link with their access key. **Rotate** the key if it leaks. Most agencies use the one universal link from Settings instead and add it once at agency level.

Tick **Start on a free trial** on the New client form to start the account on a trial with the defaults from Settings. Whether the tick starts on is a setting too. See Free trial below.

## The client page, section by section

### Features

What this client can use, one card per feature with the switch, what it does and what disappears when it is off. Each switch saves at once and is written to the client's activity log; a strip at the top previews the client's tab bar as it stands.

![The Features tab: the client's tab bar as it stands, then one card per feature with its switch](img/admin-features.png)

- **Targeting**: the Targeting tab and everything it drives (matching, highlights, the ICP tags and fields, lead summaries, "ICP matches only" on finders). Off hides the tab and switches matching off; finders then push everything they find. The saved targeting is kept.
- **Local businesses**: the Google Maps tab. Off hides it and refuses Maps searches for the account. The card says whether a Maps key is set; without one the tab shows sample places.
- **Email waterfall**: on or off for this client. When on, pushes ask a second source for emails the research database lacks, within a time budget. The agency pays for those lookups; the client sees them as ordinary credits. The card says whether a waterfall key is set.
- **Activity tab** and **Usage tab**: whether the client sees them. Both stay readable to you here either way.

New clients start with Targeting, Local businesses and Activity on, and the email waterfall and Usage off.

### Free trial

A trial gives an account its own credits for a set number of days. While it runs, pushes and finders spend the trial's credits and the monthly allowance waits.

![The Free trial section of a client on a trial: where it stands, the fields that change it, and the buttons that finish it](img/admin-trial.png)

- **Start a free trial**: the length in days, the trial credits for the whole trial, how many daily finders may run at a time, and what happens when it ends. The fields start from the defaults on Settings.
- **When the trial ends**, one of two things happens, as chosen for that trial:
  - **Lock the account until it is moved to a plan**: the client sees a "Your free trial has ended" page with the support email, nothing can be searched or pushed, and the finders do not run. You can still open the account as the agency.
  - **Carry on by itself with the monthly allowance**: the trial closes on its last day and the monthly allowance starts, with nothing for you to do.
- **Change this trial**: the last day (the trial runs to the end of that day in the client's timezone), the **+ 3 / + 7 / + 14 days** buttons, the credits, the finders and what happens at the end. Adding days to a trial that has already ended counts from today and opens the account again.
- **Move to a plan**: closes the trial now and starts the monthly allowance you enter, with a full month of credits.
- **End the trial today**: stops it early, then does what "When the trial ends" says.
- If the trial's credits run out before the last day, pushes and finders stop and the client is told who to email to choose a plan. Raise the trial's credits here, or add bonus credits on Credits & limits, to give more.
- Accounts on a trial are marked on Overview and on the Clients list with the days left, and an ended trial is marked in red.

### Credits & limits

While an account is on a free trial, the ring, **Used** and **Left** on this page show the trial's credits, and a bonus or a top-up goes to the trial. The monthly allowance starts when the trial is over.

- **Monthly allowance**: the credits that reset on the 1st in the client's timezone. Default {{monthly_credits}}.
- **Bonus credits**: extra credits for the current month only.
- **Top up to full**: resets the month's usage so the client is back at 100% of the allowance. Use it when a client has run out mid-month and you have agreed to cover it.
- **Automatic pushes per day**: the cap for all of the client's finders together. Default {{daily_cap}}.
- **Finders at a time**: how many finders may be running. Default {{max_finders}}. Zero switches finders off for the account.
- The ledger under the controls lists every allowance change, bonus and top-up with who did it.

### Targeting

The client's ideal customer profile, the same form they see on their own Targeting tab, so you can set it up for them or tidy what they entered. Leads that meet every condition are ICP matches (hot), at least half are target matches (high priority). Both are highlighted on the client's screens, tagged in Launchpad (`icp-match`, `hot-lead`, `target-match`, `high-priority`) and written to three contact fields that ProspectIQ creates in the sub-account on the first push: ICP Match, Lead Priority and Research Summary. The summary is two or three sentences per lead written against the targeting, also added to the research note. A switch sets whether new finders push only ICP matches; each finder can still be changed on the client's Daily finders tab or under Finders here.

### Keys

- **Research database key**, **AI key**, **email waterfall key** and **Google Maps key** per client, for clients who bring their own. Blank means the agency keys. Whether a feature is switched on is set under Features, not here.

### Finders

Every finder the client saved, with its schedule, last run and next run. You can pause, run or remove any of them.

### Activity and Usage

The client's own log and usage, the same views the client sees, plus the entries made by admins.

## Settings

- **Universal menu link**: `…/?loc={{location.id}}&k=<secret>`. Added once in Launchpad at agency level under custom menu links, it opens each sub-account's own ProspectIQ, matched by the location id saved on the client's connection. Sub-accounts not set up yet see a "not switched on" page. **Rotate** the secret if it leaks; the old link stops working at once.
- **Team docs link**: the product overview, this guide and the changelog, for the team and sales. Clients never see these pages. Without the link or an admin sign-in, the docs show only the client guide, with no link out of Launchpad. Opening the link once unlocks the pages in that browser for 30 days.
- **Support email**: shown to clients when they run out of credits, when a free trial ends, and in the finders' limit messages.
- **Free trial defaults**: what a new trial starts with: the length in days, the trial credits, the finders at a time and what happens when it ends, plus whether new clients start on a trial. The defaults apply to trials started from then on; a running trial keeps its own settings.
- **Cost per lookup credit**: what the agency pays per credit, used by the Costs page.
- **API keys**: the research database, the AI model, the email waterfall and Google Maps for the Local businesses tab: a Google Maps Platform key from Google Cloud with "Places API (New)" enabled and billing on, or a SerpAPI key as the alternative. Google is used when both are set. Keys are shown masked once saved. **Remove** clears one. A key pasted here is used by every client without a key of their own.
- **Google Maps search cost**: what the agency pays per Maps search (Google's per-request price after the free allowance, or a SerpAPI plan price ÷ searches included), used by the Costs page. 0 shows counts only.

## Email waterfall

The waterfall's own page: every lookup the app made, from pushes, daily finders and the tester, with the four numbers that matter: the hit rate on people the research database had no email for, the share that came back verified, the cost per found email, and the average seconds per lookup against the 30-second budget a push allows.

**Try it** runs real lookups without pushing anything and without charging any client. *Paste people* takes a name and company domain per line, or a LinkedIn URL, and is the way to check accuracy on people whose email you already know. *From a Scout search* mirrors a push: it reads the request, searches, reveals each person (a research credit only when the database returns an email), then runs the waterfall on the rest. Results stay in the test history; the lookups also show on the Costs page as "Waterfall tests".

![The Email waterfall page with a month of lookups](img/admin-waterfall.png)
*The Email waterfall page with a month of lookups.*

## Costs

Pick a month. The page shows the agency's spend by account, by feature (Scout, the research tabs, company lookups, daily finders, the email waterfall), by AI model and by day, with searches, lookups, credits, AI calls, tokens and errors. Costs come from the usage log, so they cover every call the app made, not only the pushes.

## Day-to-day tasks

| Task | Where |
| --- | --- |
| A client ran out of credits | Client → Credits & visibility → add bonus credits or **Top up to full** |
| Put a client on a free trial | Client → Free trial → **Start free trial**, or tick it on the New client form |
| A trial needs more time or credits | Client → Free trial → **+ 7 days**, a later last day, or more trial credits |
| A trial client is ready to pay | Client → Free trial → **Move to a plan** with their monthly allowance |
| A client wants more automatic leads | Client → Keys & limits → raise **Automatic pushes per day** or **Finders at a time** |
| Switch on the email waterfall for a client | Client → Keys & limits → **Email waterfall** |
| A finder is misbehaving | Client → Finders → pause it, or open the client's Scout tab with **Open as** and inspect the search |
| Rotate a leaked key | Client → Access & links → **Rotate**, or Settings → **Rotate** for the universal link |
| See what a client did today | Client → Activity, or Overview with the client filter |
| Check what this month cost | Costs |

## Behind the scenes

- Each client's data lives in its own folder on the server: profile, pushed leads, finders, activity, credit ledger and usage log. The agency settings live beside them. Back up the data folder; everything else is rebuilt from the code.
- Finders run inside the server process every five minutes, in each client's timezone. No cron is needed.
- Without a research key the app runs in sample mode: canned results, nothing written, pushes disabled. Add `?sample=1` to any URL to force it for a demo.
- Deploying, logs and the update script are described in the project README.
