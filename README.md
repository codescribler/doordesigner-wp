# Hertfordshire Doors — Door Designer (WordPress plugin)

An **enquiry-only** composite-door configurator for Hertfordshire Doors. A customer
visually designs an Endurance composite door; the chosen spec is captured in
Endurance's **exact option vocabulary** and sent to the business as an enquiry
(emailed + stored in wp-admin). It deliberately shows **no price**, asks for **no
sizes**, and does **not** let the customer pick a lock/cylinder — those belong to
the survey/quoting step.

The captured spec feeds an existing downstream "quote-creator" workflow that
re-creates the design in Endurance's trade portal to price it, so label strings are
preserved exactly.

## Status

| Area | State |
|------|-------|
| Plugin backbone (activation, shortcode, scoped assets, REST, DB, admin, updater) | ✅ built |
| Enquiry capture → validate → save → email (with structured payload) | ✅ built |
| GitHub auto-update wiring | ✅ wired (needs the library vendored + repo URL set) |
| Guided visual wizard (one step at a time, category-first styles, live preview, progress, back/edit) | ✅ built — `assets/js/wizard/` implements Layout C flow; `tools/tests/test-wizard-controller.js` validates controller logic; step-config resolves per-type rules (Double=no frame-shape/+Master Leaf; Avantal=no internal-colour/knocker) |
| Funnel analytics | ✅ built — every wizard step and the final submit are reported to the site's `hdAnalytics` beacon (`assets/js/wizard/funnel.js`), stamped with the plugin version so the manager's Marketing page shows completion per release |
| Lead source | ✅ built — a Designer 4 lead, an added door and a Classic enquiry carry `foundVia`, where the visitor first came from (e.g. `google`), to the manager event or the owner's email. The label comes from the HD Analytics plugin (1.10.0 or later); without it the lead goes out with no source. The referrer itself is never stored (`includes/class-hd-found-via.php`) |
| Compact "customer view" catalogue (REST) | ✅ built — serves 176 KB instead of the 1.2 MB full file |
| Layer model + assembler (`tools/build-render-model.js`, `assets/js/render-model.js`) | ✅ built & validated across all 4 types — shared Node/browser assembler resolves style/colour/cassette/glazing/frame/handle/knocker + double-door leaves into geometry-placed layers (`data/render-model.json`, 253 KB) |
| Browser compositor (canvas) + UI wiring | ✅ built — `assets/js/preview.js` paints the layers; app fetches `/render-model`, renders on every change; `/preview-test.html` is a standalone QA harness (no WordPress needed) |
| Sidelight rendering | ✅ built — door shifts into the centre, frame swaps to the wide variant, side panels drawn (Left/Right/Double + midrail/half-flag). Approximation: side glass uses the captured representative pattern (per-glass/solid-slab fidelity is a fast-follow); toplight shapes not yet captured |
| Image mirroring (download Endurance assets, serve locally) | ✅ built (`tools/mirror-images.js`) — downloads all captured image URLs to `assets/img/endurance/`; set **Preview image base URL** in Settings to the mirror |
| Handle/knocker hardware-colour recolour | ⚙️ best-effort (uses captured baseline colour); full recolour is a fast-follow |
| Designer 3 (`designer3`, funnel `door-designer-v4`) | ✅ built (v0.5.0) — type and style, then the finished door with "+" dots and a toolbox; email save; then side/top lights, the quote or a call back. See **Designer 3** below |
| Designer 4 (`designer4`, funnel `door-designer-v5`) | ✅ built (v0.8.0, not yet released) — Designer 3's door with no handle until one is picked, the email as the lead, then the doorway by picture, details, and a My designs page from the emailed link. See **Designer 4** below |
| Brand styling (fonts/colours of hertfordshiredoors.co.uk) | ⚙️ brand accent colour + Glazed/Contemporary category split are tunables in `assets/css`; base templates shipped |

## Installation

1. Copy this folder into `wp-content/plugins/hd-door-designer/` (or install the
   release zip) and activate it.
2. Vendor the update library (one-off): `composer require yahnis-elsts/plugin-update-checker`
   (or drop it into `vendor/plugin-update-checker/`).
3. Drop the catalogue data file into `data/endurance-catalogue-full.json`
   (see **Catalogue data** below).
4. Create a page, add the shortcode `[hd_door_designer]`, and point your site's
   "Design your door" button at that page's URL.
5. Under **Door Enquiries → Settings**, set the recipient email and the GitHub repo URL.

### Shortcode

```
[hd_door_designer]
[hd_door_designer door_type="Single Door"]   // optional pre-seed
[hd_door_designer flow="swipe"]              // force a designer flow (not counted in A/B tests)
```

You can also pre-seed via URL: `…/door-designer/?door_type=Avantal`.
Any element on the site can launch the flow by linking to the page URL — the launch
button does **not** live in the plugin.

## Catalogue data (the data backbone)

The entire option catalogue — labels, Endurance option **IDs**, render **image
layers** (with geometry) and the **per-style glazing matrix** — is generated from
the live designer's own client-side state, not hand-built.

**To (re)generate it:**
1. Log in to the Endurance trade portal and open the Door Designer (`Default.aspx`).
2. Open the browser console (F12 → Console).
3. Paste the whole of [`tools/endurance-catalogue-extractor.js`](tools/endurance-catalogue-extractor.js),
   then [`tools/extractor-collections.js`](tools/extractor-collections.js).
