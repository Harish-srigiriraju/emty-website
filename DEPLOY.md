# emty.health: Deploy plan (Railway)

Target: host the emty coming soon site properly on **emty.health** using
Harish's Railway account. Railway is the right fit here because it can host
the static site **and** the waitlist backend/database together in one project.

Status: **nothing has been deployed, signed up for, or changed in DNS.**
The repo is now deploy ready with the Option A backend built in.
`config.js` has `FORM_ENDPOINT: "/api/waitlist"`, a relative path to
the API served by the same Railway service. If the database is not
connected, the server returns a clear error instead of pretending
a signup worked.

## What is in this folder

- `index.html`: the coming soon page, single page, no framework, no build step
- `styles.css`: bright red `#E82127` + pure white only, no cream
- `script.js`: waitlist form: valid email check, disposable domain block,
  honeypot, duplicate check, client side rate limit (3 per minute).
  It posts the email and the honeypot field to the endpoint, shows the
  waitlist position on success, and shows the server error message
  when the endpoint fails.
- `config.js`: `FORM_ENDPOINT: "/api/waitlist"` (same origin)
- `api/server.js`: Express server. Serves the static site, `GET /health`,
  and `POST /api/waitlist` with server side validation, disposable
  domain block, honeypot, Gmail dot/plus dedupe, rate limit (5 per IP
  and per email per minute), and Postgres storage. Returns the
  waitlist position. Works without `DATABASE_URL`, serving the site
  and returning a clear 503 for waitlist signups.
- `api/package.json` and `package.json`: Express, `pg`, `cors`, Node 20,
  start script `node api/server.js`
- `railway.json`: Nixpacks build, start command `node api/server.js`,
  health check at `/health`
- `.gitignore`: `node_modules`, `.env`

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `PORT` | No | Set by Railway automatically. Local default is 3000. |
| `DATABASE_URL` | Yes, for signups | Set in Railway from the Postgres service, as `${{Postgres.DATABASE_URL}}` (use the actual Postgres service name Railway shows). Never paste a database password into code or into this repo. Without it, the site serves but `POST /api/waitlist` returns 503 with the message "The waitlist is not connected yet." |

The server creates the table itself on start:
`waitlist_signups(id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW(), confirmed BOOLEAN DEFAULT FALSE, source TEXT DEFAULT 'emty.health')`

Copy in the page: no launch date, no price, no Coffee + Fiber vs just Fiber
claim. No em dashes and no hyphens in visible copy (verified, see below).

## Recommended architecture: single service (chosen)

One Railway service serves the static site **and** the waitlist API,
plus one Postgres database, all in one project called `emty`.
This is the simpler pattern: one service to deploy, one origin, so
the form posts to the relative path `/api/waitlist` and CORS is only
needed for direct API calls. The trade off is that a container
service needs the Trial or Hobby plan for a custom domain, and the
static site runs in a container instead of on the free Railway
Website CDN. That is accepted here because the waitlist needs a
backend anyway.

Services in one Railway project, all called `emty`:

1. **Web + API**: this folder. Start command `node api/server.js`.
   Custom domain: `emty.health` (and `www.emty.health`, redirecting
   to the apex). Serves the site, `GET /health`, and
   `POST /api/waitlist`.
2. **Postgres**: Railway one click Postgres, for storing waitlist emails.
   The API connects with the `DATABASE_URL` variable Railway provides
   inside the project. Never paste a database password into code.

Alternative split service (not used): put the custom domain on a
free Railway Website (static) service, and run the API as a separate
service, pointing the form at the API `*.up.railway.app` address.
That keeps static hosting free, but it is two services, two origins,
and the form endpoint has to be changed to the API address. Use it
only if the Trial/Hobby cost for a custom domain on the container
becomes a problem.

## Step 1: Put the code in GitHub

Railway deploys from a GitHub repo. This folder is not in a repo yet.

1. Create a new GitHub repo, e.g. `emty-website` (private is fine).
2. Push this folder to it, on the `main` branch.
3. In Railway, connect that GitHub account if it is not connected already.

Harish needs to provide: the GitHub account / repo, or access to create it.
Muse cannot push to his GitHub without that connection.

## Step 2: Deploy the site + API on Railway

1. In Railway, create a new project called `emty`.
2. Add a service from the GitHub repo from Step 1, branch `main`,
   root directory = this folder.
3. Railway detects `package.json` and `railway.json`, installs the
   dependencies, and starts `node api/server.js`. It gives the service
   a `*.up.railway.app` address. Open that address and check the page
   renders, the red/white design is right, and both waitlist forms appear.
