# Atlas: put it online

You'll get a free address like `atlas-trip.pages.dev`. It takes about 20 minutes and you don't need to know how to code.

## What's in this folder

| File | What it does |
|---|---|
| `public/index.html` | The whole website: map, guides, planner and chat |
| `src/worker.js` | Small server code that serves the site and talks to Claude, keeping your API key secret |
| `wrangler.jsonc` | Cloudflare settings (the Worker's name is `atlas`) |
| `README.md` | This guide |

## Step 1: Get a Claude API key

1. Go to **console.anthropic.com** and sign up.
2. Add a little credit under **Billing**. $5 is plenty to start.
3. **Set a monthly spending limit** under Limits, for example $10. This protects you if the site gets busy or someone abuses it.
4. Go to **API Keys**, create a key and copy it. It starts with `sk-ant-`. Never paste it into `index.html` or share it.

## Step 2: Put the files on GitHub

1. Create a free account at **github.com**.
2. Click **New repository**, name it `atlas`, and click Create.
3. Click **uploading an existing file** and drag in `index.html`, `README.md` and the whole `functions` folder.
4. Click **Commit changes**.

## Step 3: Publish with Cloudflare

1. At **dash.cloudflare.com**, go to **Workers & Pages → Create → Import a repository** and choose `atlas`.
2. Keep the deploy command `npx wrangler deploy`. Cloudflare reads `wrangler.jsonc` and deploys the site.
3. Under the Worker's **Settings → Variables and Secrets**, add a **Secret** named `ANTHROPIC_API_KEY` and paste your key.

Your site is live at `https://atlas.<your-subdomain>.workers.dev` (shown on the Worker's Overview page).

## Changing the site later

- Edit a file on GitHub (pencil icon) or upload a new version, then commit. Cloudflare updates the live site in about a minute.
- Something broke? In Cloudflare, open the Worker's **Deployments** tab and roll back to an older version.
- You can ask Claude for changes, then upload the new `index.html`.

## Using your own domain (optional)

Buy a domain (around $10/year, from Cloudflare Registrar or any registrar). Then open the Worker, go to **Settings → Domains & Routes → Add → Custom domain**, and follow the steps.

## Good to know

- **AI cost:** each guide, plan or chat answer is one API call and usually costs well under one US cent with the default Haiku model. To get better answers, add a variable `AI_MODEL` = `claude-sonnet-5-5` (costs more per call).
- **Abuse:** the server only answers travel questions and limits message size, but anyone can still call it. Keep a spending limit set. If traffic grows, add Cloudflare's rate limiting or Turnstile.
- **Photos:** these come from Wikipedia and Wikimedia Commons. Most are freely licensed but often need credit. Each photo links to its Wikipedia page, so keep that link.
- **Saved trips:** these are stored only in each visitor's own browser. Accounts would be a later upgrade.
- **Legal:** before you add ads or collect emails, add a privacy policy page (Thailand's PDPA applies).

## Guide pages (for Google)
Every city and country has its own page under `/city/...` and `/country/...`, plus `/destinations/`.
They are built from the guide data. After changing any guide data, rebuild them:
```
python3 tools/dump_data.py    # reads the guides from the app (needs the local test server)
python3 tools/build_pages.py  # writes public/city, public/country, public/destinations and sitemap.xml
```

## Google reviews in place details (optional)
Place details show "Read reviews on Google Maps" until you add a Google key. With a key, they show the
rating and up to 5 Google reviews. Setup: Google Cloud → new project → enable **Places API (New)** →
create an API key restricted to Places API (New) → in Cloudflare add a secret `GOOGLE_PLACES_KEY`.
Set a daily quota in Google Cloud (Places API (New) → Quotas) so you stay inside the free 1,000 requests a month.
