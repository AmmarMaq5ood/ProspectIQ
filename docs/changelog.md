# What's new

*Changes to ProspectIQ, newest first. One entry per shipped feature.*

## 25 December 2026

- **A push always tells the truth**: when nothing could be written to Launchpad the page now says so in red, with the reason, and keeps your ticks so you can try again. When some leads went in and some did not, the two are listed separately. If a push or a finder save is refused, the message appears in the bar or form you clicked, not at the top of the page. The Push button is off, with the reason beside it, while an account is not connected to Launchpad.
- **Run now and Remove ask first**: "Run now" on a finder shows what it will add and how many lookup credits it can use before it runs, and Remove names the finder it is about to delete. Both questions appear in the page.
- **Waiting is no longer a trap**: after 15 seconds the wait card says the request is taking long, and a search can be stopped from there. The page behind the card can no longer be reached with the keyboard while it is up, and Push and Save buttons stay off until the running request has finished.
- **Search again works**: on People, Companies and Industries, a search that failed can be run again with **Try again** or the Search button, and pressing Search with no filters says to add one.
- **Company lookup findings stay with their company**: findings typed under "More options" go with the company they were typed for and are cleared when another company is looked up.
- **Keyboard and screen readers**: recent searches, templates, the page buttons, "Clear all" and the other in-page links can be reached with Tab and used with Enter or Space; every button and field shows a clear outline when it has keyboard focus; in admin each client's name is a link.
- **Easier to read**: hint text, sub-lines and table headers are darker, and field placeholders use the same colour.
- **Phones and tablets**: the finder list, the Scout start page, the push bar and the Usage tables fit a phone screen; fields no longer zoom the page on iPhone; the admin panel opens on its content on a tablet and no longer scrolls sideways on a phone.
- **Smaller things**: filter groups stay open when their last value is removed; the thin progress bar sweeps again; Activity counts read correctly ("1 event", "2 pushes"); an account on a free trial that runs out of credits is told about the trial, not a monthly reset; the dark admin theme keeps its status colours; pages load less on a return visit, and the logo files are smaller.

## 24 December 2026

- **Final logo**: the designed ProspectIQ logo (a person in a magnifier with an orbit stroke and a spark, and "by Launchpad" under the name) replaces the earlier mark in the header, on the sign-in page, in the admin side bar in both its light and dark themes, on these pages, as the browser and home-screen icon, and in the picture chat apps show for a pasted link.
- **Colours match the logo**: buttons, links, active tabs, the credits ring and the charts' violet now use the logo's violet, in the app, the admin panel in both themes, and on these pages.

## 16 December 2026

- **Free trials**: an account can be put on a free trial with its own credits for a set number of days. The length, the credits, how many daily finders may run and what happens at the end are set per account on the new **Free trial** section of the client page, starting from the defaults on Settings ({{trial_days}} days and {{trial_credits}} credits as they stand now). During a trial the header shows the days left and the ring counts the trial's credits; the monthly allowance waits. When a trial ends, the account is either locked until it is moved to a plan (the client sees a trial-ended page with the support email, and the finders stop) or carries on by itself with its monthly allowance. A trial can be extended, ended early or moved to a plan at any time, and a new client can start on one from the New client form. Every step is written to the credit history and the activity log.
- **Link previews**: a ProspectIQ link pasted into a chat now carries a title, a one-line description and a share image for apps that show link previews, and each docs page carries its own title. The pages stay out of search engines as before.
- **New logo and icon**: ProspectIQ has its own mark, a person inside a magnifier lens, in the header, on the sign-in page, in the admin side bar, on these pages and as the browser and home-screen icon.

## 18 November 2026