4. Open `https://<service>.up.railway.app/health`. It should return
   `{"ok": true, "db": false}` until Postgres is connected in Step 3.
   A waitlist signup at this point returns 503 with the message
   "The waitlist is not connected yet." That is the intended behaviour
   without a database, not a crash.
5. Do not add the custom domain yet. Get the site working on the
   Railway address first.

CLI alternative, if Harish prefers it:

```
npm i -g @railway/cli
railway login
railway init
railway up
```

## Step 3: Add Postgres and connect it

1. In the same `emty` project, add **Postgres** (New > Database > Postgres).
2. In the Web + API service Variables, set `DATABASE_URL` to
   `${{Postgres.DATABASE_URL}}` (replace `Postgres` with the actual
   service name Railway shows). Railway redeploys the service.
   The server creates the `waitlist_signups` table itself on start.
   No manual table creation is needed.
3. Open `https://<service>.up.railway.app/health` again. It should
   now return `{"ok": true, "db": true}`.
4. Test `POST /api/waitlist` with a real email, a disposable email,
   and the same email twice. A real email returns a waitlist
   position, a disposable email returns 400, and a repeat returns
   `already: true` with the same position.
   Example test with curl:
   ```
   curl -X POST https://<service>.up.railway.app/api/waitlist \
     -H "Content-Type: application/json" \
     -d '{"email": "test@example.com"}'
   ```
   Replace the address with the exact Railway address shown in the
   dashboard, not a guess. Test a signup from emty.health once the
   domain is live, and check the row lands in Postgres.

## Step 4: Add the custom domain in Railway

1. In Railway, open the **Web + API** service > **Settings** >
   **Networking** > **Public Networking**.
2. Click **+ Custom Domain** and type `emty.health`. Add
   `www.emty.health` as a second custom domain.
3. Railway will show, for each domain, the exact DNS records to add:
   a **CNAME** record (a target like `xxxxx.up.railway.app`) and a
   **TXT** record used to verify domain ownership.
4. **Copy those values exactly from the Railway dashboard. Do not guess
   them and do not reuse a value from another project.** The CNAME
   target and the TXT string are unique to this service. Railway will
   not verify the domain with only the CNAME in place; the TXT record
   is required, or requests return 404.