4. Run:
   ```js
   await EXTC.captureAll();   // every collection of all 4 types, with each style's full slab (~15 min)
   EXTC.download();           // saves endurance-catalogue-full.json
   ```

Since December 2026 Endurance list styles one **Door Collection** at a time (Classic,
Country, Urban) and Avantal is a collection of the **Single Door**, not a door type.
`EXTC` walks every collection and merges them back into the plugin's four types. (The
older `EXT.captureAllTypes()` alone now captures one collection per type and no Avantal.)

It only mutates the in-progress design — it never saves or requests a quote. Don't
click Quote/Order while it runs.

### Catalogue drift / sync

Endurance change options over time. To sync:
1. `node tools/diff-capture.js data/endurance-catalogue-full.json <download>` — what changed.
2. `node tools/mirror-images.js <download>` — fetches the download's pictures, so step 3 can
   tell which new options Endurance has pictures for.
3. `node tools/ingest-capture.js <download>` — updates the catalogue. It keeps the catalogue's
   baseline door, names, ids and every option it has, and adds new options and per-style glass
   whose pictures exist. Renames, new ids, options Endurance no longer shows, and new options
   with no picture are printed for you to decide; none of them is applied.
4. Rebuild: `node tools/build-render-model.js` (writes `data/render-model.json` and
   `data/image-manifest.json`; `--test` prints a sample assembly), then
   `node tools/build-categories.js` if the styles or their glass changed.
   Re-mirror: `node tools/mirror-images.js` downloads every manifest image to
   `assets/img/endurance/` (`--only-missing` skips files already there);
   `node tools/mirror-images.js --check` lists any with no file.
5. `node tools/check-saved-options.js` — lists any option saved designs use that has gone.
6. On the live site, **Settings → Clear cached preview images**, so the site fetches the
   new pictures (it keeps each image it has fetched).

Logic never needs editing for content changes — the data is fully decoupled.

### Data shape

```jsonc
{
  "Single Door": {
    "doorType": "Single Door",
    "fields": {
      "<Heading>": {
        "heading": "Door Design",
        "category": 12,
        "current": "Ketu",
        "currentId": 0,
        "choices": [
          { "label": "Ketu", "id": 0, "images": [ { "url": "…", "urlRight": "…", "cx": 0, "cy": 0, "w": 0, "h": 0, "rotation": 0, "flipH": false } ] }
        ]
      }
    },
    "glazingByStyle": { "Ketu": [ { "label": "Satin", "id": 0 } ] },
    "capturedAt": "…"
  },
  "Double Door": { … }, "Stable Door": { … }, "Avantal": { … }
}
```

Field order differs per door type — everything is keyed by **heading**, never index.

## Enquiry payload

Every stored enquiry and notification email carries a machine-readable payload in
Endurance's vocabulary, so the quote-creator (or Claude) can rebuild the door:

```json
{
  "reference": "HD-2026-000123",
  "designName": "Front door option 1",
  "submittedAt": "2026-06-26T10:00:00Z",
  "customer": { "name": "…", "telephone": "…", "email": "…", "postcode": "…" },
  "design": {
    "Door Type":  { "label": "Single Door", "id": 0 },
    "Door Design":{ "label": "Ketu", "id": 0 }
  },
  "derived": { "suggestedLock": "Guardian5 Lock" }
}
```

Labels are resolved **server-side from the catalogue by id**, so they match the
downstream portal exactly (including odd casing / trailing spaces). `suggestedLock`
is derived from the handle and is **non-binding** — the lock is decided at quoting.

`designName` is the customer's own name for the design. `customer.telephone` is an empty
string when no phone was given.

## Nothing is ever silently dropped

Hard-won rules — a real enquiry was lost in September 2026 when browser autofill
filled the anti-spam field and the server answered with a fake success:

- **Honeypot hits are stored, not discarded.** A filled `hd_hp` field marks the enquiry
  `status = flagged`, adds `"flags": ["honeypot"]` to the payload and prefixes the
  notification subject with `[Possible bot]`. The customer still sees the normal
  thank-you and gets the acknowledgement email. Treat flagged rows as real unless the
  details look fake.
- **Failed submissions are recorded and emailed.** Any POST to `/enquiry` that does not
  end in a stored enquiry (validation error, database error, or a nonce
  failure the browser could not heal) is stored as a `status = failed` row (reference
  `HD-F-…`, no reload token) with whatever the customer typed, written to the PHP error
  log, and emailed to the enquiry recipients as `Door designer: submission FAILED — …`.
  Failure emails are throttled to one per IP per 10 minutes; rows are always stored.
  See `includes/class-hd-failure-log.php`.
- **Stale nonces heal themselves.** A designer tab left open past the nonce lifetime used
  to fail with "Cookie check failed". `assets/js/api-client.js` fetches a fresh nonce from
  `GET /nonce` and retries once (header `X-HD-DD-Attempt: 2`); only a failure on that
  retry counts as a failed submission.

Flagged and failed rows carry a coloured badge in **Door Enquiries** and a notice on the
detail view.

## The designer flows

- **Classic** (`assets/js/hd-door-designer.js` + `assets/js/wizard/`): door type → frame → style
  → … one step at a time. Reports to the analytics funnel **`door-designer`**.
