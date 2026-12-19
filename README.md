# Reel-to-Store

Paste a Reel/Short URL. The backend downloads it, stamps a "Shop link in channel bio" badge, pulls a product thumbnail, writes SEO metadata with an LLM, creates the product in the store, and queues the video for YouTube under your posting rules. Nothing is ever uploaded immediately.

```
reel-store/
  automation/   FastAPI + SQLite + APScheduler + yt-dlp + FFmpeg   (port 8000)
  web/          Next.js storefront + /admin dashboard                (port 3000)
```

Job flow: `QUEUED_INGEST -> PENDING_APPROVAL -> SCHEDULED -> PUBLISHED` (or `HOLD_RULE_BLOCKED` / `FAILED`, with the reason in the job log).

---

## 1. Run locally on Windows (DRY_RUN first)

Open PowerShell.

### Install tools (once)

```powershell
winget install Python.Python.3.12
winget install OpenJS.NodeJS.LTS
winget install Gyan.FFmpeg
winget install DenoLand.Deno        # yt-dlp needs a JS runtime for YouTube
# Optional, for a local LLM:
winget install Ollama.Ollama
ollama pull qwen2.5-coder:3b
```

Close and reopen PowerShell so `ffmpeg`, `python` and `node` are on PATH. Check:

```powershell
ffmpeg -version | Select-Object -First 1
python --version
node --version
```

### Backend

```powershell
cd reel-store\automation
python -m venv .venv
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
notepad .env        # set ADMIN_TOKEN, keep DRY_RUN=true
uvicorn main:app --port 8000
```

Check http://localhost:8000/api/health. It reports DRY_RUN, FFmpeg, which LLM is reachable, and YouTube auth state. Interactive API docs: http://localhost:8000/docs

### Storefront + admin

In a second PowerShell window:

```powershell
cd reel-store\web
Copy-Item .env.local.example .env.local
npm install
npm run dev
```

- Store: http://localhost:3000
- Admin: http://localhost:3000/admin (sign in with your `ADMIN_TOKEN`)

### Test the full flow

1. In Admin > Queue, paste a Short URL and click Enqueue.
2. It processes for 20 to 60 seconds, then shows "Needs approval" with a proposed slot. The product is already live in the store.
3. Click Details to review or edit the title, description and tags, and preview the stamped video.
4. Click Force dry-run to run every pre-flight check without publishing.
5. Click Approve. When the slot arrives, the scheduler "publishes" it with a fake `dryrun-...` id.

No LLM configured? The deterministic fallback still produces valid metadata. Ollama offline is fine too.

---

## 2. Go live on YouTube