- **Nothing you searched is lost**: every search on Scout, People, Companies, Industries, Company lookup and Local businesses stays as it was left while ProspectIQ is open: the results, the ticks, the roles, the edited research note, what was pushed. Each tab reopens on its last search, the browser's back button and a reload restore it without searching again, and **Refresh** runs it again on request. Clicking the open tab starts fresh. Company lookup and Local businesses now carry their search in the page address like the other tabs.
- **People at a company, in place**: every company on Scout, Companies, Industries and Local businesses has a **People** button that lists the people there in a side panel, with selection, roles and Push to Launchpad inside it. It replaces the small "people here" link that left the search.
- **Companies or their people, one switch**: a company request on Scout can be shown as **People at these companies** (the client's usual titles at those same companies) and back, without retyping.
- **Requests find more**: industry words are searched in the forms companies are filed under, so "valve manufacturers" also searches valves, industrial valves and valve manufacturing, and "electrical distributors" searches electrical distribution, supplies and wholesale. A department is no longer added on top of job titles. Measured on the same requests before and after: purchasing managers at valve manufacturers in Texas, 0 to 253; electrical distributors in Costa Rica, 0 to 20; fire protection equipment manufacturers in the United States, 30 to 352.
- **An empty search is loosened, and says so**: when nothing matches every condition, Scout drops the department, then the seniority, then the company size, then widens the place, stopping at the first that finds results, and lists what it changed.
- **Results first**: the list appears as soon as the search returns; the written one-line reasons follow a few seconds later. First results now take roughly half as long as before.
- **Company lookup by name**: a name works as well as a website. Several companies by one name are offered to choose from, each with its website, industry, place and size.
- **Scout to Google Maps**: company results and empty results link to the same request on the Local businesses tab, for small and local firms the research database is thin on.
- **Smaller things**: the tab bar stays on one row at any width; result tables fit beside the filters and keep the People button in view when they must scroll; the Search button in the filter rail stays visible; the page no longer scrolls sideways on phones; a dropped connection to the research database is retried once and reported in plain words; filters typed but not yet searched survive a tab change; the research note no longer carries an imports line unless findings were typed; sample mode shows varied companies and titles.

## 4 November 2026

- **Features per client**: a new Features tab on each client in admin, one card per feature with its switch, what it does, what disappears when it is off and whether the key it needs is set, plus a preview of the client's tab bar. Targeting and Local businesses can now be switched off per client: the tab disappears, the server refuses the requests, and with Targeting off nothing is matched or tagged and finders push everything. The email waterfall, Activity and Usage switches moved here from the Credits and Keys tabs. Every change is written to the client's activity log. Existing clients keep everything they had.

## 22 October 2026

- **Local businesses tab**: hotels, restaurants, clinics, dealers and other local businesses from Google Maps, by kind and area. Results carry the category, rating and reviews, address, phone and website, twenty a page. Ticked businesses are pushed as company records with those facts on them, at no credit cost, and a People button finds the buyers at any business with a website. Admin: a Google Maps Platform key (Places API) in Settings or per client, with a SerpAPI key as the alternative source, a per-search cost for the Costs page, and Maps searches counted on the Costs and Usage pages. Without a key the tab shows sample places.

## 19 October 2026

- **Second UI pass**: the filter tabs show their active conditions above the results, people rows get avatars and companies a mark, the company lookup lays the company out as facts, Targeting is two panels with folds and a sticky save bar, and every accordion opens and closes with motion. Usage and the admin dashboards draw dotted day columns, thin stacked month bars with a legend, delta chips against the period before, and a used-against-left credits bar. Company rows link out with website, LinkedIn and phone icons, and the admin cost and waterfall breakdowns sit in full-width tables.

## 17 October 2026

- **Targeting**: a client-facing ideal customer profile (titles, seniority, department, industries, locations, company size, revenue, exclusions), mirrored in admin. Matching leads are highlighted and sorted first on Scout and the filter tabs, with an "ICP matches" selection. Pushed contacts get the ICP Match, Lead Priority and Research Summary fields and the tags icp-match, hot-lead, target-match and high-priority; the summary also goes into the research note. Daily finders can push only ICP matches.

## 16 October 2026

- **Docs split by audience**: clients see only the client guide, with no link out of Launchpad. The overview, admin guide and changelog open with the admin sign-in or the team docs link from Settings.
- **Screenshots** in the product overview, client guide and admin guide, and a ProspectIQ icon in the browser tab.
- **Email waterfall page** in admin: hit rate, verified share, cost per email and speed from every lookup, plus a tester that runs the waterfall on a pasted list or a Scout search without pushing anything.
- **Documentation** lives in the app: product overview, client guide, admin guide and this page, with a Guide link in the client header and a Docs link in the admin sidebar.

## 15 October 2026

- **Scout** is the new name of the first tab. It was called Ask; the rename keeps it apart from Launchpad's own Ask AI.
- **Finders at a time**: at most two finders run per account at once, adjustable per client in admin.
- **Email waterfall**: a second email source for people the research database has no email for, with a time budget per push. Off by default, switched on per client.
- **Admin feed**: the Overview activity feed is paged and filterable by kind and client.
- **Costs page**: monthly spend by account, feature, model and day.
- **API keys in Settings**: the research database, AI and waterfall keys are managed from the dashboard and shown masked.
- **Top up**: one click restores a client to the full monthly allowance.

## 14 October 2026

- **Daily cap on automatic pushes**: finders add up to 50 leads a day per account, counted in the client's timezone. The limit and its progress are shown on the finders list.
- **Client UI pass**: one clear hierarchy per screen, highlighted pills, tidier result cards.

## 13 October 2026

- **Activity log** on a client tab and across clients in admin.
- **Admin app** with a sidebar, Overview and dark mode.
- **Monthly credits** that reset on the 1st in the client's timezone, bonus credits, a support email shown when credits run out.
- **One menu link for every sub-account**, matched by location id.
- **Already in Launchpad** detection on results, skipped by finders.
- **First release** of the Node and React rebuild: multi-client, with an admin panel, served at js.launchpadinnovations.ai/prospectiq, deployed automatically on every push to main.