- **Swipe** (`assets/js/swipe/`): browse every design first (a cover-flow showcase with filter
  chips), then door type (+ hinge side), colour (+ inside colour), glass, handle (+ finish),
  letterplate, knocker and side panels. Every screen is a swipeable carousel of the customer's
  own door with that option applied, with a helper line and a "Love it · next: …" button.
  Reports to its own funnel **`door-designer-v3`** (lower-case step keys; order in
  `HD_DD_Funnel.ORDER_V3`), so the manager's per-funnel "started" and step order stay correct
  for both. Choices go through the same wizard controller and step rules as classic, so the
  enquiry payload is identical.
- **Designer 3** (`assets/js/designer3/`, `assets/css/hd-designer3.css`): door type, then
  style, then the finished door straight away. Reports to funnel **`door-designer-v4`**. See
  **Designer 3** below.
- **Designer 4** (`assets/js/designer4/`, `assets/css/hd-designer4.css`): Designer 3's type,
  style and door, then three short steps and My designs. Reports to funnel
  **`door-designer-v5`**. See **Designer 4** below.

`assets/js/boot.js` starts whichever flow a visitor gets (forced by `?flow=` / shortcode
`flow=""`, else the running A/B test's arm, else the default flow). Shared by all of them:
`design-shared.js` (finish/furniture rules), `enquiry.js` (form, submit, thank-you).

**QA without WordPress** (`python -m http.server 8000` from the plugin root):
- `tools/swipe-test.html` — the swipe flow; `tools/phone.html` shows it at 390 and 360px.
- `tools/preview-test.html` — the classic flow.
- `tools/boot-test.html` — the real entry point with a stubbed WordPress and a running 50/50
  test; REST calls (exposure, enquiry) are logged to `window.__rest` instead of sent. It loads
  Classic and Swipe 2; Designer 3's scripts come from `includes/class-hd-assets.php` (the
  `-d3*` handles), which `tests/php/assets-designer3.test.php` checks.
- `tools/d4-test.html` — Designer 4 on its own, with a fake API in memory. See **Designer 4**.

### Keeping your own visits out of the stats

Open the designer once with **`?notrack=1`** (e.g. `hertfordshiredoors.co.uk/door-designer/?notrack=1`)
on each phone/browser you use. From then on that browser sends no designer analytics: no
hdAnalytics funnel steps or leads, no Clarity events, and no A/B-test exposure or conversion
(its enquiries still arrive as normal). A small "Analytics off (you)" tag shows while it's on.
**`?notrack=0`** switches counting back on. Being logged in to WordPress already stops the
site-wide analytics plugin counting you.

## A/B experiments

The designer has more than one flow (`classic`, `swipe2`, `designer3`; add more with the
`hd_dd_flows` filter). **Door Enquiries → Settings → Default designer flow** is what everyone sees
when no test is running.