1. In [Google Cloud Console](https://console.cloud.google.com/): create a project, enable **YouTube Data API v3**, configure the OAuth consent screen and add yourself as a test user, then create an **OAuth client ID** of type **Desktop app**. Download it as `automation\client_secrets.json`.
2. Authorize once (this opens your browser):
   ```powershell
   cd reel-store\automation
   .\.venv\Scripts\Activate.ps1
   python youtube_client.py --auth
   ```
   The token is saved to `data\secrets\token.json` and refreshes itself.
3. Set `DRY_RUN=false` in `.env` and restart. Keep `default_privacy` on `private` for the first real uploads.

Two Google gotchas:
- **Private-only until audit.** Videos uploaded through an API project that hasn't passed Google's API compliance audit are locked to private. To publish publicly, request the audit from the YouTube API Services form. Until then, use the uploads to test the pipeline and make videos public by hand in Studio.
- **7-day tokens in Testing mode.** While the consent screen is in "Testing", refresh tokens expire after 7 days. Switch it to "In production" (you can stay unverified for your own channel) so the token keeps working.

Quota: each upload costs 1,600 of the default 10,000 daily units, so `max_uploads_per_day` is hard-capped at 6.

---

## 3. Deploy on Railway

You'll create two services from the same GitHub repo, plus one volume.

### Push to GitHub

```powershell
cd reel-store
git init
git add .
git commit -m "Reel-to-Store"
git branch -M main
git remote add origin https://github.com/<you>/reel-store.git
git push -u origin main
```

`.gitignore` already excludes `.env`, `client_secrets.json`, tokens, cookies and `data/`.

### Service 1: `automation` (backend)

1. Railway > New Project > Deploy from GitHub repo > pick the repo. Rename the service to `automation`.
2. Settings:
   - **Root Directory:** `/automation`
   - **Config-as-code file path:** `/automation/railway.json` (this path doesn't follow Root Directory, so set it explicitly)
   - **Networking:** Generate Domain. Note the URL, e.g. `https://automation-production-xxxx.up.railway.app`
3. **Volume:** right-click the service > Attach Volume, mount path `/data`. SQLite, videos, thumbnails and the refreshed YouTube token all live here.
4. **Variables:**

   | Variable | Value |
   |---|---|
   | `PORT` | `8000` |
   | `DATA_DIR` | `/data` |
   | `DRY_RUN` | `true` (flip later) |
   | `ADMIN_TOKEN` | long random string |
   | `CORS_ORIGINS` | your web URL, e.g. `https://web-production-yyyy.up.railway.app` |
   | `LLM_PROVIDER` | `openai` (or `none`) |
   | `OPENAI_API_KEY` | key for any OpenAI-compatible API |
   | `OPENAI_BASE_URL` / `OPENAI_MODEL` | if not OpenAI (e.g. Groq or OpenRouter) |
   | `YT_TOKEN_JSON` | output of `python youtube_client.py --print-token` (run locally after `--auth`) |
   | `YTDLP_COOKIES_B64` | see "Downloads on Railway" below |
| `YTDLP_PROXY` | optional residential proxy, see below |

   Ollama isn't practical on Railway (it would need several GB of RAM), so use an API provider there, or leave it on the fallback.

The Dockerfile installs FFmpeg, DejaVu fonts and Deno. Keep `numReplicas` at 1, because SQLite and the in-process scheduler expect a single instance.

### Service 2: `web` (storefront)

1. In the same project: New > GitHub Repo > same repo. Rename it to `web`.
2. Settings:
   - **Root Directory:** `/web`
   - **Config-as-code file path:** `/web/railway.json`
   - **Networking:** Generate Domain
3. **Variables** (set these before the first build, because `NEXT_PUBLIC_*` values are baked in at build time):

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_API_URL` | the automation public URL |
   | `API_INTERNAL_URL` | `http://${{automation.RAILWAY_PRIVATE_DOMAIN}}:8000` (optional; falls back to the public URL if the private network is unreachable) |
   | `NEXT_PUBLIC_STORE_NAME` | your store name |
   | `NEXT_PUBLIC_CURRENCY` | `USD`, `MAD`, `EUR`... |

4. Go back to `automation` and make sure `CORS_ORIGINS` exactly matches the web URL (no trailing slash). Redeploy both.

If you change `NEXT_PUBLIC_API_URL` later, redeploy `web` so it rebuilds.

Put the web URL (or your custom domain) in your YouTube channel bio.

### Downloads on Railway (important)

YouTube blocks downloads from datacenter IPs (Railway included), and cookies alone stop working after a while. Three ways around it, best first:

1. **Upload the file** in Admin > Queue > "Upload file". No download step, nothing to maintain.
2. **Residential proxy**: set `YTDLP_PROXY=http://user:pass@host:port` (or `socks5://...`) on `automation`. Downloads then come from a home IP, which is what online downloader sites do. Shorts are small, so a pay-as-you-go plan of a few GB lasts a long time.
3. **Cookies** (below): free, but they expire and need re-exporting.


YouTube and Instagram often block anonymous downloads from datacenter IPs ("Sign in to confirm you're not a bot"). Downloads that work on your PC can fail on Railway. The fix is to give yt-dlp cookies from a logged-in browser session:

1. Export `cookies.txt` (Netscape format) for youtube.com / instagram.com with a cookies-export browser extension. A secondary account is safer.
2. Base64 it in PowerShell and paste the result into `YTDLP_COOKIES_B64`:
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("cookies.txt")) | Set-Clipboard
   ```
3. If the value is too large for a variable, trim the file to only youtube/instagram lines first.

Cookies expire. If downloads start failing with bot errors, export them again. If it stays unreliable, run the backend on your PC (it handles yt-dlp fine there) and host only the `web` service on Railway, pointing at a tunnel such as Cloudflare Tunnel.

Keep yt-dlp current: redeploy from time to time so the image picks up the latest release.

---

## Business details and policies

The store has Refund & Returns, Shipping & Delivery, Privacy Policy, Terms of Service and Contact Us pages, linked from the footer on every page. The footer also shows the company's legal name, number and registered office.

All the details come from `NEXT_PUBLIC_*` variables on the `web` service (see `web/.env.local.example`): legal name, company number, registered office, contact email, return window, delivery times and so on. Anything unset shows a `[bracketed placeholder]`. Because these are baked in at build time, redeploy `web` after changing them.

The policy text is a solid UK-oriented starting point (Consumer Contracts Regulations, Consumer Rights Act, UK GDPR), not legal advice. Read it once and adjust anything that doesn't match how you actually operate.

## Posting rules

Edit them in Admin > Rules, or seed them in `automation/rules.json` (used on first start; after that the DB copy wins).

| Rule | Default | Meaning |
|---|---|---|
| `timezone` | `Africa/Casablanca` | All windows and day counts use this zone |
| `allowed_weekdays` | `[1,2,3,4,5]` | 0 = Mon ... 6 = Sun (default Tue to Sat) |
| `posting_windows` | `[[12,14],[18,21]]` | Hours, start inclusive, end exclusive |
| `max_uploads_per_day` | `3` | Hard cap 6 (API quota) |
| `min_gap_hours` | `4` | Between any two scheduled/published videos |
| `category_cooldown_hours` | `24` | Before the same category posts again |
| `require_approval` | `true` | New jobs wait for Approve |
| `default_privacy` | `private` | `private`, `unlisted` or `public` |

The evaluator picks the earliest 15-minute slot that satisfies all rules. Pending jobs reserve their slot too, so the queue never double-books.

Pre-flight checks before every upload:
- Title is 100 characters or fewer and contains `#shorts`
- Processed MP4 exists and isn't empty
- Product exists, is active, and has its thumbnail
- Today's upload count is under the cap. If the cap is hit, the job moves to the next valid day. Any other failure puts it on hold with the reason.

---

## API

Admin endpoints need the header `X-Admin-Token: <ADMIN_TOKEN>`.

| Method | Path | Auth | |
|---|---|---|---|
| GET | `/api/health` | - | Status: DRY_RUN, FFmpeg, LLM, YouTube auth |
| GET | `/api/products?category=&q=` | - | Active products |
| GET | `/api/products/{slug}` | - | One product |
| GET | `/api/categories` | - | Active categories |
| POST | `/api/orders` | - | Place an order (prices recomputed server-side) |
| POST | `/api/jobs` | admin | `{url, price?, category?, custom_notes?}` |
| POST | `/api/jobs/upload` | admin | multipart: `file`, `price?`, `category?`, `custom_notes?` |
| GET | `/api/jobs` | admin | Queue |
| PATCH | `/api/jobs/{id}` | admin | Edit title, description, tags |
| POST | `/api/jobs/{id}/approve` | admin | |
| POST | `/api/jobs/{id}/hold` | admin | |
| POST | `/api/jobs/{id}/reschedule` | admin | `{scheduled_at?}`; omit it to take the next valid slot. A naive time is read in the rules timezone |
| POST | `/api/jobs/{id}/dry-run` | admin | Pre-flight + simulated upload, no status change |
| POST | `/api/jobs/{id}/retry` | admin | For failed or held jobs |
| DELETE | `/api/jobs/{id}?delete_product=false` | admin | |
| GET | `/api/admin/products` | admin | All products, including hidden |
| PATCH | `/api/products/{id}` | admin | name, short_description, price, category, is_active |
| GET / PATCH | `/api/orders`, `/api/orders/{id}` | admin | List orders / update status |
| GET / PUT | `/api/rules` | admin | Posting rules |

Media is served by the backend at `/media/{job_id}_thumb.jpg` and `/processed/{job_id}_final.mp4`.

---

## Notes

- The "Shop link in channel bio" badge is only on the YouTube upload, and only fades in for the last few seconds (`BADGE_SHOW_LAST_SECONDS`, default 4; it never covers more than the second half of a short clip). The website plays a clean copy.
- Ingest runs one job at a time, which keeps RAM predictable on an 8 GB machine or a small Railway plan. Jobs interrupted by a restart resume automatically.
- The "Card (demo)" checkout option collects no card data. It only tags the order.
- `upload_metrics` gets a row per publish (weekday, hour, category). Fill in `views_24h` and `clicks` later to tune your windows from data.
- Only repost videos you own or have permission to use.
