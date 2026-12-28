# Deploy

Everything needed to put The Reading Room live, by hand, without any help. Commands are for **PowerShell on Windows**, run from the repo folder unless a step says otherwise.

| Part | Where it runs | Address |
| --- | --- | --- |
| Site (`frontend/`) | Cloudflare Pages, project `the-reading-room` | https://the-reading-room-336.pages.dev |
| Server (`backend/`) | Azure App Service `the-reading-room-api`, group `reading-room-rg` | https://the-reading-room-api.azurewebsites.net |
| Data | MongoDB Atlas (database `reading_companion`), Neo4j Aura | their consoles |
| Sign-in | Firebase Authentication | Firebase console |

> `backend/.env` on the laptop points at the **live** database. Running the server or a script locally changes real data. To try things safely, run `$env:MONGODB_URI=""; $env:NEO4J_URI=""` first in that window: everything then stays in files under `backend/data/`.

## The short version (a normal release)

1. [Check](#1-check-the-code) the code.
2. [Back up](#2-back-up-the-data) the data.
3. [Merge to main](#3-merge-to-main).
4. [Server](#4-server-azure) first, wait until it is healthy.
5. [Site](#5-site-cloudflare) second.
6. [Test the live site](#6-test-the-live-site).

Server before site, because a new site may call routes an old server does not have. If anything looks wrong: [Go back](#go-back).

## Before the first time (a new laptop)

Install: [Git](https://git-scm.com), [Node.js](https://nodejs.org), pnpm (`npm install -g pnpm`), [uv](https://docs.astral.sh/uv/), [Azure CLI](https://aka.ms/installazurecliwindows). Close and reopen PowerShell afterwards. If `az` is still not found, use the full path: `& "C:\Program Files\Microsoft SDKs\Azure\CLI2\wbin\az.cmd"`.

```powershell
git clone https://github.com/srthk4370-IIITH/Sarvam.git
cd Sarvam
cd backend;  uv sync;      cd ..
cd frontend; pnpm install; cd ..
az login                 # needs the phone for the second step
npx wrangler login       # Cloudflare
```

Two files hold the settings. Neither is in git: **keep a copy in a password manager**, because without them you must create new keys.

- `backend/.env`: copy `backend/.env.example` and fill it in.
- `frontend/.env`: `VITE_API_URL`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`.

| Setting | Where to get it |
| --- | --- |
| `SARVAM_API_KEY` | Sarvam dashboard, API keys |
| `MONGODB_URI` | Atlas, Connect, Drivers (with the database user's password in it) |
| `NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD` | The credentials file from console.neo4j.io |
| `VITE_FIREBASE_*`, `FIREBASE_PROJECT_ID` | Firebase console, Project settings, Your apps |
| `VAPID_*` | Your own pair for notifications. Changing it ends existing notification sign-ups |

## 1. Check the code

```powershell
cd backend
uv run pytest -q                 # everything must pass
cd ..\frontend
pnpm install
pnpm build                       # must end with "built in ..."
cd ..
```

Only if Python packages changed (`backend/pyproject.toml` or `uv.lock`), from `backend/`:

```powershell
uv export --no-hashes --no-dev --no-emit-project -o requirements.txt
```

Azure installs from `requirements.txt`, so commit it.

## 2. Back up the data

```powershell
cd backend
uv run python scripts/backup_mongo.py --apply     # saves to backend/data/backup-<time>/
cd ..
```

This reads only. Keep the folder until the release has been fine for a few days.

## 3. Merge to main

```powershell
git status                       # must be clean
git switch main
git pull
git merge --ff-only saarthak/round28      # the branch being released
git push
```

If `--ff-only` refuses, main has moved: `git switch saarthak/round28; git merge main`, test again, then repeat.

## 4. Server (Azure)

**a. Settings, only when a new one is needed.** Changing a setting restarts the server. **Never change settings and deploy at the same moment**: on 28 December that took the site down for 20 minutes. Set them, wait for health, then deploy.

```powershell
az webapp config appsettings list -g reading-room-rg -n the-reading-room-api --query "[].name" -o tsv    # names only
az webapp config appsettings set  -g reading-room-rg -n the-reading-room-api --settings NAME=value -o none
curl.exe https://the-reading-room-api.azurewebsites.net/health      # wait for "ok":true
```

**b. Deploy.**

```powershell
cd backend
uv run python scripts/make_zip.py        # prints the zip's path; about 1 MB, no secrets or caches in it
cd ..
az webapp deploy -g reading-room-rg -n the-reading-room-api --src-path "$env:TEMP\backend-code.zip" --type zip --async true
```

**c. Wait 2 to 5 minutes and check.**

```powershell
az webapp log deployment list -g reading-room-rg -n the-reading-room-api --query "[0].{status:status,end:end_time}" -o table
curl.exe https://the-reading-room-api.azurewebsites.net/health
```

Status `4` means built, `3` means failed. Health must say `"ok":true`, `"documents":"mongodb"` and `"graph":"neo4j"`. A `504` from the deploy command does **not** mean it failed: look at the status.

## 5. Site (Cloudflare)

Build, then copy the result **outside the repo**. Inside `frontend/`, wrangler rewrites `vite.config.ts`.

```powershell
cd frontend
$env:VITE_API_URL="https://the-reading-room-api.azurewebsites.net"
pnpm build
Remove-Item Env:VITE_API_URL
$out="$env:TEMP\rr-site"
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
Copy-Item -Recurse dist $out
cd $env:TEMP
npx wrangler pages deploy $out --project-name the-reading-room --branch main
```

`--branch main` makes it the live site. Any other name makes a preview at its own address, which is good for a last look (the server only answers it if that address is in `CORS_ORIGINS`).

Then go back to the repo folder and run `git status`: nothing should have changed.

## 6. Test the live site

In a private window, on a laptop and a phone. If you see the old version, reload once: the app shows its saved copy first.

- [ ] Sign-in page opens; Google sign-in works.
- [ ] Without an account: a book opens, Listen plays, Ask answers.
- [ ] Signed in: Today, Library and a book open; pages turn; your place is kept after a reload.
- [ ] Ask how the book ends: it must not tell you.
- [ ] Community opens; send a message between two accounts.
- [ ] Make a line link and open it in a private window.

## Extra steps for the round 28 release (first time only)

Do these once, in this order.

1. **Before step 4**, set the missing secret. Without it, every server restart ends visitors' sessions:
   ```powershell
   $s=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
   az webapp config appsettings set -g reading-room-rg -n the-reading-room-api --settings MEDIA_TOKEN_SECRET=$s DEMO_PER_IP_HOURLY=40 -o none
   ```
   Wait for health before going on.
2. **Before step 4**, from `backend/`: `uv run python scripts/check_book_access.py`. It lists books without an owner. "Private" ones disappear for everyone. To keep a classic open: `uv run python scripts/check_book_access.py --make-public <book_id>`. Pride and Prejudice, Franklin's Autobiography and Gitanjali must be open for the no-account reader. Never open a book a reader uploaded.
3. **Right after step 4**, from `backend/`, move the community data (backed up in step 2; old data is kept, and running it twice is safe):
   ```powershell
   uv run python scripts/migrate_social.py            # shows what it would do
   uv run python scripts/migrate_social.py --apply
   az webapp restart -g reading-room-rg -n the-reading-room-api
   ```
   Do not run an old server against the same database afterwards: it would not see new posts.
4. **Optional, spends Sarvam credits:** prepare the reading guide for a demo book: `uv run python scripts/warm_guide.py <book_id>`.
5. **Optional, spends nothing but takes hours:** the bigger catalogue, `uv run python scripts/download_catalogue.py`. It resumes if stopped. Watch the server's memory afterwards.
6. Prepared audio and answers are kept on the server's own disk, so they cannot be made from the laptop. After deploying, open each demo book once on the live site, press Listen on the first pages, and ask the questions you will show.
7. **GIFs**, once you have a GIPHY key: set `GIPHY_API_KEY` as in step 4a.

## Go back

**Site** (seconds): Cloudflare dashboard, Workers & Pages, `the-reading-room`, Deployments, the last good one, **Rollback**.

**Server:** deploy an older version from a separate folder, so your work stays untouched.

```powershell
git log --oneline -15 main                 # find the last good commit
git worktree add ..\rr-old <commit>
Copy-Item backend\scripts\make_zip.py ..\rr-old\backend\scripts\ -Force
cd ..\rr-old\backend
python scripts\make_zip.py "$env:TEMP\backend-old.zip"
az webapp deploy -g reading-room-rg -n the-reading-room-api --src-path "$env:TEMP\backend-old.zip" --type zip --async true
```

Then roll the site back to the same moment. The version before round 28 is `148bdd9`; it does not see community posts written after the move.

**Data:** backups are JSON lines, one file per collection. There is no restore script: use `mongoimport` or Atlas, one collection at a time, and only for what is really damaged.

## When something is wrong

See the live log first:

```powershell
az webapp log tail -g reading-room-rg -n the-reading-room-api
```

| What you see | Likely reason | What to do |
| --- | --- | --- |
| `No module named uvicorn`, or the site is down after a deploy | The server restarted while it was installing | Deploy again and change nothing meanwhile |
| Health works, but the site says it can't reach the server | The site's address is missing from `CORS_ORIGINS` | Add it (comma separated, no slash at the end) |
| `bad auth` or a timeout to MongoDB | Password changed, or Atlas blocks the address | Check `MONGODB_URI`; Atlas, Network Access must allow `0.0.0.0/0` |
| Story map is empty, health says `"graph":"off"` | Neo4j free pauses after some idle days | Resume it at console.neo4j.io, restart the server |
| "Sarvam credits have run out" | Credits are used up | Top up at Sarvam |
| "Too many" or 429 messages | A spending limit was reached | Raise the `SARVAM_*` limits (see `backend/.env.example`) |
| Google sign-in fails on a new address | Firebase does not know it | Firebase, Authentication, Settings, Authorized domains |
| Strange errors after a site deploy, gone after a reload | The browser had the old copy | Nothing; it fixes itself |
| Shared line previews are plain in chat apps | `_worker.js` was not in the uploaded folder | Check that `dist` holds `_worker.js` and `_routes.json`, deploy the site again |

Restart the server: `az webapp restart -g reading-room-rg -n the-reading-room-api`.

## If Azure is not available: a new server anywhere

It needs Python 3.11, WebSockets and one process only (live chat and caches are in memory).

```bash
pip install -r requirements.txt
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --timeout-keep-alive 75
```

Set every name from `backend/.env.example` except `ALLOW_DEV_USER`, which must never be set on a server. On Azure also: `SCM_DO_BUILD_DURING_DEPLOYMENT=true`, `WEBSITES_PORT=8000`, WebSockets on, Always On on. `backend/Dockerfile` and `backend/fly.toml` are there for Fly.io but are not used today. Then build the site with the new address in `VITE_API_URL`, set `API_URL` in the Cloudflare Pages project (for line previews), and add the site's address to `CORS_ORIGINS`.