**Start a test** under **Door Enquiries → Experiments**: pick the control (usually the
current default), the challenger, and the % of new visitors who get the challenger
(default 50). Only one test runs at a time. Each visitor is assigned in their browser
and kept on the same flow for 90 days; a visitor is counted once when the designer
opens, and converts once when they send an enquiry (flagged/honeypot enquiries count,
failed ones don't). Leads from visitors with no recorded designer visit are shown as
"unattributed" and not counted.

**Testing a flow yourself is never counted:** `?flow=swipe` in the URL or a shortcode
`flow="swipe"` forces that flow and skips the experiment entirely.

**The emails.** A daily check emails the enquiry recipients once when:
- **"Door designer A/B test: X is the clear winner"** — one flow has at least a 97.5%
  chance of genuinely converting better, after at least 14 days and 15 leads in each
  flow. The email gives each flow's visitors, leads and conversion rate, the chance the
  winner is better, the "expected loss if you pick" each flow (in conversion-rate
  points) and the days run.
- **"Door designer A/B test: no clear difference"** — 26 weeks (182 days) passed without
  a winner. That is a normal outcome: keep whichever flow you prefer.

The test **keeps running** after either email until you act on the Experiments page
(which always shows live numbers, whether or not the daily check has run):
- **Make X the default** ends the test and shows X to every visitor from then on.
- **Stop test** ends it and leaves the default unchanged.

Finished tests stay in the page's history with their final numbers.

**The win rule** lives in one place, `HD_DD_Experiment_Stats::default_rule()`, and can be
adjusted with the `hd_dd_experiment_rule` filter. Its thresholds came from simulations of
this site's traffic (≈18 designer starters and 4 leads a week): when there is no real
difference, about an 8% chance per direction of wrongly calling a winner; when there is
one, about a 1% chance of promoting the worse flow. With about 4 leads a week a doubling
usually shows within about 2 months and a +50% lift in about 3 months; smaller lifts
often never become clear. Expected loss is reported but never decides.

Files: `includes/class-hd-experiments.php` (state, `POST /experiment/expose`, conversion
listener, cron), `class-hd-experiment-stats.php` (the maths),
`class-hd-experiments-admin.php` (the page), `class-hd-experiment-notifier.php` (emails),
`assets/js/experiment.js` (browser assignment). Data: option `hd_dd_experiment`
(the live test), `hd_dd_experiment_history`, table `wp_hd_dd_experiment_visitors`.

## Review step: email me my design, then get an exact price

**This is Swipe 2 only** (`swipe2`, funnel `door-designer-v3`; `?flow=swipe` is an alias of
`swipe2`). The classic flow is the control in the Classic vs Swipe 2 A/B test, so it keeps the
original Review step ("Get my free quote") and the original quote form
(`assets/js/enquiry-quote.js`: name, telephone, email, postcode and a consent tick, all
required; it posts `form=quote` so the server applies those original rules and sends the
original customer email). `tests/js/control-arm.test.js` guards this: while an A/B test is
running, new Review-step work goes into the swipe flow, not the classic one.

The Swipe 2 Review step shows, from the top:

1. The door picture ("Your door is ready").
2. A one-line summary of the choices, with "See all options / edit" opening the full list.
3. The guide price (one line of text, set in Settings).
4. Proof: the Checkatrade rating line and a customer quote.
5. The two-step form (`assets/js/swipe/review-save.js`):
   - **Step 1, "Email me my design"**: an email address only. `POST /save` stores the design
     with `kind = save`, emails the customer a link back to it and sends the owner a note.
     A save is **not a lead**: it does not fire `hd_dd_enquiry_submitted` and does not count
     as an A/B conversion. At most 20 saves an hour are accepted from one connection.
   - **Step 2, "Get my exact price"**: name and postcode (phone optional).
     `POST /save/{token}/quote` turns the same row into an enquiry (`kind = enquiry`), sends
     the usual enquiry emails and is the lead and the A/B conversion.

   If the design is changed after step 1, the saved row is updated (`POST /save/{token}`)
   rather than a second row being made. A link to a design that was already sent as an
   enquiry shows "We already have this design." until the design is changed; a changed
   design starts again at step 1 as a new one.

On phones a floating button ("Email me my design", or "Get my exact price" for someone who has
already saved) scrolls to the form and steps aside once the form is on screen. There is no
button above the door picture.

Clarity events: `door_saved` (step 1) and `door_quote_submitted` (step 2, the conversion).
Funnel steps: `review`, then `saved`, then the lead. Both flows report an `opened` step when
the designer first draws.

In wp-admin, Door Enquiries lists saves and enquiries together, with filters for each; a save
carries a "Saved, no price requested" badge.

**Door Enquiries → Settings → Review step** holds the Checkatrade rating (out of 10), review count,
profile link and customer quotes (one per line: `Quote text | Name, Town`). Leave the
rating or count empty to hide the rating line; with no quotes, no quote is shown. The same
section holds the guide price text; leave it empty to hide the line.

Files: `assets/js/swipe/review-save.js` (the form; it saves through `assets/js/save/`),
`assets/js/swipe/swipe-view.js` (the screen), `assets/js/trust.js` (proof),
`includes/class-hd-save.php` (the `/save` routes, over `includes/class-hd-design-store.php`), `includes/class-hd-save-mailer.php` (the save emails),
`includes/class-hd-trust-settings.php` (settings). `assets/js/enquiry.js` is the older form
module: Swipe 2 still uses its thank-you screen and its snapshot and scroll helpers, not its form.
Design: `docs/superpowers/specs/2026-10-09-swipe-2-review-and-swipe-helpers-design.md`
(the earlier `2026-10-01-save-design-and-price-design.md` describes the release this replaced).

## Saving, and adding a new designer that saves to the same place

Saving is one part of the plugin; each designer is another part that plugs into it. Every
designer's doors land in the same table (`wp_hd_enquiries`), show in **Door Enquiries**, get the
same emails and follow-ups, and count in A/B tests the same way. A designer never writes its own
save code: it calls the contract below.

**Two ways to save.** A new designer picks one:

- **Save first, price later** (Swipe 2, Designer 3): `POST /save` stores the design against an
  email (a *save*: not a lead, not an A/B conversion; it starts the follow-up emails). Changes go
  to `POST /save/{token}`. `POST /save/{token}/quote` turns it into the enquiry (the lead and the
  A/B conversion); `POST /save/{token}/callback` is a lead but never a conversion.
- **The email is the lead, then My designs** (Designer 4): `POST d4/lead` stores the door as an
  enquiry (the lead and the conversion) and emails a My designs link. After that: `d4/door` (add),
  `d4/door/{token}` (change), `d4/door/{token}/remove`, `d4/details`, `d4/designs`.

Classic posts the original quote form to `POST /enquiry` (`assets/js/enquiry-quote.js`).

**In the browser**, `assets/js/save/`:

- `save-client.js` (`HD_DD_SaveClient.create({ api, cfg, flow, pageUrl?, experiment?, arrival?,
  getCanvas? })`) builds each request body (`saveBody`, `updateBody`, `quoteBody`,
  `callbackBody`, `leadBody`: it adds the page, the flow, the A/B arm, the honeypot, the door
  picture and where the visitor came from) and sends it (`save`, `update`, `quote`, `callback`,
  `enquiry`, `lead`, `addDoor`, `changeDoor`, `removeDoor`, `details`, `designs`; each resolves to
  `{ok, status, body}`). It also has `cleanEmail`, `validEmail`, `designKey`, `isExpired`,
  `honeypot()` and the shared error lines (`COPY`).
- `save-sync.js` (`HD_DD_SaveSync.create({ send, getDesign, body, token?, whenPainted?, ready?,
  on409? })`) keeps a stored design in step with the one on screen: `sync()` sends one update at
  a time, waits at most 4 s for the picture to finish drawing, and on a 409 either drops the
  closed record (`on409` given) or counts it as a failed update.

**On the server**, `includes/class-hd-design-store.php` (`HD_DD_Design_Store`, built once in
`HD_DD_Plugin`) is the one place a design is written: reading the email and design, the shared
error replies, the hourly limit (20 stored requests per IP, shared by `/save`, the call back,
`d4/lead` and `d4/door`), `create()` (the row, its picture, the honeypot flag, the A/B arm, where
they came from), `change_design()` and `claim()`. The routes in `class-hd-save.php`,
`class-hd-d4*.php` and `class-hd-enquiry.php` keep only their own checks, emails and hooks
(`hd_dd_design_saved`, `hd_dd_enquiry_submitted`, `hd_dd_callback_requested`). REST URLs,
replies and stored records are pinned by `tests/php/save-characterisation.test.php`.

**To add a designer** (say `designer5`):

1. Add the flow with the `hd_dd_flows` filter (`'designer5' => 'Designer 5'`). `/save` then
   stores it with that flow, and wp-admin's A/B screens can pick it.
2. Pick a way to save. Save first: post through `HD_DD_SaveClient` (`saveBody` / `save`, then
   `update`, `quote` or `callback`), as `designer3/d3-save.js` does. The email is the lead: add the
   flow with the `hd_dd_lead_flows` filter and send `flow: 'designer5'` in the `d4/lead` body; its
   doors then list in My designs like Designer 4's. If its business email should name the flow
   (repeated Frame Design labels), add it with `hd_dd_flow_on_payload`.
3. Register its scripts in `includes/class-hd-assets.php`, with `-saveclient` (and `-savesync`
   if it saves more than once) in their dependencies, and make `-boot` depend on its app.
4. Add it to `assets/js/boot.js`: a funnel name in `FUNNELS` (and its step order) and a case in
   `launch()`.
5. Add its `canRun…` check to `assets/js/experiment.js`, so a page missing its scripts falls back
   to Classic instead of breaking.

## Designer 3

**Flow** `designer3` (label "Designer 3"), funnel **`door-designer-v4`**. Open it yourself with
`?flow=designer3` (never counted in a test). The journey:

1. **Door type**, then **style** (a grid with Glazed / Solid / Contemporary / Georgian filters).
2. **The finished door** straight away: colour, handle, letterplate, knocker and the rest are
   pre-picked from what customers chose most for that style (`data/designer3-defaults.json`,
   handed to the browser as `HD_DD_CONFIG.d3Defaults`). Orange "+" dots on the door, and a
   toolbox (Colour, Door style, Handle, Letterplate, Knocker, More options), change any part.
   On phones the toolbox is a strip of tabs with a bottom sheet. After the 3rd change a
   dismissible "save it?" nudge shows once per visit. The **Save my design** box (email only:
   "Just your email. We'll send you a link to it.") is always on screen.
3. **After saving**: "Does your doorway have glass at the side or top?" Small chips pick one of
   Endurance's 24 `Frame Design` layouts, always by id (labels repeat), with the survey drawing
   (`assets/img/frames/`, resolved against `HD_DD_CONFIG.pluginUrl`). Nothing is pre-selected;
   "Just the door" moves on. Double Door skips the question.
4. **Quote or call back**: the guide price, the Checkatrade proof, then either
   **Get a no-obligation quote** (Swipe 2's form: the lead and the A/B conversion) or
   **Request a call back about this door** (name and phone).

A saved link reopens Designer 3 on the saved screen, even in a browser that is in the Classic arm.

**Funnel steps** (`HD_DD_Funnel.ORDER_V4`, lower case): `opened, type, style, shown, colour,
handle, letterplate, knocker, more, saved, frame, quoteform, callback`. The lead is the usual
`funnel.lead()` on a sent quote, not a step. Clarity events: `door_saved`,
`door_quote_submitted` (the conversion), `door_callback_requested`.

**Call back.** `POST /save/{token}/callback` turns the saved row into `kind = callback`, emails
the owner ("Call back requested — phone") and the customer, and fires
`hd_dd_callback_requested($payload, $id)`. It is a lead for the business, **not** an A/B
conversion: it does not fire `hd_dd_enquiry_submitted`, does not set `converted_at` and does not
call `funnel.lead()`. Each arm's call backs are counted on their own (in the test snapshot and
export below), never as leads. A design that was already sent returns 409, so nothing is
counted twice. Door Enquiries has a call-back filter and badge.

**Test data.** `HD_DD_Experiments::snapshot()` is the shape the manager app reads (each arm's
visitors, leads and call backs, the split changes and the decision); the HD Analytics plugin
carries it to the dashboard on its nightly push, or straight away with **Settings → HD Analytics
→ Push to dashboard now**. **Door Enquiries → Experiments → Download test data** saves the full
raw JSON (no names, emails or phones).

**Data and tools.**
- Top lights: `data/endurance-toplights.json` and the frame and glass images come from
  `node tools/build-toplights-data.js` (a capture of the Endurance page). The render model
  draws top lights only when asked (`{ toplights: true }`), so Classic and Swipe 2 draw the
  door exactly as before.
- Defaults: in wp-admin → Door Enquiries, paste `tools/capture-enquiry-designs.js` into the
  browser console; save the copied JSON as `tools/data/enquiry-designs.json`; run
  `node tools/build-designer3-defaults.js` (`--test` checks the rules). A missing or broken
  `data/designer3-defaults.json` is left out of the config, and the designer falls back to
  plain defaults.

Files: `assets/js/designer3/` (`d3-app.js` the controller; `d3-screens.js`, `d3-toolbox.js`,
`d3-save.js`, `d3-after-save.js`, `d3-frame-step.js`, `d3-callback.js` the screens;
`d3-defaults.js`, `d3-frame.js`, `d3-hotspots.js`, `d3-nudge.js` the rules), saving through
`assets/js/save/save-client.js` and `save-sync.js`,
`assets/css/hd-designer3.css`, `includes/class-hd-save.php` (the call-back route) over
`includes/class-hd-design-store.php`,
`includes/class-hd-assets.php` (loads it all; the JS version is the newest file under `assets/js`).
Design: `docs/superpowers/specs/2026-10-21-designer-3-design.md`.

## Designer 4

**Flow** `designer4` (label "Designer 4"), funnel **`door-designer-v5`**. Open it yourself with
`?flow=designer4&notrack=1` (never counted in a test, and your visit is kept out of the stats).
It is Designer 3's type, style and door screen, changed so the handle is the visitor's choice
(the style tiles show the doors without a handle):

1. **Your door** (step 1 of 3). The door is shown without a handle (a one-second preview of each
   kind of handle plays once, skipped with reduced motion). The Handle row, tab and dot glow until
   one is picked, and the handle choices open by themselves once the preview ends. The email box, "Email me this design and its price", is the lead: it sends a
   link to the design straight away and the price follows within 1 working day. Sending with no
   handle shows a speech bubble by the handle dot instead. A handle is required for a Designer 4
   door to be stored, in the browser and on the server. On phones the box starts as just the
   button, so the door and its options keep the screen; the first tap opens the email field.
2. **Your doorway** (step 2 of 3), when the door type offers side or top lights: pick the closest
   of six pictures, then the exact layout; side glass choices follow. It can be skipped.
3. **Your details** (step 3 of 3): name, postcode and phone, none required. Then "✓ Your estimate
   is on its way".

The email carries a link to **My designs**: every door saved under that email, each with its
price status, its doorway (or a prompt to add it), Open and adjust, and Remove (asks first).
A door on a closed deal shows its picture, name and date only. "Design another door" adds a door
to the same estimate.

The My designs link carries an owner key (`?designs=TOKEN&k=KEY`). Once the page has read it, the
key is taken out of the address bar and kept only in that tab's session storage. **The key does
not expire.** Changing the site's auth salt (`AUTH_KEY` or `AUTH_SALT` in `wp-config.php`) invalidates every
emailed My designs link at once. A bare `?design=TOKEN` link (wp-admin's "Open in designer", the
manager's design link) opens the door as a copy to look at: nothing is saved under its token.

Files: `assets/js/designer4/` (`d4-app.js` the controller; `d4-door.js`, `d4-ask.js`,
`d4-steps.js`, `d4-doorway-screen.js`, `d4-sideglass.js`, `d4-mydesigns.js`, `d4-card.js` the
screens; `d4-saved.js` opening a stored door; `d4-labels.js` the part labels with lines that replace the dots, placed by `d4-callouts.js`; `d4-handle.js`, `d4-doorway.js`, `d4-store.js` the rules and the REST calls), saving through
`assets/js/save/save-client.js` and `save-sync.js`,
`assets/css/hd-designer4.css` (loaded after Designer 3's, everything scoped under `.hd-d4`),
`includes/class-hd-d4*.php` (the `d4/*` routes, the email, the manager events) over
`includes/class-hd-design-store.php`.
Design: `docs/superpowers/specs/2026-11-10-designer-4-design.md`.

**Look at it without WordPress:** from the plugin root run `python -m http.server 8000` (or
`npx http-server -p 8000`) and open `http://localhost:8000/tools/d4-test.html`. There is no
REST URL, so the email box runs in preview mode and nothing is sent; a fake API in the page
(`tools/d4-fake-api.js`) answers the `d4/*` calls from memory, starting with four doors (price
on its way with no doorway, estimate sent, closed deal, a Double Door with no doorway to ask), a missing postcode and older designs.
Switches, listed at the top of the file: `?screen=designs` (My designs, as the emailed link
opens it), `?design=tA` (a door as a copy, as a bare `?design=` link opens it), `?lead=fake` (the email really goes to the fake
`d4/lead`), `?fail=designs,remove,open,details` (the error lines), `?slow=1` (the loading lines),
`?motion=reduce`, `?featured=fA` / `?featured=fOff` (a featured door's link, live or turned
off), `?admin=1` (the admin's "Save as a featured door" box).

## Featured doors

A featured door is a door you design in Designer 4 and save under its own link, to put under a
studio photo on the site. Anyone who opens the link gets that exact door in Designer 4 as their
**own** door: they can change anything, and when they enter their email it is saved in their My
designs like any other door. Your original never changes.

**Make one**
1. Sign in to WordPress as an admin.
2. Open the designer page with `?flow=designer4&notrack=1` (wp-admin → Door Enquiries → Featured
   doors has a button that does this).
3. Design the door, including a handle. Under the door screen there is a **Featured door (admins
   only)** box. Type the name visitors will see (it defaults to the door's own name, "Ketu in
   Anthracite Grey"; pick something customer-friendly, it appears as "You're starting from our
   <name> door") and press **Save as a featured door**.
4. The box shows the link, for example `https://hertfordshiredoors.co.uk/door-designer/?featured=3f9a1c0e7b2d4a6f`,
   with a **Copy** button. Put that link under the photo.

**Change one without breaking its link:** open the link yourself while signed in, change the door,
and press **Save changes to this featured door**. The link stays the same. "Save as a new featured
door" makes a separate one with a new link instead.

**wp-admin → Door Enquiries → Featured doors** lists every featured door with its name, the door,
the link (Copy, Open), the date it was made and On/Off. Each one can be **turned off** (its link
then shows "Sorry, that door isn't available any more. Pick a door type to start your own." above
the door types), turned on again, renamed, or **deleted** (asks first; its link stops working).

**What a visitor gets:** Designer 4 whatever A/B arm they would have been in, never counted in a
test (no exposure, never an A/B conversion), on the door screen with the line "You're starting from
our <name> door. Change anything you like." The `featured` part is taken out of the address and the
door is kept in their browser's draft, so a reload brings back their edited door, not the original.
**Nothing is stored on the server when the link is opened**: their door is only stored when they
send their email (`d4/lead`, or `d4/door` if this tab already knows them). That lead carries
`featured: {id, name}` on its payload, shows a "From featured door: <name>" badge in Door
Enquiries, and sends every email as normal. In the funnel the `opened` step goes out with the
choice `featured`.

**Under the hood:** `includes/class-hd-d4-featured.php` (the routes and the store),
`includes/class-hd-d4-featured-admin.php` (the wp-admin list), `assets/js/designer4/d4-featured.js`
(opening a link, the lines, the admin box). Featured doors are kept in one WordPress option,
`hd_dd_featured_doors` (not autoloaded, at most 200), never in the enquiries table, so they stay
out of Door Enquiries, the emails, the manager and the A/B counts. Each has a random 16-character
id. `POST d4/featured` and `POST d4/featured/{id}` need a signed-in user with `manage_options` and
a valid REST nonce; `GET d4/featured/{id}` is public, returns only the name and the design, answers
404 for an unknown, turned-off or badly formed id, and counts toward the Designer 4 read limit.
The admin box shows only when the page was built for an admin; if your site caches pages for
signed-in users, the server still refuses anyone else.

## Tests

No framework — plain Node and PHP scripts that exit non-zero on failure:

```
node tests/js/api-client.test.js      # REST client: nonce self-heal
node tests/js/funnel.test.js          # hdAnalytics reporter
node tests/js/experiment.test.js      # A/B assignment, stickiness, overrides, exposure
node tests/js/funnel-v3.test.js       # door-designer-v3 funnel: opened, browsed, saved
node tests/js/swipe-hint.test.js      # the swipe hint pill
node tests/js/review-save.test.js     # two-step save form (email, then quote details)
node tests/js/review-summary.test.js  # Review one-line summary
node tests/js/swipe-wiring.test.js    # swipe screens carry the helpers and the new Review
node tests/js/design-index.test.js    # swipe showcase: design → types, Avantal cassettes
node tests/js/flow-steps.test.js      # swipe screens per door type + funnel events
node tests/js/carousel.test.js        # cover-flow maths (settle, window, placement)
node tests/js/design-shared.test.js   # finish/furniture rules shared by both flows
node tests/js/trust.test.js           # Review-step rating / quote / benefits block
node tests/js/enquiry-form.test.js    # older form module (enquiry.js), kept for the thank-you screen and snapshot helpers
node tests/js/copy-rule.test.js       # no customer-facing text promises we won't phone
node tests/js/control-arm.test.js     # the classic flow (A/B control) stays the original designer
node tests/js/notrack.test.js         # ?notrack: owner visits never reach analytics
node tests/js/door-card.test.js       # close-up box for the door card
node tests/js/furniture-pick.test.js  # hardware colour change never strands the handle pick
node tests/js/designer3-wiring.test.js # boot starts Designer 3 with funnel door-designer-v4
node tests/js/funnel-v4.test.js       # Designer 3 funnel order (ORDER_V4)
node tests/js/milestones.test.js      # A/B journey milestones (started / shown / form) + device on expose
node tests/js/d3-defaults.test.js     # pre-picked furniture per style, never one the style lacks
node tests/js/d3-frame.test.js        # side/top light chips <-> the 24 Frame Design ids
node tests/js/d3-hotspots.test.js     # where the "+" dots sit on the door
node tests/js/d3-nudge.test.js        # the save nudge: 3rd change, once per visit
node tests/js/d3-save.test.js         # Designer 3 save box: email only, then updates
node tests/js/d3-toolbox.test.js      # toolbox rows, phone sheet, focus through redraws
node tests/js/d3-app.test.js          # type -> style -> complete door, restyling, funnel
node tests/js/d3-after-save.test.js   # lights, quote, call back, saved links
node tests/js/render-toplight.test.js # top-light artwork drawn only on request
node tests/js/designer4-wiring.test.js # boot starts Designer 4 with funnel door-designer-v5
node tests/js/funnel-v5.test.js       # Designer 4 funnel order (ORDER_V5)
node tests/js/d4-handle.test.js       # handle preview rules: "No Handle", which handles to preview
node tests/js/d4-doorway.test.js      # the six doorway families and their layouts
node tests/js/d4-store.test.js        # session tokens, the d4/* REST calls
node tests/js/d4-ask.test.js          # the email box: the lead, no handle, updates
node tests/js/d4-door.test.js         # door screen: preview, glow, guide price, part labels, speech bubble
node tests/js/d4-callouts.test.js     # where the part labels sit (desktop beside the door, phone over its edges)
node tests/js/d4-app.test.js          # Designer 4 controller: routing, saved doors, the lead
node tests/js/d4-steps.test.js        # progress strip, doorway, details, finished
node tests/js/d4-doorway-screen.test.js # doorway picks, focus, saves
node tests/js/d4-mydesigns.test.js    # My designs: cards, remove, closed, prompts
node tests/js/d4-phone-review.test.js # popular styles, handles by kind, glass row, kept draft, design effort, back button
node tests/js/save-client.test.js     # the shared save client: every request body and route
node tests/js/save-sync.test.js       # the shared save sync: one update at a time, 409s, the paint wait
node tools/build-designer3-defaults.js --test  # the defaults table rules
node tools/tests/test-*.js            # wizard, render model, step config…
php tests/php/run.php                 # all PHP tests below, run together:
#   enquiry-save, enquiry-honeypot, quote-form-control, nonce-endpoint, failure-log
#   repository-kind, save-mailer, save-emails, save-endpoints, save-claim
#   admin-kind, admin-status, trust-settings
#   experiment-flows, -admin, -conversion, -expose, -stats, -snapshot
#   save-callback, assets-designer3, assets-designer4
#   d4-lead, d4-doors, d4-mailer, repository-d4, experiment-d4, admin-d4, follow-up-d4
#   d4-effort-popular (design effort with the lead, the popular styles list)
#   d4-featured (featured doors: who may make one, the public read, the lead tag, wp-admin)
#   design-store (the shared store on its own; a made-up designer5 saving both ways)
#   save-characterisation (every save route's replies, rows, emails, hooks and conversions,
#     against tests/php/fixtures/save-characterisation.json)
php tools/tests/test-image-proxy.php  # image-proxy path validator
```

Run every JS test at once with `for f in tests/js/*.test.js; do node "$f" || echo FAIL $f; done`,
and `node tools/build-render-model.js --test` for the render model.

The PHP tests run the real enquiry pipeline against small WordPress stand-ins in
`tests/php/wp-stubs.php` — no WordPress install needed.

## Release / update flow (GitHub)

Updates surface in wp-admin via [`YahnisElsts/plugin-update-checker`](https://github.com/YahnisElsts/plugin-update-checker).

1. Make changes; bump the **Version** header in `hd-door-designer.php` **and** the
   `HD_DD_VERSION` constant (keep them in sync).
2. Commit the version bump on its own (`chore(release): vX.Y.Z`), then tag and push:
   `git tag vX.Y.Z && git push origin main vX.Y.Z`.
3. Create a **GitHub release** for that tag, with notes and no asset:
   `gh release create vX.Y.Z --title "vX.Y.Z" --notes "..."`.
4. Within the check interval, wp-admin → Plugins shows the update.
5. Nothing to note for the stats: each release becomes its own cohort on the manager's
   Marketing page from the first day the site serves it (design:
   `hertsdoorsmanager/docs/superpowers/specs/2026-09-15-designer-version-cohorts-design.md`).

### Changeover: Classic vs Swipe 2 → Classic vs Designer 3 (v0.5.0)

Release in this order, so nothing reads data before it can understand it:

1. **The manager app** (it shows `door-designer-v4` and the call backs).
2. **The HD Analytics plugin** (it carries the experiment snapshot to the dashboard).
3. **This plugin**, v0.5.0 (tag, release, then update it in wp-admin → Plugins).

Then, on the live site:

4. **Phone check**: open `/door-designer/?flow=designer3&notrack=1` on a phone and walk type,
   style, the door, save, lights, quote and call back (use your own email; it is not counted).
5. **Door Enquiries → Experiments → Download test data**, and keep the file: the final record
   of Classic vs Swipe 2.
6. **Settings → HD Analytics → Push to dashboard now**, so the manager has the final numbers.
7. **Stop test** on the Experiments page (the default flow stays Classic).
8. **Start a test**: control Classic, challenger Designer 3, 50%.
9. **Push to dashboard now** again, so the new test shows straight away.

## Privacy / GDPR

The plugin stores customer contact details (name, phone, email, postcode) plus the
design. Notes:
- The classic flow's quote form has a required consent tick, as it always has. The swipe
  flow's save form has no tick: it states, under the button, that saving asks us
  for a price and that we will use the details to send it and may get in touch. Phone is
  optional. Customer-facing copy must never promise that we won't phone
  (`tests/js/copy-rule.test.js` enforces this).
- The recipient email is configurable (**Settings**).
- A retention-days setting is exposed for a purge policy (auto-purge can be wired later).
- Uninstalling the plugin (Delete, not deactivate) drops the table and removes all stored PII.

## File layout

```
hd-door-designer.php        Main plugin file (header, constants, bootstrap)
uninstall.php               Clean teardown (drops table + options)
composer.json               Declares the update-checker dependency
includes/                   One class per concern (catalogue, enquiry, repo, mailer, failure log, admin, updater…)
assets/css, assets/js       Scoped front-end (compositor + app controller + REST client + styles)
tests/                      Node + PHP unit tests (see Tests above)
data/                       endurance-catalogue-full.json lives here (the data backbone)
tools/                      The extractor + the structure/rules reference catalogue
```