5. Railway automatically issues an SSL certificate (Let's Encrypt)
   once the records verify.

## Step 5: DNS in Namecheap

Domain: `emty.health`, already owned on Namecheap (order 222980804,
1 year, bought 2026-12-21). Do this in Namecheap: **Domain List >
emty.health > Manage > Advanced DNS**.

First, confirm the domain uses **Namecheap BasicDNS**. If it shows
Custom DNS, the records live with another provider and edits in
Advanced DNS do nothing.

Then delete the parking records Namecheap adds by default, and any
conflicting records on `@` and `www` (a URL Redirect record on `@`,
a CNAME on `www` pointing at `parkingpage.namecheap.com`). A leftover
URL Redirect on `@` conflicts with the records below.

Add these records, using the exact values Railway showed in Step 4:

| Host | Type | Value | Notes |
| --- | --- | --- | --- |
| `@` | ALIAS | Railway CNAME target, e.g. `xxxxx.up.railway.app` | Apex. Namecheap's ALIAS record is its answer for `@`; it can coexist with other records on the same name. Railway docs also list Namecheap as supporting CNAME flattening, so a CNAME on `@` may be accepted, but use ALIAS if Namecheap offers it. |
| `www` | CNAME | Railway CNAME target, e.g. `xxxxx.up.railway.app` | Use the exact target Railway gave for `www`, which may differ from the apex one. |
| `@` | TXT | Verification string from Railway, exactly as shown | Required. Without it the domain will not verify and will return 404. |

TTL: Automatic on all three.

Wait for propagation: usually 5 to 60 minutes, up to 72 hours worldwide.
Railway shows the domain as verified when it is ready. Then check:

```
dig emty.health +short
dig www.emty.health CNAME +short
curl -I https://emty.health
```

`https://emty.health` should return 200 and show the coming soon page.
`https://www.emty.health` should redirect to the apex (or the reverse,
whichever Harish chooses as canonical; pick one and stick to it).

If Namecheap will not accept an ALIAS/CNAME on `@`, the fallback is:
CNAME on `www` only, plus a URL Redirect from `@` to
`https://www.emty.health` in Namecheap, and make `www` the canonical
domain in Railway. That works, but the address in the browser will
show `www.emty.health`.

## Backend: Option A is now built

Option A is implemented in this repo: `api/server.js` plus Postgres,
as in Step 3. `config.js` points at `/api/waitlist` on the same origin.
The static site alone cannot store emails, so do not deploy the HTML
without the API and Postgres if signups are wanted.

### Option A: Railway Node + Postgres (chosen)

- What: small Express service + Postgres in the same Railway project,
  as in Step 3. The single service serves the site and the API.
- Pros: Harish owns the data, no third party list, disposable blocking,
  dedupe, and rate limiting are under his control, CSV export is a
  simple query, and it grows with the product (orders, accounts later).
- Cons: a small amount of code to maintain, and the container service
  needs Trial or Hobby for a custom domain and for always-on behaviour.
- Cost: the Web + API service and Postgres run against Railway
  usage credit. Free plan: $0, $5 of usage a month, services sleep
  after 5 to 10 minutes idle. Trial: one-time $5, 30 days, higher
  limits, 1 custom domain. Hobby: $5 a month, includes $5 of usage,
  always-on, 2 custom domains per service. Check the Railway pricing
  page at deploy time; these figures are from December 2026.

### Option B: Buttondown or Mailchimp (free tier, no code)

- What: create a free Buttondown or Mailchimp account, create a list
  called `emty waitlist`, and paste its form action URL into
  `FORM_ENDPOINT` in `config.js` (or use its embed form). Double
  opt-in is built in, which also answers the fake email worry: an
  address that never confirms never joins the list.
- Pros: no backend code, no database to run, email sending and
  unsubscribe handling are built in, and Harish can email the list
  from the same tool later.
- Cons: the list lives in a third party, free tier limits apply
  (check Buttondown/Mailchimp current free limits), disposable domain
  blocking is weaker than a custom server list, and the signup data
  is split across two systems if a Railway backend is added later.
- Cost: $0 on the free tier, within its subscriber/send limits.

Recommendation: **Option A** if Harish wants one system he owns and
is happy with a small backend. **Option B** if he wants the waitlist
live this week with zero code, and is happy to move the list later.

## What Harish still needs to decide / provide

1. **Railway access.** Harish has a Railway account. For the actual
   deploy he needs to provide one of:
   - an invite to the Railway workspace/project, or
   - a Railway API token / CLI login done by him in his browser, or
   - the GitHub repo connected to Railway, with Muse given access to
     that repo.
   Muse has no Railway login, no token, and no GitHub connection for
   this project yet. Do not share a Railway password or token in chat;
   use Railway's invite / token flow in the dashboard.
2. **Plan.** Trial (one-time $5, 30 days) or Hobby ($5 a month,
   card required). The single container service needs Trial or Hobby
   for a custom domain. Confirm before deploying.
3. **Backend option.** Option A (Railway Node + Postgres) is chosen
   and built. Option B (Buttondown/Mailchimp) is the fallback only.
4. **GitHub repo.** Create `emty-website` (or name it) and push this
   folder, or say which existing repo to use.
5. **Namecheap DNS access.** Harish already has a Namecheap account
   (username `harishwb`, login saved in the Secure Vault). The DNS
   change in Step 5 needs either his sign-in in the browser, or an
   explicit go-ahead to do it in a browser task with that saved login.
6. **Canonical domain.** `emty.health` (apex, recommended) or
   `www.emty.health`. Pick one; the other redirects to it.
7. **Instagram bio link.** Once `https://emty.health` is live, update
   the `@emtyhealth` bio link to it. Do not do this until the domain
   actually resolves and the form works.

## Verification done so far (local, no deploy)

- `index.html`, `styles.css`, `script.js`, `config.js` all serve
  locally with HTTP 200.
- `node --check` passes for `script.js`, `config.js`, and
  `api/server.js`.
- The API was installed in a temp copy with `npm install` and started
  locally with no `DATABASE_URL`. It served the static site,
  `GET /health` returned `{"ok": true, "db": false}`, and
  `POST /api/waitlist` returned 503 with the message
  "The waitlist is not connected yet." instead of crashing.
  Disposable and invalid emails were rejected with 400, and a
  honeypot submission was dropped with a generic success.
- Visible copy check on `index.html`, `script.js`, `config.js`, and
  `api/server.js`: **0 em dashes (U+2014), 0 en dashes (U+2013)**
  in user visible copy. The visible copy in `index.html` itself
  is unchanged.

## Alternative (one line)

Vercel (free tier, static): deploy this folder as a static project,
add `emty.health` in Settings > Domains, set Namecheap A `@` to
`76.76.21.21` and CNAME `www` to the value Vercel shows (usually
`cname.vercel-dns.com`, copy it from the dashboard); the waitlist
still needs a separate backend, as Vercel static hosting alone does
not store emails.
