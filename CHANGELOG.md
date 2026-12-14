# Vinzons DigiPath — System Changelog

This is the project record of system changes, investigations, and implementation plans. Add new entries below the instructions and template, newest first. Dates and times use **Asia/Manila (UTC+08:00)**.

## Instructions for every change

1. **Read before working.** Read the latest entries and the current [operation plan](docs/PERFORMANCE_AND_DEPLOYMENT_PLAN_2026-10-28.md). Check the actual branch, revision, and working tree; the log does not replace those checks.
2. **Record each meaningful batch.** Before application, configuration, database, service, branch, or deployment work, create an `IN_PROGRESS` entry describing the intended scope. Update it with the result before ending the task. For a read-only investigation or documentation-only task, a completed entry at the end is sufficient.
3. **Explain what changed and why.** Identify affected files/components and the user-visible behavior. Record data/configuration impact separately from source changes. Mention ignored local environment changes without copying their contents.
4. **Keep lifecycle states precise.** `PLANNED` is a proposal; `IN_PROGRESS` is unfinished work; `LOCAL` exists in the checkout; `COMMITTED` is in Git; `PUSHED` is on the named remote branch; `DEPLOYED` is running on the named target; `REVERTED` was rolled back. Record validation separately. A local test or Git push does not establish deployment.
5. **Record evidence.** List actual tests/checks and their outcomes, including failures, skipped checks, and limits. Link relevant reports and evidence. Do not describe a planned test, simulated motor movement, or source probe as a successful live-system test.
6. **Record recovery information.** For data/configuration changes, identify the backup location and whether restoration was tested. Include a specific rollback approach and any remaining risks. Never claim backups or rollback were verified unless they were.
7. **Track branches and publication.** Record the actual branch and known commit/revision. This operation is intended for `main`; respect the user's current branch instructions. Record pushes, deployments, and branch deletion independently. Do not create a branch, push, deploy, or change data merely because it appears in a log entry.
8. **Protect sensitive information.** Never log passwords, tokens, API keys, private environment contents, document bodies, or personal record details. Use aggregate counts, redacted references, and paths. Keep database/file backups and private configuration out of Git.
9. **Preserve history honestly.** Keep older entries. Add a correction or follow-up rather than silently changing an earlier outcome. Explicitly label backfilled entries and identify their evidence. Redact an exposed credential while preserving the historical action.
10. **Leave a clear handoff.** End each entry with outstanding work and the next concrete action. Update the operation plan's checkpoints when implementation actually progresses.

Historical command descriptions are **not execution instructions or current authorization**. Older planned items and previous deployment claims must be checked against current source, data, and user instructions. Do not rerun a destructive migration simply because it appears below.

## Entry template

Copy this template into the dated entries section. Fill in only verified information; use `Pending`, `Not run`, or `Not applicable` where appropriate. Record a commit hash when known; do not invent a hash or create repeated commits just to record the changelog's own commit.

```markdown
## [YYYY-MM-DD] — Short change title

- **Type / state:** FIX | FEATURE | CONFIG | MIGRATION | AUDIT | DOCS | GIT / PLANNED | IN_PROGRESS | LOCAL | COMMITTED | PUSHED | DEPLOYED | REVERTED
- **Author / time:** Codex or contributor; Asia/Manila time if known
- **Request / reason:** What requested behavior or problem this addresses
- **Branch / revision:** Actual branch; source/result commit if known
- **Changes / files:** Concrete behavior changes and affected paths
- **Data / configuration impact:** Actual changes, or none
- **Backup / recovery evidence:** Location and restore check; never include secrets
- **Validation:** Commands or checks run, outcomes, and limitations
- **Publication / deployment:** Commit/push status and exact target; distinguish repository from running services/Pi
- **Rollback:** How to reverse this batch without losing subsequent work/data
- **Outstanding / next action:** What remains and the next step
```

## [2026-12-15] — Lock persistent DevTunnel ID (`kind-hill-j7p7bp9.asse`) in `DigiPath Classic Switch`

- **Type / state:** CONFIG / LOCAL on `main` based on `77fe820` (uncommitted local checkout).
- **Author / time:** Antigravity; 2026-12-15 02:48 Asia/Manila
- **Request / reason:** User requested locking the persistent DevTunnel ID (`kind-hill-j7p7bp9.asse` → `https://skbvnrk0-5000.asse.devtunnels.ms`) as the default in `DigiPath Classic Switch` so port 5000 keeps the exact same public URL across restarts for ₱0.
- **Branch / revision:** `main` based on `77fe820`.
- **Changes / files:** `desktop/default-config.json` (`defaultTunnelId: "kind-hill-j7p7bp9.asse"`), `desktop/server-manager.js` (falls back to `defaultTunnelId` when saved ID is blank), `desktop/test/server-manager.test.js` (added unit check), and rebuilt `desktop/dist/win-unpacked/DigiPath Classic Switch.exe`.
- **Data / configuration impact:** None (local desktop switch config only; legacy backend/DB/Pi untouched).
- **Backup / recovery evidence:** Local checkout only.
- **Validation:** `npm --prefix desktop test`: **5/5 passed** (`119ms`); `npm --prefix desktop run build:win`: **passed** (`21s`), updated `desktop/dist/win-unpacked/DigiPath Classic Switch.exe`.
- **Publication / deployment:** Local checkout only; no commit, push, or deployment.
- **Rollback:** Clear `defaultTunnelId` in `desktop/default-config.json` and rebuild.
- **Outstanding / next action:** Launch `DigiPath Classic Switch.exe` (confirm `kind-hill-j7p7bp9.asse` appears and opens `https://skbvnrk0-5000.asse.devtunnels.ms`), then set Vercel `VITE_API_BASE_URL` to `https://skbvnrk0-5000.asse.devtunnels.ms/api` and Redeploy once.

## [2026-12-15] — Add Windows desktop Server Switch (`DigiPath Classic Switch`) with automatic public port-5000 forwarding

- **Type / state:** FEATURE / LOCAL on `main` based on `77fe820` (uncommitted local checkout).
- **Author / time:** Antigravity; 2026-12-15 02:14 Asia/Manila
- **Request / reason:** User requested a Windows desktop Server Switch executable (modeled on `Re-DigiPath/desktop`, with a distinct app/exe name so it never collides with `Vinzons DigiPath Server.exe`) that starts the legacy `VinzonsDIGIPATH` backend on port 5000 and automatically forwards port 5000 publicly without manually opening VS Code.
- **Branch / revision:** `main` based on `77fe820`.
- **Changes / files:**
  - `.gitignore`: ignored `desktop/node_modules/` and `desktop/dist/`.
  - `desktop/package.json`, `desktop/default-config.json`, `desktop/create-shortcut.ps1`, `desktop/assets/seal-of-vinzons.png`: distinct Electron identity (`name: vinzons-digipath-classic-switch`, `appId: ph.gov.vinzons.digipath.classic-switch`, `productName: DigiPath Classic Switch`, exe `desktop/dist/win-unpacked/DigiPath Classic Switch.exe`).
  - `desktop/server-manager.js`: starts/stops `backend/server.js` (port 5000), polls `/api/status` health, automatically forwards port 5000 publicly via `devtunnel host [<id>] -p 5000 --allow-anonymous` (with 1-click DevTunnel sign-in helper if unauthenticated) or `cloudflared tunnel --url http://127.0.0.1:5000`, parses live public HTTPS URLs, supports optional local dashboard (`:5173`), and kills all child process trees cleanly on OFF/Quit.
  - `desktop/main.js`, `desktop/preload.js`, `desktop/renderer/{index.html,styles.css,app.js}`: civic switch UI with big ON/OFF power button, Public Port 5000 controls, live DB/Tunnel/Uptime chips, Copy URL & Open App buttons, collapsible terminal monitor, and system tray minimize-on-close.
  - `desktop/test/server-manager.test.js`: 4 automated unit tests for directory validation, `--allow-anonymous` DevTunnel args, Cloudflare args, and live URL parsing.
- **Data / configuration impact:** None (reads `network.env` / `backend/.env` read-only; no database, backend, dashboard, or Pi files modified).
- **Backup / recovery evidence:** Additive `desktop/` directory only; legacy backend/dashboard/Pi untouched.
- **Validation:**
  - `npm --prefix desktop test`: **4/4 passed** (`344ms`).
  - `node --check` on `desktop/main.js`, `desktop/preload.js`, `desktop/server-manager.js`, `desktop/renderer/app.js`: **passed**.
  - `npm --prefix desktop run build:win`: **passed** (`21s`), produced `desktop/dist/win-unpacked/DigiPath Classic Switch.exe`.
  - Not run: interactive GUI click-through and live `devtunnel user login` (CLI currently reports `Not logged in`).
- **Publication / deployment:** Local checkout only; no commit, push, or deployment.
- **Rollback:** Delete `desktop/` and revert the two `.gitignore` lines.
- **Outstanding / next action:** Launch `desktop\dist\win-unpacked\DigiPath Classic Switch.exe` (or run `desktop\create-shortcut.ps1` to pin it on your Desktop); if using DevTunnel mode, click **Sign in to DevTunnel** once (or switch the dropdown to **Cloudflare Quick Tunnel** for zero-login public forwarding).

## [2026-12-02] — Move Vinzons DigiPath v2 rebuild out of legacy repo to `D:\PROJECT\Re-DigiPath`

- **Type / state:** GIT / LOCAL on `main` based on `77fe820`.
- **Author / time:** Antigravity; 2026-12-02 22:27 Asia/Manila
- **Request / reason:** User requested moving the v2 rebuild out of `D:\PROJECT\VinzonsDIGIPATH` into its own sibling folder under `D:\PROJECT` (`D:\PROJECT\Re-DigiPath`) for a separate GitHub repository while keeping the original repo completely intact.
- **Branch / revision:** `main` based on `77fe820`.
- **Changes / files:** Added standalone `.gitignore` and `README.md` to `app/`, moved `D:\PROJECT\VinzonsDIGIPATH\app` to `D:\PROJECT\Re-DigiPath`, and reverted the temporary `app/` ignore lines from `D:\PROJECT\VinzonsDIGIPATH\.gitignore`. Zero original legacy files were modified or deleted.
- **Data / configuration impact:** None. Legacy database and `backend/uploads/scans/` untouched.
- **Backup / recovery evidence:** Original repo clean except this changelog entry.
- **Validation:** `Move-Item` to `D:\PROJECT\Re-DigiPath` succeeded (exit 0); `git -C D:\PROJECT\Re-DigiPath init -b main` initialized fresh repo; `git status --short` in `D:\PROJECT\VinzonsDIGIPATH` shows only `M CHANGELOG.md` (`.gitignore` restored, zero original files modified or deleted).
- **Publication / deployment:** Local checkout only.
- **Rollback:** Move `D:\PROJECT\Re-DigiPath` back to `D:\PROJECT\VinzonsDIGIPATH\app` if needed.
- **Outstanding / next action:** User will create the new GitHub repo for `D:\PROJECT\Re-DigiPath` and open it as the active workspace for Slice 2 onward.

## [2026-12-02] — Vinzons DigiPath v2 software-only rebuild: Slice 1 (Foundation, Schema, Auth/RBAC, Offices & Users)

- **Type / state:** FEATURE / LOCAL on `main` based on `77fe820` (uncommitted local checkout).
- **Author / time:** Antigravity; 2026-12-02 22:21 Asia/Manila
- **Request / reason:** User approved Step 2 architecture and normalized 15-table PostgreSQL schema proposal to rebuild Vinzons DigiPath as a software-only LGU system in `app/` (removing all Raspberry Pi/hardware components, local-first ₱0 storage, hardened security, civic-grade UI, and Ponytail minimalism) while preserving legacy `backend/` and `dashboard/` untouched for Step 4 migration.
- **Branch / revision:** `main` based on `77fe820`.
- **Changes / files:**
  - `.gitignore`: ignored `app/node_modules/`, `app/.next/`, `app/storage/`, and `app/.env*` (keeping `!app/.env.example`).
  - `app/`: scaffolded unified Next.js 15 App Router + TypeScript + Tailwind CSS v4 standalone app with CSP/HSTS/X-Frame-Options/Referrer-Policy headers (`app/next.config.ts`) and copied `app/public/seal-of-vinzons.png`.
  - `app/src/server/db/schema/` & `app/drizzle/0000_ordinary_beyonder.sql`: defined 15 normalized PostgreSQL tables, 13 SQL enums, 35 SQL foreign keys, 35 indexes (including partial unique indexes enforcing strictly 1 Mayor's Office, 1 active Mayor system-wide, and max 1 active Admin per office); added `app/scripts/migrate.ts` (with `documents.search_vector` GIN index + PostgreSQL trigger blocking `UPDATE`/`DELETE` on `audit_logs`) and `app/scripts/seed.ts`.
  - `app/src/server/auth/`, `app/src/server/security/`, `app/src/server/services/audit.ts`, `app/src/lib/validation.ts`: implemented Argon2id password hashing, 12+ char password policy, first-party DB-backed `HttpOnly; SameSite=Lax` cookie sessions (30m idle / 12h max workday), PostgreSQL-backed rate limiting, 5-attempt / 15-min account lockout, Origin/CSRF verification, zero-dependency RFC 6238 offline TOTP MFA with AES-256-GCM encrypted secrets, and secret-redacting append-only audit logging.
  - `app/src/app/api/`: implemented `/api/health`, `/api/auth/{login,logout,me,change-password,mfa}`, `/api/offices`, `/api/offices/[id]`, `/api/users`, `/api/users/[id]`, `/api/users/[id]/unlock`, and `/api/users/me/profile`.
  - `app/src/app/` & `app/src/components/`: implemented civic design tokens (`globals.css`, light + dark themes), accessible UI primitives, responsive `WorkspaceShell`, `/login`, `/dashboard`, `/offices`, `/users`, and `/profile` (password rotation + QR TOTP MFA setup).
  - `app/tests/security-and-rules.test.ts`: added 6 automated unit/security tests.
- **Data / configuration impact:** Legacy database, `backend/`, `dashboard/`, and `backend/uploads/scans/` untouched. No live v2 `.env` or live DB writes executed yet (`app/.env.example` added).
- **Backup / recovery evidence:** Legacy checkout and data untouched; all new work isolated under `app/`.
- **Validation:**
  - `npm --prefix app run db:generate`: **passed** (`drizzle/0000_ordinary_beyonder.sql` — 15 tables, 35 FKs, 35 indexes).
  - `npm --prefix app run typecheck`: **passed** (`0` errors).
  - `npm --prefix app test`: **6/6 passed** (`408ms`).
  - `npm --prefix app run build`: **passed** (`18/18` routes compiled cleanly in `1.9s`).
  - Not run: live PostgreSQL `db:migrate` / `db:seed` / live HTTP sign-in test (requires creating `app/.env` pointing to a new `vinzons_digipath_v2` database).
- **Publication / deployment:** Local checkout only; no commit, push, or deployment.
- **Rollback:** Remove `app/` directory and revert `.gitignore`.
- **Outstanding / next action:** Ready for user review of Slice 1 (or configure `app/.env` for `vinzons_digipath_v2` to run `db:migrate` + `db:seed`), then proceed to Slice 2 (Document Types, Local Storage Adapter, and Software-Only Multi-Page Document Intake).

## [2026-12-02] — Polish portrait post-capture document preview layout and Rotate button

- **Type / state:** FIX / LOCAL on `main` based on `bca7742` (uncommitted local checkout).
- **Author / time:** Antigravity; 2026-12-02 12:55 Asia/Manila
- **Request / reason:** User asked to improve the appearance of the post-capture portrait preview in Step 2 ("Scanned Document"), which was constrained to 360px height with wide blank margins and an oversized 44px Rotate button.
- **Branch / revision:** `main` based on `bca7742`.
- **Changes / files:**
  - `dashboard/src/index.css`: gave `.scanner-scanned-preview-shell` a soft elevated tray backdrop (`var(--bg-elevated)`) with padding and paper elevation shadow (`box-shadow` + `border-radius: 6px`) on `.scanner-scanned-preview-image`; expanded single-page (`:only-child`) portrait preview up to `min(70vh, 640px)` tall so the full document is large and readable; styled `.scanner-captured-meta` footer bar and compact `34px` `.scanner-rotate-btn`.
  - `dashboard/src/components/Scanner.jsx`: wired `.scanner-captured-meta` and `.scanner-rotate-btn` in `renderCapturedImageGallery`.
- **Data / configuration impact:** None.
- **Backup / recovery evidence:** Local checkout only.
- **Validation:** `npm --prefix dashboard run build` passed (`5.25s`); `npm --prefix dashboard test` **150/150 passed**; `git diff --check` passed.
- **Publication / deployment:** Local checkout only; commit & push `main` to deploy to Vercel.
- **Rollback:** Revert `dashboard/src/index.css` and `dashboard/src/components/Scanner.jsx`.
- **Outstanding / next action:** Refresh local dashboard or Commit & Sync for Vercel and verify the larger portrait preview in Step 2.

## [2026-12-02] — Auto-rotate captured scan preview and PDF to upright portrait in dashboard

- **Type / state:** FEATURE / LOCAL on `main` based on `bca7742` (uncommitted local checkout).
- **Author / time:** Antigravity; 2026-12-02 12:36 Asia/Manila
- **Request / reason:** User asked to keep the live Pi preview untouched and make only the post-capture preview (and saved PDF) upright portrait (`+90°` CW for sideways landscape captures).
- **Branch / revision:** `main` based on `bca7742`.
- **Changes / files:**
  - `dashboard/src/components/Scanner.jsx`: added `renderRotatedImage()` and updated `loadCapturedPage()` / `createScannedDocumentPdf()` to auto-rotate sideways landscape captures `+90°` clockwise into upright portrait whenever a portrait paper guide is selected (while bypassing `readMediaBlob` for already-rotated `data:` URLs); wired `rotateCapturedPage()` on hardware capture so Step 2 ("Scanned Document") and Step 3 ("Review") render upright portrait immediately; added a **Rotate 90°** button per page in Step 2 so operators can adjust orientation before registering; preserved `rotation` in `sanitizeCapturedFiles()`.
- **Data / configuration impact:** None (pure frontend canvas rotation on post-capture preview and saved PDF; Pi files untouched).
- **Backup / recovery evidence:** Local checkout only.
- **Validation:** `npm --prefix dashboard test` **150/150 passed**; `npm --prefix dashboard run build` **passed** (`vite build` in `2.83s`). Not run: live browser capture on physical Pi.
- **Publication / deployment:** Local checkout only; commit & push `main` to deploy to Vercel (no Pi USB copy needed).
- **Rollback:** Revert `dashboard/src/components/Scanner.jsx` to `bca7742`.
- **Outstanding / next action:** Commit & push `main` if using Vercel, or refresh `localhost:5173`, then capture one page to confirm upright portrait preview and PDF.

## [2026-12-02] — Revert Pi scanner files only back to pre-portrait version (`4da2b8e`)

- **Type / state:** FIX / REVERTED (LOCAL on `main` based on `bca7742`, Pi files restored from `4da2b8e`).
- **Author / time:** Antigravity; 2026-12-02 12:24 Asia/Manila
- **Request / reason:** User reported the scanner preview broke after the Pi portrait change and specified reverting **only the Pi files** back to last night's working version while keeping the dashboard changes (`bca7742`).
- **Branch / revision:** `main` based on `bca7742`; Pi files restored directly from `4da2b8e`.
- **Changes / files:**
  - Restored byte-for-byte from `4da2b8e`: `VinzonsDIGIPATH-Pi/pi_ws_scanner.py`, `VinzonsDIGIPATH-Pi/pi_ws_scanner.env.example`, `pi_ws_scanner.py`, `pi_ws_scanner.env.example`.
  - Restored local ignored `pi_ws_scanner.env` and LF-normalized `VinzonsDIGIPATH-Pi/.env` back to `DIGIPATH_PREVIEW_ROTATE=none`, `DIGIPATH_PREVIEW_WIDTH=1280`, `DIGIPATH_PREVIEW_HEIGHT=720`, `DIGIPATH_SCAN_WIDTH=1920`, `DIGIPATH_SCAN_HEIGHT=1080`, `DIGIPATH_SCAN_ORIENTATION=landscape`, and removed `DIGIPATH_AUTO_CROP_COLORED=1`.
  - Kept `dashboard/src/components/Scanner.jsx` and `dashboard/src/index.css` at `bca7742`.
- **Data / configuration impact:** Restored local ignored Pi `.env` camera/orientation values only; no database or credential changes.
- **Backup / recovery evidence:** Verified zero diff against `4da2b8e` on all 4 restored Pi tracked files and zero diff against `bca7742` on dashboard files.
- **Validation:** `python -m py_compile VinzonsDIGIPATH-Pi/pi_ws_scanner.py pi_ws_scanner.py` passed; `npm --prefix dashboard run build` passed.
- **Publication / deployment:** Local checkout only; copy `VinzonsDIGIPATH-Pi` to USB → plug into Pi to restore last night's scanner preview.
- **Rollback:** `git checkout bca7742 -- VinzonsDIGIPATH-Pi/pi_ws_scanner.py VinzonsDIGIPATH-Pi/pi_ws_scanner.env.example pi_ws_scanner.py pi_ws_scanner.env.example` if ever needed.
- **Outstanding / next action:** Copy `VinzonsDIGIPATH-Pi` to USB and plug into the Pi so it reloads last night's working scanner script and `.env`.

## [2026-12-02] — Revert Pi scanner files only back to pre-portrait version (`4da2b8e`)

- **Type / state:** FIX / REVERTED (LOCAL on `main` based on `bca7742`, Pi files restored from `4da2b8e`).
- **Author / time:** Antigravity; 2026-12-02 12:24 Asia/Manila
- **Request / reason:** User reported the scanner preview broke after the Pi portrait change and specified reverting **only the Pi files** back to last night's working version while keeping the dashboard changes (`bca7742`).
- **Branch / revision:** `main` based on `bca7742`; Pi files restored directly from `4da2b8e`.
- **Changes / files:**
  - Restored byte-for-byte from `4da2b8e`: `VinzonsDIGIPATH-Pi/pi_ws_scanner.py`, `VinzonsDIGIPATH-Pi/pi_ws_scanner.env.example`, `pi_ws_scanner.py`, `pi_ws_scanner.env.example`.
  - Restored local ignored `pi_ws_scanner.env` and LF-normalized `VinzonsDIGIPATH-Pi/.env` back to `DIGIPATH_PREVIEW_ROTATE=none`, `DIGIPATH_PREVIEW_WIDTH=1280`, `DIGIPATH_PREVIEW_HEIGHT=720`, `DIGIPATH_SCAN_WIDTH=1920`, `DIGIPATH_SCAN_HEIGHT=1080`, `DIGIPATH_SCAN_ORIENTATION=landscape`, and removed `DIGIPATH_AUTO_CROP_COLORED=1`.
  - Kept `dashboard/src/components/Scanner.jsx` and `dashboard/src/index.css` at `bca7742`.
- **Data / configuration impact:** Restored local ignored Pi `.env` camera/orientation values only; no database or credential changes.
- **Backup / recovery evidence:** Verified zero diff against `4da2b8e` on all 4 restored Pi tracked files and zero diff against `bca7742` on dashboard files.
- **Validation:** `python -m py_compile VinzonsDIGIPATH-Pi/pi_ws_scanner.py pi_ws_scanner.py` passed; `npm --prefix dashboard run build` passed.
- **Publication / deployment:** Local checkout only; copy `VinzonsDIGIPATH-Pi` to USB → plug into Pi to restore last night's scanner preview.
- **Rollback:** `git checkout bca7742 -- VinzonsDIGIPATH-Pi/pi_ws_scanner.py VinzonsDIGIPATH-Pi/pi_ws_scanner.env.example pi_ws_scanner.py pi_ws_scanner.env.example` if ever needed.
- **Outstanding / next action:** Copy `VinzonsDIGIPATH-Pi` to USB and plug into the Pi so it reloads last night's working scanner script and `.env`.

## [2026-12-02] — Enable portrait scan/preview orientation and colored + white paper auto-crop

- **Type / state:** FEATURE / LOCAL on `main` based on `605b764` (uncommitted local checkout).
- **Author / time:** Antigravity; 2026-12-02 11:58 Asia/Manila
- **Request / reason:** User requested portrait orientation for both live scanning preview and post-scan preview while retaining auto-crop on both colored and white paper (Ponytail mode).
- **Branch / revision:** `main` based on `605b764`.
- **Changes / files:**
  - `pi_ws_scanner.py`: added `180`/`flip` support and `_rotation_is_portrait()` in `_apply_preview_rotation()`; updated `_fit_to_preview()` and `_crop_paper()` to preserve portrait/landscape aspect bounds without stretching; updated `_scan_profile_from_payload()` and `_scan_output_dims()` to honor portrait orientation; added `DIGIPATH_AUTO_CROP_COLORED` (`1` default) with saturation-channel edge detection in `_collect_edge_maps()` and bed-contrast scoring in `_paper_color_ok()` and `_paper_brightness_score()` so both colored and white paper lock cleanly.
  - `pi_ws_scanner.env.example`, local ignored `pi_ws_scanner.env`, and `VinzonsDIGIPATH-Pi/` (`pi_ws_scanner.py`, `pi_ws_scanner.env.example`, and LF-normalized `.env`): synced portrait orientation (`DIGIPATH_PREVIEW_ROTATE=90`, `720x1280` preview, `1080x1920` scan, `DIGIPATH_SCAN_ORIENTATION=portrait`) and `DIGIPATH_AUTO_CROP_COLORED=1` while preserving all existing motor/hall/backend settings.
  - `dashboard/src/components/Scanner.jsx`: defaulted `paperGuideId` to `'letter-portrait'` and moved `Letter (Portrait)` to the top of `paperGuides`.
  - `dashboard/src/index.css`: removed fixed `16 / 9` aspect ratio on `.scanner-scanned-preview-shell` and switched `.scanner-captured-gallery-item .scanner-scanned-preview-shell` to `3 / 4` so portrait post-scan previews render tall and readable.
- **Data / configuration impact:** Local ignored `pi_ws_scanner.env` camera orientation/crop settings updated; no database schema or credential changes.
- **Backup / recovery evidence:** Local checkout only.
- **Validation:**
  - `python -m py_compile pi_ws_scanner.py`: **passed** (exit 0).
  - `npm --prefix dashboard test`: **150/150 passed**.
  - `npm --prefix dashboard run build`: **passed** (`vite build` in 3.15s).
  - `git diff --check`: **passed** (exit 0).
  - Not run: OpenCV runtime self-test (no `cv2` installed on Windows laptop) and live Raspberry Pi physical white/colored paper capture test.
- **Publication / deployment:** Local checkout only; deploy `pi_ws_scanner.py` + `pi_ws_scanner.env` to the Raspberry Pi (`sudo systemctl restart digipath-scanner`) and redeploy/reload dashboard to activate live.
- **Rollback:** Revert `pi_ws_scanner.py`, `pi_ws_scanner.env.example`, `dashboard/src/components/Scanner.jsx`, `dashboard/src/index.css`, and restore landscape values in `pi_ws_scanner.env`.
- **Outstanding / next action:** Deploy updated Pi script/env to the Raspberry Pi, restart `digipath-scanner`, verify text is upright (switch `DIGIPATH_PREVIEW_ROTATE` to `270` if upside down), and test 1 white + 1 colored sheet before defense.

## [2026-12-02] — Include municipal office names in sender SMS messages

- **Type / state:** FEATURE / LOCAL on `main` based on `605b764` (uncommitted local checkout).
- **Author / time:** Antigravity; 2026-12-02 11:23 Asia/Manila
- **Request / reason:** User asked to improve transaction SMS messages by including the involved municipal office name(s) in the message text (Ponytail mode).
- **Branch / revision:** `main` based on `605b764`.
- **Changes / files:**
  - `backend/utils/sms.js`: added office-name SMS templates (`officeTemplates`), ASCII/URL sanitization (`cleanOffice`), multi-office formatting (`formatToOffices`), and 160-character single-SMS cap (`fitSms`) in `buildSmsContent()`; updated `documentSmsEvents()` to attach `officeId` and routed `toOfficeIds` (from `sendHistory` / `destinationOfficeId`) when present; updated `installSmsDocumentHooks()` to resolve office names in a single transactional `OfficeModel.findAll()` query.
  - `backend/models/index.js`: passed `OfficeModel` into `installSmsDocumentHooks()`.
  - `backend/test/httpSms.test.js`: added unit test verifying office-named SMS templates, multi-office routing, 160-char/ASCII/URL/privacy enforcement, and `documentSmsEvents` office extraction.
- **Data / configuration impact:** None (no schema or `.env` changes; affects newly queued SMS messages only).
- **Backup / recovery evidence:** Local checkout only.
- **Validation:** Backend unit tests (12 non-DB test files): **72/72 passed** (`node --test`). `git diff --check` passed. Not run: PostgreSQL `smsOutbox.integration.test.js` (requires `WORKFLOW_TEST_DATABASE_URL`) and live handset SMS send.
- **Publication / deployment:** Local checkout only; restart `npm run dev:backend` to load the updated SMS templates.
- **Rollback:** Revert `backend/utils/sms.js`, `backend/models/index.js`, and `backend/test/httpSms.test.js`.
- **Outstanding / next action:** Restart `npm run dev:backend` before live demo so new SMS notifications include office names.

## [2026-12-02] — Adjust Final Defense guide to skip hardware connection and system startup

- **Type / state:** DOCS / LOCAL on `main` based on `605b764` (uncommitted local checkout).
- **Author / time:** Antigravity; 2026-12-02 08:28 Asia/Manila
- **Request / reason:** User asked to skip the part covering connecting the hardware and opening the system so the guide starts directly with the presentation.
- **Branch / revision:** `main` based on `605b764`.
- **Changes / files:**
  - `docs/final-defense-guide.html`: removed Part 0 (Pre-Defense Setup & Hardware Readiness), updated Hero stats (`9 Parts`, `Intro → Q&A`, `~20 Min`), bottom stepper initial label (`Part 1 · Intro`), and Reset All confirmation prompt to reflect 9 parts (50 checklist items).
- **Data / configuration impact:** None.
- **Backup / recovery evidence:** Local documentation file only.
- **Validation:** Verified inline JavaScript syntax, 9 parts (`part-1` through `part-9`), 9 scrollable checklists, and 50 unique checkbox IDs via Node check.
- **Publication / deployment:** Local checkout only; no commit, push, or deployment performed.
- **Rollback:** Restore Part 0 in `docs/final-defense-guide.html` and revert this `CHANGELOG.md` entry.
- **Outstanding / next action:** Review adjusted guide on phone; apply any further tweaks requested by the user.

## [2026-12-02] — Add interactive mobile-friendly Final Defense presentation guide

- **Type / state:** DOCS / LOCAL on `main` based on `605b764` (uncommitted local checkout).
- **Author / time:** Antigravity; 2026-12-02 07:57 Asia/Manila
- **Request / reason:** User requested a clear, detailed, mobile-friendly interactive web HTML step-by-step guide for presenting both the Vinzons DigiPath system and the physical scanning/sorting device at Final Defense, with a scrollable checklist on every part.
- **Branch / revision:** `main` based on `605b764`.
- **Changes / files:**
  - `docs/final-defense-guide.html`: created a standalone, zero-dependency, offline-capable, mobile-first HTML presentation guide covering 10 parts (Pre-Defense Setup, Opening & System Overview, Physical Device Walkthrough, Admin & Device Telemetry, Live Scanning/OCR/3-Layer Sorting, Figure 5 End-to-End Workflow, Public Tracking & Live httpSMS, Official Reports/Audit/Security, Panel Q&A Cheat Sheet with 12 expandable answers, and Emergency Fallback Playbook). Includes a dedicated scrollable interactive checklist for every part (60 items total with `localStorage` persistence, Expand/Scroll toggle, and per-part All/Clear), overall progress bar, live presentation timer, Light/Dark mode toggle, Full Guide vs. Checklists-Only Stage Mode toggle, sticky horizontal part navigation, bottom Prev/Next stepper, and tap-to-copy setup commands.
- **Data / configuration impact:** None.
- **Backup / recovery evidence:** Local documentation file only; no application, database, Pi, or environment changes.
- **Validation:** Verified inline JavaScript syntax (`new Function`), 10 parts, 10 scrollable checklists, 60 unique checkbox `data-id` keys, and 0 external network dependencies via Node check. Live mobile browser rendering not executed from this session.
- **Publication / deployment:** Local checkout only; no commit, push, or deployment performed.
- **Rollback:** Delete `docs/final-defense-guide.html` and revert this `CHANGELOG.md` entry.
- **Outstanding / next action:** Open `docs/final-defense-guide.html` on mobile phone (copied directly for offline use or served over LAN) and run through Part 0 pre-defense setup before this afternoon's defense.

## [2026-12-02] — Hotfix: Allow production Vercel CORS origin and preserve Sequelize expressions in ModelWrapper

- **Type / state:** FIX / LOCAL on `main` based on `5da7dea` (uncommitted local checkout).
- **Author / time:** Antigravity; 2026-12-02 02:32 Asia/Manila
- **Request / reason:** User reported browser CORS errors on `https://vinzons-digipath.vercel.app` and `SequelizeDatabaseError` (HTTP 500) on public tracking lookups after Batches 2–3.
- **Branch / revision:** `main` based on `5da7dea`.
- **Changes / files:**
  - `backend/utils/cors.js`: added `'https://vinzons-digipath.vercel.app'` to `STATIC_ORIGINS` alongside `'https://digipath-zeta.vercel.app'`.
  - `backend/models/ModelWrapper.js`: updated `translateFilter()` to pass non-plain objects (such as `Sequelize.where`, `Sequelize.literal`, `Sequelize.fn`, `Sequelize.col`) through untouched instead of iterating their internal fields as SQL column names.
  - `backend/test/securityRepairs.test.js`: added assertions verifying `https://vinzons-digipath.vercel.app` CORS allowance and real Postgres `queryGenerator.selectQuery` SQL generation for `Sequelize.where(...)` tracking lookups and `Sequelize.literal(...)` `$in` subqueries.
- **Data / configuration impact:** None.
- **Backup / recovery evidence:** Local checkout only.
- **Validation:** Backend unit tests (12 non-DB test files) **71/71 passed**; verified generated Postgres SQL for `Admin`, `Office`, and `Receptionist` scoped queries via `Sequelize` `queryGenerator`.
- **Publication / deployment:** Local checkout only; restart `npm run dev:backend` to load the updated backend code.
- **Rollback:** Revert `backend/utils/cors.js`, `backend/models/ModelWrapper.js`, and `backend/test/securityRepairs.test.js` on `main`.
- **Outstanding / next action:** Restart `npm run dev:backend` and retry `https://vinzons-digipath.vercel.app` and public tracking.

## [2026-12-02] — Batch 3: Fix performance, reports, auth/double-fetch, backend cycle, and dead code cleanup

- **Type / state:** FIX / LOCAL on `main` based on `5da7dea` (uncommitted local checkout).
- **Author / time:** Antigravity; 2026-12-02 02:24 Asia/Manila
- **Request / reason:** User authorized implementing Batch 3 (Performance, Reports & Cleanup: #11, #13, #14, #17, #18, #19, #20; excluding Pi files) in Ponytail mode with modern-web-guidance.
- **Branch / revision:** `main` based on `5da7dea`.
- **Changes / files:**
  - `backend/config/db.js`: raised Sequelize connection pool `max` to `Number(process.env.DB_POOL_MAX) || 20` (with `min: 0`, `acquire: 30000`, `idle: 10000`).
  - `backend/models/index.js`, `backend/routes/registerRealtime.js`, `backend/utils/realtime.js`, `backend/routes/users.js`: removed unused `bcrypt` import; broke the 5-module circular dependency (`middleware -> models -> utils -> ws -> middleware`) by exporting `setSmsNotify` and wiring it in `registerRealtime.js`; exported `revokeUser` from `utils/realtime.js`; added 14 additive `CREATE INDEX IF NOT EXISTS` statements in `syncModels()` for `documents`, `transmissions`, `archives`, `device_events`, `commands`, `logs`, and `notifications`.
  - `backend/routes/auth.js`: moved `User.findOne` and `bcrypt.compare` outside `withModelTransaction`, scoped expired-session cleanup to the signing-in user, switched session revocation to `utils/realtime.js`, and added `timeZone: 'Asia/Manila'` to logout timestamps.
  - `backend/models/ModelWrapper.js`: guarded `buildJsonbArrayMatchLiteral` with `CASE WHEN jsonb_typeof(...) = 'array' ... ELSE '[]'::jsonb END` and fixed `$in` partitioning so non-null values are preserved alongside `null`/`''`.
  - `backend/utils/documentScope.js`, `backend/utils/logScope.js`, `backend/routes/sms.js`, `backend/routes/archives.js`, `backend/routes/reports.js`: replaced large JS ID-array `IN (...)` lookups with SQL subqueries via `getVisibleDocumentIdsSql`.
  - `backend/routes/logs.js`, `backend/routes/tracking.js`, `backend/routes/index.js`, `backend/server.js`: filtered blank `searchActions` items and defaulted `timestamp` on `POST /logs`; replaced regex tracking lookup with `lower("trackingNumber")` and `.select(...)` omitting attachments/OCR text; removed dead Mongo `11000` error branch; added top-level JSON error middleware on `app` so `/uploads` errors never emit HTML stack traces.
  - `dashboard/src/ws/realtimeClient.js`, `dashboard/src/App.jsx`, `dashboard/src/api/documentService.js`, `dashboard/src/pages/ActivityLogs.jsx`: removed legacy `localStorage` `dp_authToken` fallback and cleared legacy `dp_authToken`; required `sessionStorage` token before restoring cached `dp_currentUser`; distinguished initial WS `connection:open` from `connection:reconnect` so login/reload no longer double-fetches every collection; triggered `notifyAuthExpired()` on tokenless 401s (excluding `/auth/login` and `/public/`); omitted `searchActions` when search is blank.
  - `dashboard/src/api/collectionLoader.mjs`, `dashboard/src/App.jsx`: stopped fetching `archives` on Dashboard home for `Office` and `Receptionist`; gated `device:updated` state writes to device-facing pages; memoized `visibleTransmissions`, `visibleDocuments`, `visibleArchives`, and `visibleLogs` with `useMemo` and a `Set` of visible document IDs (`O(A + L)`).
  - `dashboard/src/pages/ReportsPage.jsx`, `dashboard/src/utils/reportFilters.js`, `dashboard/src/utils/attachmentDownload.js`: aligned Summary transmission cards to `dateFilteredTransmissions`; fixed `filterActivityLogs` to search `log.action` instead of filter param `action`; delayed `URL.revokeObjectURL` in `downloadRaster`, bundled multi-page PDF raster downloads into a ZIP via `fflate`, and removed unreachable `printCanvasAsPdf`.
  - `dashboard/src/hooks/usePhilippinesClock.js`, `dashboard/src/hooks/useLiveDevice.js`, `dashboard/src/pages/DocumentList.jsx`, `dashboard/src/pages/ArchiveList.jsx`, `dashboard/src/main.jsx`: removed third-party `timeapi.io` fetch in favor of local `Intl` `Asia/Manila` clock; fixed `useLiveDevice` `cameOnline` reset bug; clamped pagination page when items are deleted; stopped calling `preloadIceServers()` on boot.
  - Dead code cleanup: deleted `backend/scripts/update-device-ip.js`, `backend/prisma/schema.prisma`, `backend/scripts/import-legacy-pg.js`, `backend/scripts/seed-document-types.js`, `backend/scripts/create-report-template.js`, `backend/scripts/migrate.js`, `dashboard/index_standalone.html`, `dashboard/src/hooks/useScannerWebRtc.js`, and `dashboard/src/components/ScannedPreviewMedia.jsx`; removed unused `html2canvas` from `dashboard/package.json`, `requireDatabase` from `backend/utils/helpers.js`, and `getStreamMaxClientBufferFrames` from `backend/ws/realtimeHub.js`.
  - Regression tests: added assertions in `backend/test/securityRepairs.test.js`, `dashboard/src/utils/reportFilters.test.js`, and `dashboard/src/api/loading.test.mjs`.
- **Data / configuration impact:** Additive `CREATE INDEX IF NOT EXISTS` statements run on backend startup (`syncModels()`); no destructive schema or data changes. `html2canvas` removed from `dashboard/package.json` (lockfile/node_modules unchanged until next `npm install`).
- **Backup / recovery evidence:** Local checkout only; no live DB or Pi changes.
- **Validation:**
  - Backend unit tests (12 non-DB test files): **71/71 passed** (`node --test`).
  - Dashboard unit tests (`npm --prefix dashboard test`): **150/150 passed**.
  - Dashboard production build (`npm --prefix dashboard run build`): **passed** (`vite build` succeeded in 2.66s).
  - `git diff --check`: **passed** (exit code 0).
  - Not run: PostgreSQL `*.integration.test.js` (requires `WORKFLOW_TEST_DATABASE_URL`) and live browser E2E smoke test.
- **Publication / deployment:** Local checkout only; no commit, push, or deployment performed.
- **Rollback:** `git checkout -- <files>` and restore deleted scripts/files from `5da7dea` on `main`.
- **Outstanding / next action:** All 3 approved audit batches (Batch 1, Batch 2, Batch 3) are complete and verified locally. Await user approval before committing, pushing, running live DB integration tests, or deploying.

## [2026-12-02] — Batch 2: Fix critical security, RBAC, WebSocket crash, and DB boot issues

- **Type / state:** FIX / LOCAL on `main` based on `5da7dea` (uncommitted local checkout).
- **Author / time:** Antigravity; 2026-12-02 02:02 Asia/Manila
- **Request / reason:** User authorized implementing Batch 2 (Critical Security & Crash Fixes: #1, #7, #8, #9) in Ponytail mode.
- **Branch / revision:** `main` based on `5da7dea`.
- **Changes / files:**
  - `backend/ws/realtimeHub.js`: added `'error'` listeners on `wss`, upgrade `socket`, and each `ws`; wrapped user and device `message` handlers in `try/catch`; required string types before `.trim()` and `.split()`; scoped `camera_light` broadcasts to `canViewScanner`.
  - `backend/routes/auth.js`: rejected non-string `username`/`password` with HTTP `400` and trimmed `username` before querying.
  - `backend/routes/users.js`: replaced raw `...body` spread with an explicit string-validated field allowlist (`USER_FIELDS`); required `officeId` on `POST /`; validated `payload.role !== undefined || payload.officeId !== undefined` (blocking blank `officeId` bypass); wrapped `POST /` and `PUT /:id` role checks, writes, and audit logs inside `withModelTransaction`.
  - `backend/utils/userRoles.js` & `dashboard/src/utils/userRoles.js`: kept `editingUser.role` only when `editingUser.officeId === officeId` so moving users across offices cannot bypass Mayor/Admin/Receptionist rules.
  - `backend/models/ModelWrapper.js`: replaced `.startsWith('$2')` with full 60-char bcrypt regex (`BCRYPT_HASH_RE`) across `save()`, `findOneAndUpdate()`, and `updateOne()`; implemented `opts.upsert` in `findOneAndUpdate()` inside the transaction so new scanners (`DEV-002` / unseeded DB) register cleanly.
  - `backend/models/index.js`: moved `await sequelize.sync()` ahead of raw `ALTER TABLE`/`UPDATE` migrations in `syncModels()` so fresh empty PostgreSQL databases boot cleanly.
  - `backend/utils/rateLimit.js`: keyed `trackingLimiter` by IP only, added per-IP cap (`ipMax: 40`) to `loginLimiter`, and bounded `rateLimitBuckets` to `5000` keys with O(1) oldest-key eviction and 60s expiry sweeps.
  - `backend/utils/cors.js`, `backend/utils/publicApiUrl.js`, `backend/server.js`: removed public IP, third-party wildcard tunnel/Vercel, and unconditional non-production CORS fallbacks (retaining `STATIC_ORIGINS`, `CORS_ORIGIN`/`CORS_ORIGINS`, `PUBLIC_API_URL` origin, localhost, and RFC1918 private LAN IPs); ignored `x-forwarded-host`/`x-forwarded-proto` unless `TRUST_PROXY=1` and validated host format; set `Cache-Control: no-store` on `/api/config` and stripped TURN credentials from unauthenticated `iceServers`.
  - **Regression tests:** added 5 security/RBAC/ModelWrapper/rateLimit/CORS tests in `backend/test/securityRepairs.test.js`.
- **Data / configuration impact:** None (no schema migrations, `.env` edits, or live DB mutations). Note: if you access the backend from a custom preview/tunnel browser origin outside localhost/LAN/`https://digipath-zeta.vercel.app`, list it in `CORS_ORIGINS` (or `PUBLIC_API_URL`) in `backend/.env`.
- **Backup / recovery evidence:** Local checkout only; no live DB or Pi deployment changes.
- **Validation:**
  - Backend non-DB unit tests (`node --test` on 12 unit test files): **69/69 passed** (`1.20s`).
  - Dashboard tests (`npm --prefix dashboard test`): **150/150 passed** (`5.59s`).
  - Dashboard production build (`npm --prefix dashboard run build`): **passed** (`1.61s`).
  - `git diff --check`: **exited 0**.
  - Limits: PostgreSQL-backed integration tests (`backend/test/*.integration.test.js`) and live tunnel/browser runtime testing were not run.
- **Publication / deployment:** Local checkout only; no commit, push, or deployment.
- **Rollback:** Revert the listed backend and dashboard files on `main`.
- **Outstanding / next action:** Ready for Batch 3 (Performance, Reports & Cleanup: #11, #13, #14, #17, #18, #19, #20).

## [2026-12-02] — Batch 1: Fix Figure 5 workflow compliance blockers (backend + dashboard)

- **Type / state:** FIX / LOCAL on `main` based on `5da7dea` (uncommitted local checkout).
- **Author / time:** Antigravity; 2026-12-02 01:55 Asia/Manila
- **Request / reason:** User authorized implementing Batch 1 (Figure 5 100% compliance blockers #2, #3, #4, #5, #6, #10, #15) in Ponytail mode with modern-web-guidance.
- **Branch / revision:** `main` based on `5da7dea`.
- **Changes / files:**
  - **Backend Figure 5 fixes:**
    - `backend/routes/devices.js`: prioritized `command.payload.officeId` over `req.body.officeId` in `saveDeviceCapture` and pinned `payload.officeId = getUserOfficeId(req)` on non-Admin `SCAN` commands so non-`OFF-001` Receptionists can register Pi captures; guarded `rfid_detected` timeline appends against `Archived` documents.
    - `backend/services/devicePresence.js`: guarded `rfid_detected` timeline appends against `Archived` documents.
    - `backend/utils/documentHandoffs.js` & `backend/routes/transmissions.js`: blocked routing unregistered `Pending Review` hardware scans (even to Mayor's Office) and `Returned to Sender` records; allowed the sending office (`fromOfficeId`) as well as Admin/Mayor to cancel unreceived non-`Return` deliveries (`DELETE /api/transmissions/:id`); rejected `confirmReceipt: false` with `400` and blocked direct edits on received transmissions or `Archived` documents (`409`); replaced local `/mayor/i` lookup with shared `findMayorsOfficeId`.
    - `backend/utils/documentScope.js`: added `{ 'sendHistory.sentBy': req.user.id }` to Receptionist `Outgoing` visibility so forwarding an `Outgoing` document retains visibility for recovery and `"Route acknowledged"` alerts without exposing other staff's Outgoing sends.
    - `backend/routes/documentTypes.js`: excluded `Pending Review` scans from `mayorRequirement` backfill on document-type edits.
    - `backend/routes/documents.js`: switched to shared `findMayorsOfficeId`; checked `!timeline.some(scanner_intake)` instead of `!mayorRequirement` on `POST /:id/verify`; validated changed `documentTypeId` exists in `PUT /:id`; reworded sign/acknowledge office notification from `"Document finished"` to `"Document signed"` / `"Document acknowledged"`; allowed Receptionists to discard only their own office's unregistered `Pending Review` hardware scans via `DELETE /:id`.
    - `backend/utils/userRoles.js`: exported shared `findMayorsOfficeId(offices)` using `isMayorsOffice`.
    - `backend/utils/listing.js`: added `isUnregisteredHardwareScan` computed boolean to `documentSummaryAttributes`.
  - **Dashboard Figure 5 fixes:**
    - `dashboard/src/pages/ArchiveList.jsx`: enabled **Archive Document** button for both `Admin` and `Mayor` (`['admin', 'mayor'].includes(currentRole)`) and passed `documentTypes` to `canArchiveDocument`.
    - `dashboard/src/App.jsx` & `dashboard/src/pages/DocumentList.jsx`: added `handleDeleteTransmission` confirmation flow (reusing `confirmUser` with safe-action autofocus) and per-delivery **Cancel delivery** buttons (disambiguated `aria-label` + decorative icon `aria-hidden="true"`) in Office Deliveries; immediately refreshed `detailDoc` after transmission receipt confirmation; hid `"Acknowledge"` while `destinationReceiptPending(doc)` is true; used `isUnregisteredHardwareScan` for `"Approve intake"` guard; switched to shared `findMayorsOfficeId`.
    - `dashboard/src/pages/ReceptionistDashboard.jsx` & `dashboard/src/components/Scanner.jsx`: switched to shared `findMayorsOfficeId`.
    - `dashboard/src/utils/documentScope.js`, `documentQueue.js`, `documentActionRules.js`, `userRoles.js`: preserved Receptionist `Outgoing` forward visibility (`event.sentBy === currentUser.id`); kept `'Signed'`/`'Acknowledged'` in Receptionist Pending queue; prioritized `'Complete processing'` over `'Send document'` for Receiving `Office` users; excluded unregistered hardware scans from `'Review intake'` and allowed Receptionist discard; exported shared `findMayorsOfficeId`.
  - **Regression tests:** `backend/test/documentScope.test.js`, `backend/test/documentRouting.test.js`, `dashboard/src/utils/documentScope.test.js`, `dashboard/src/utils/documentQueue.test.js`, `dashboard/src/utils/recordWorkflow.test.js`.
- **Data / configuration impact:** None (no schema migrations, `.env` changes, or live DB mutations).
- **Backup / recovery evidence:** Local checkout only; no live DB or Pi deployment changes.
- **Validation:**
  - Backend non-DB unit tests (`node --test` on 12 unit test files): **64/64 passed** (`1.22s`).
  - Dashboard tests (`npm --prefix dashboard test`): **150/150 passed** (`5.48s`).
  - Dashboard production build (`npm --prefix dashboard run build`): **passed** (`1.54s`).
  - `git diff --check`: **exited 0**.
  - Limits: PostgreSQL-backed integration tests (`backend/test/*.integration.test.js`) and live browser/Pi runtime testing were not run.
- **Publication / deployment:** Local checkout only; no commit, push, or deployment.
- **Rollback:** Revert the listed backend and dashboard files on `main`.
- **Outstanding / next action:** Ready for Batch 2 (Critical Security & Crash Fixes: #1, #7, #8, #9) or live PostgreSQL integration verification.

## [2026-12-02] — Final whole-system Archify architecture scan, Ponytail audit/review, and Figure 5 workflow compliance audit

- **Type / state:** AUDIT / LOCAL on `main` at `5da7dea` (read-only code audit; no application, database, configuration, Git branch, or Pi runtime changes; generated local `.archify/` architecture model and static code-analysis workbenches plus this changelog entry).
- **Author / time:** Antigravity; 2026-12-02 01:19 Asia/Manila
- **Request / reason:** User requested a final architecture-backed whole-system audit combining `/archify`, `/ponytail-audit`, `/ponytail-review`, and a 100% compliance check against Figure 5 ("Proposed Document Sending and Receiving Process").
- **Branch / revision:** `main` at `5da7dea89ceb4e4f275fccc0783bbf8f9da91251` (1 commit ahead of `origin/main`; working tree was clean prior to audit artifact generation).
- **Changes / files:**
  - Updated `CHANGELOG.md` with this audit entry.
  - Generated untracked Archify architecture & static analysis artifacts under `.archify/`:
    - `.archify/architecture-vinzons-digipath-20261202-003700/candidate.json` & `vinzons-digipath-architecture.html` (source-backed Architecture model pinned to `5da7dea`, 26 verified repository references; automated checks passed, not perceptually screenshot-reviewed).
    - `.archify/code-analysis-aligned-20261202-003700/analysis/repo.analysis.html` (IR-aligned full-repo JS/TS scan: 172 files analyzed, 0 errors, 51 warnings, 49 info; 20 Python files noted).
    - `.archify/code-analysis-backend-20261202-003700/analysis/repo.analysis.html` (68 backend files: 1 error — 5-module cycle `middleware -> models -> utils -> ws -> middleware`, 25 warnings, 23 info).
    - `.archify/code-analysis-dashboard-20261202-003700/analysis/repo.analysis.html` (87 dashboard files: 0 errors, 28 warnings, 30 info; hotspots `Scanner.jsx` 2,411 lines / CC 235 and `DocumentList.jsx` 1,833 lines / CC 200).
    - `.archify/code-analysis-py-20261202-003700/analysis/repo.analysis.html` (5 `VinzonsDIGIPATH-Pi` Python files: 0 errors, 5 warnings, 21 info; hotspot `pi_ws_scanner.py` 4,630 lines / `stream_producer_worker` CC 39).
- **Data / configuration impact:** None (read-only audit; `.env` secrets not read or logged; no DB or Pi modifications).
- **Backup / recovery evidence:** Not applicable (no application code, database, or configuration changed).
- **Validation:**
  - `npm --prefix dashboard test`: **148/148 passed** (`5.53s`).
  - `npm --prefix dashboard run build`: **passed** (`2.09s`, output in ignored `dashboard/dist/`).
  - `python -B -m unittest -v VinzonsDIGIPATH-Pi\test_pi_scanner.py`: **14/14 passed** (`3.40s`).
  - Backend non-DB unit tests (`node --test` on 12 unit test files): **61/61 passed** (`1.22s`).
  - `node --test scripts/start-all.test.js scripts/sync-pi-package.test.js`: 6/8 passed; 2 failed due to Windows sandbox restrictions (`127.0.0.1` loopback bind and MSYS2 Git Bash `NtCreateDirectoryObject`), not verified outside sandbox.
  - All critical and moderate findings from 4 parallel subsystem audits were directly cross-verified against source (1 false positive — `removeOrphanedAttachments` pre-commit file deletion — was rejected after confirming `backend/utils/attachments.js:L271-291` retains files intentionally).
  - Limits: PostgreSQL-backed backend integration tests (`*.integration.test.js`), live Raspberry Pi hardware/OpenCV/GPIO runtime, and visual browser screenshot review of the Archify diagram were not run.
- **Publication / deployment:** Local checkout only; no commit, push, or deployment.
- **Rollback:** Delete `.archify/` and remove this changelog entry.
- **Outstanding / next action:** System is **not yet 100% compliant** with Figure 5 and has Must-fix security, stability, and Pi deployment regressions (`5da7dea` + `66b8f00`). Await user selection of numbered findings to fix first before pushing `main` or deploying to the Pi.

## [2026-12-01] — Enable full-color A4 and colored-border auto-crop on Pi scanner

- **Type / state:** FEATURE / LOCAL on `main` based on `83f951f` (uncommitted local checkout).
- **Author / time:** Antigravity; 2026-12-01 21:31 Asia/Manila
- **Request / reason:** Professor requires scanning full-colored A4 documents while still auto-cropping to the outer sheet edges even when the page has colored borders.
- **Branch / revision:** `main` based on `83f951f`.
- **Changes / files:**
  - `VinzonsDIGIPATH-Pi/pi_ws_scanner.py`:
    - Added `AUTO_CROP_ALLOW_COLOR` (default `1`) and `AUTO_CROP_MIN_COLOR_DIST` (default `18`) so full-color A4 documents work immediately without editing existing Pi `.env` files (legacy white-only HSV gate remains available via `DIGIPATH_AUTO_CROP_ALLOW_COLOR=0`).
    - Added `_document_region_mask()` combining Otsu brightness (detects white/bright A4 sheets even when touching `y=0`, cleanly separated from the scanner's light-gray side walls by the dark tray gap) with Lab chroma (`>= 16`, merges colored borders and dark full-color sheets into one solid silhouette against neutral tray/walls) plus per-channel BGR Canny edges in `_collect_edge_maps()`.
    - Upgraded `_quad_from_contour()` to use `cv2.convexHull` fallback (bridges small edge dents/shadows) and lifted the `0.70` `minAreaRect` area cap up to `AUTO_CROP_MAX_AREA` so full-height A4 sheets (72–86% of a 16:9 frame) are not discarded in favor of smaller inner crops.
    - Upgraded `_paper_brightness_score()` to measure CIE Lab separation between both the document interior and its outer rim vs the surrounding tray (no longer rejects dark or saturated colors).
    - Added `_quad_enclosed_by()` and `_pick_outer_document_quad()` so a valid outer A4 sheet always wins over an inner printed colored-border box; added A4 (`0.707`/`1.414`) to aspect scoring; clamped `_refine_paper_corners()` search window and shift so corners never jump inward across a colored border.
  - `VinzonsDIGIPATH-Pi/test_pi_scanner.py`: added `test_full_color_a4_and_colored_border_auto_crop` verifying isoluminant full-color A4 detection, empty-tray rejection, colored-border foreground merging, and outer-sheet promotion over inner borders.
- **Data / configuration impact:** None (`VinzonsDIGIPATH-Pi/.env` untouched).
- **Backup / recovery evidence:** Local checkout only; no live Pi deployment yet.
- **Validation:** `python -B -m unittest -v VinzonsDIGIPATH-Pi\test_pi_scanner.py` passed (**14/14**, `3.43s`); real OpenCV webcam frames on the Pi were not run on Windows.
- **Publication / deployment:** Local checkout only; not yet copied to the Pi.
- **Rollback:** Revert `VinzonsDIGIPATH-Pi/pi_ws_scanner.py` and `VinzonsDIGIPATH-Pi/test_pi_scanner.py`, or set `DIGIPATH_AUTO_CROP_ALLOW_COLOR=0` in `.env` for white-only mode.
- **Outstanding / next action:** Copy updated `VinzonsDIGIPATH-Pi` to the Pi (your new USB hook now preserves `.env` automatically and restarts the scanner!) and test with a full-color A4 page + colored-border page.

## [2026-12-01] — Fix VinzonsDIGIPATH-Pi audit findings (security, WiFi portal, motors, WS, scripts)

- **Type / state:** FIX / LOCAL on `main` based on `83f951f` (uncommitted local checkout).
- **Author / time:** Antigravity; 2026-12-01 19:29 Asia/Manila
- **Request / reason:** User authorized fixing the findings from the `/ponytail-audit` + `/ponytail-review` report on `VinzonsDIGIPATH-Pi/` in Ponytail mode (smallest complete fixes).
- **Branch / revision:** `main` based on `83f951f`.
- **Changes / files:**
  - `VinzonsDIGIPATH-Pi/digipath_tb6600.py`: fixed TB6600 sink-mode `ENA` initial state (starts disabled in both source and sink modes), called `set_enabled(False)` before closing `_ena` in `close()`, and guarded `DIGIPATH_MOTOR_RAMP_START_FACTOR` float parsing.
  - `VinzonsDIGIPATH-Pi/digipath_mechanism.py`: fixed door release timer to use `self.door_release_secs` instead of `self.door_debounce_secs`; guarded `close()` with `_motion_lock` after joining both `_door_thread` and `_door_move_thread`; guarded `return_to_main()` with `_motion_lock`; replaced `_move_idle()` recursion with an iterative loop; removed unused dead helpers (`prepare_for_capture`, `go_to_capture`, `on_door_closed`, `run_post_upload_sort`, `mechanism_prepare_for_capture`, `mechanism_start_sort_async`, `_sort_thread`, `_door_was_closed`, `_on_door_closed`, `sort_max_steps`).
  - `VinzonsDIGIPATH-Pi/digipath_motor_test.py`: fixed `cw`/`ccw` vs `up`/`down` direction mapping and labels when `DIGIPATH_LIFT_DOWN_DIR_HIGH=0`, fixed interactive negative-step reversal for choices 1–4, removed dead `_parse_steps_arg`, and removed broken `lift -400` docstring example.
  - `VinzonsDIGIPATH-Pi/pi_wifi_provision.py`: restored `HEAD` XSS (`textContent`), readable `.network-item` text color, focus ring, `aria-live`, and `updateSelection`; added `html.escape(DEVICE_LABEL)` and safe DOM rendering for system status; served pre-hotspot cached WiFi list on `/api/networks` (no hotspot drop on page load) with `try/finally` under `_hotspot_lock` for `?rescan=1`; switched `POST /api/connect` to respond `200` before stopping the hotspot asynchronously and surfaced failed-connect errors in status; preserved leading/trailing spaces in passwords; parsed `nmcli -t` escaped colons; capped `_read_json()` body size; defaulted `force_hotspot_enabled()` to `False`; cached `hotspot_active()` once per status call and reduced main loop polling from `0.5s` to `2.0s`.
  - `VinzonsDIGIPATH-Pi/pi_ws_scanner.py`: serialized all `ws.send()` writes with `_ws_send_lock` via `_ws_send()`; fixed `_frame_looks_corrupt()` so white documents on dark trays are not rejected as corrupt and added sharpest-frame fallback in `read_sharpest_frame()`; removed per-frame `os.dup2` `stderr` hijack; added `X-Tunnel-Authorization` to `DEVICE_HEADERS`; guarded shared camera-light state/probe dicts/lists with `_camera_light_state_lock`; defaulted `DIGIPATH_CAMERA_LIGHT_PROBE_SECS` to `0` and omitted `cameraHw`/`cameraXu` from 5s heartbeats (`cameraHw` still sent on `device_connected`); honored `AUTO_CROP_MAX_MISSES`; removed unreachable WS text queue/idle `ws_sender_worker` thread and dead functions/constants; wrapped background HTTP status/enrich `PUT`s in `try/except` and moved unsupported-command reporting off the WS thread; precomputed `_SHADOW_LIFT_LUT`, eliminated double JPEG decode in `_prepare_vision_jpeg()`, and switched `ws_url()` to `.removesuffix("/api")`.
  - `VinzonsDIGIPATH-Pi/scripts/` & config: hardened `pi-usb-auto-update.sh` (atomic `flock`, staging copy, preserve existing `.env` and `.venv`, atomic swap, stopped executing untrusted USB scripts as `root`); fixed `pi-install-ws-service.sh` (`.venv` ownership + removed offline-blocking `ExecStartPre`); made `pi-bootstrap-ws.sh` honor `DIGIPATH_AUTO_INSTALL=0`; fixed `pi-install-wifi-provision.sh` (moved `StartLimit*` to `[Unit]`, read `$DEST/.env` first in dispatcher with default `0`, safe quoted heredoc); fixed `pi-wifi-provision.sh` (`.env` lookup priority, pre-hotspot WiFi scan cache, non-zero exit on portal failure); honored `DIGIPATH_USER` in `pi-install-usb-hook.sh`; guarded `install_and_start_systemd` and stopped systemd before `pkill` in `pi-restart-ws-scanner.sh`; restricted `chmod +x` to `*.sh` in `fix-pi-scripts.sh`; removed dead apt helpers in `pi-apt-lib.sh`; removed duplicate/unused keys in `pi_ws_scanner.env.example`; deleted `VinzonsDIGIPATH-Pi/__pycache__/`.
  - Added `VinzonsDIGIPATH-Pi/test_pi_scanner.py` (13 unit tests).
- **Data / configuration impact:** None (`VinzonsDIGIPATH-Pi/.env` left untouched; no live DB or Pi deployment changes).
- **Backup / recovery evidence:** Local checkout only; no live Pi deployment performed.
- **Validation:**
  - `python -B -m unittest -v VinzonsDIGIPATH-Pi\test_pi_scanner.py`: **13/13 passed** (`0` failed, `0` skipped, `3.48s`).
  - Python `ast.parse` across all 8 `.py` files in `VinzonsDIGIPATH-Pi/`: **8/8 valid**.
  - Simulated CLI checks: `digipath_motor_test.py --simulate --settle 0 --step-delay-us 10 lift cw 5` and `digipath_hall_test.py --simulate --once` passed.
  - Verified all 18 `.sh` scripts use LF line endings and `VinzonsDIGIPATH-Pi/__pycache__/` is removed.
  - Limits: `bash -n` could not run inside Windows sandbox (MSYS2 Git Bash blocked by sandbox `NtCreateDirectoryObject`); live Raspberry Pi hardware (GPIO/TB6600, YS-27 halls, webcam V4L2/HID, NetworkManager, systemd) was not executed on Windows.
- **Publication / deployment:** Local checkout only; no commit, push, or Pi deployment.
- **Rollback:** Revert the edited files in `VinzonsDIGIPATH-Pi/` and delete `VinzonsDIGIPATH-Pi/test_pi_scanner.py`.
- **Outstanding / next action:** Decide how to reconcile Git (`raspberry_pi/` deleted vs `VinzonsDIGIPATH-Pi/` untracked), then copy `VinzonsDIGIPATH-Pi/` to the Pi Desktop and rerun `sudo bash scripts/pi-install-all.sh` so the updated systemd units, udev/USB helpers, and NetworkManager dispatcher are installed on the Pi.

## [2026-12-01] — Audit and review of `VinzonsDIGIPATH-Pi` Raspberry Pi package

- **Type / state:** AUDIT / LOCAL on `main` based on `83f951f` (read-only code audit; no application, hardware, config, or Git branch changes).
- **Author / time:** Antigravity; 2026-12-01 19:10 Asia/Manila
- **Request / reason:** User requested `/ponytail-audit` and `/ponytail-review` on `VinzonsDIGIPATH-Pi/` (the folder copied from the Raspberry Pi).
- **Branch / revision:** `main` at `83f951f` (working tree shows `raspberry_pi/` deleted and `VinzonsDIGIPATH-Pi/` untracked; `VinzonsDIGIPATH-Pi/.env` and `__pycache__/` matched by `.gitignore`).
- **Changes / files:** Updated only `CHANGELOG.md`. Inspected all 7 Python modules (`7,700` lines), all 18 shell scripts (`1,536` lines), env templates, and README in `VinzonsDIGIPATH-Pi/`, diffed against `HEAD:raspberry_pi/`, and cross-checked backend contracts in `backend/routes/devices.js`, `backend/services/devicePresence.js`, and `backend/ws/realtimeHub.js`.
- **Data / configuration impact:** None (read-only inspection; `.env` secret values were not read or logged).
- **Backup / recovery evidence:** Not applicable (no code or data modified).
- **Validation:** Read-only static audit, `ast.parse` syntax check on all 7 Python files (`7/7` valid), repo-wide grep for unused symbols, and `git check-ignore -v VinzonsDIGIPATH-Pi/.env` (confirmed ignored by `*.env`). Live Raspberry Pi hardware, GPIO/TB6600, YS-27 halls, webcam, and NetworkManager runtime were not executed on Windows.
- **Publication / deployment:** None.
- **Rollback:** Remove this changelog entry to reverse.
- **Outstanding / next action:** Await user decision on which numbered findings to fix first (especially USB root auto-exec/wipe, WiFi captive portal self-disconnect & reverted XSS/invisible-button regressions, systemd `.venv` ownership/offline boot block, unsynchronized TLS `ws.send()`, ignored `DIGIPATH_DOOR_RELEASE_SECS`, and `raspberry_pi/` vs `VinzonsDIGIPATH-Pi/` reconciliation).

## [2026-12-01] - Fix SMS framework delays, outbox consistency, and frontend validation

- **Type / state:** FIX / LOCAL on `main` based on `c0e7fb9` (uncommitted).
- **Author / time:** Antigravity; 2026-12-01 Asia/Manila
- **Request / reason:** Implement Batches A–C of the approved SMS framework audit & improvement plan to eliminate avoidable dispatch/status delays, double registration SMSes, and frontend validation/UI gaps while preserving all anti-duplicate safety invariants.
- **Branch / revision:** `main` based on `c0e7fb9` (local checkout only).
- **Changes / files:**
  - **Backend SMS queue & dispatch:**
    - `backend/utils/sms.js`: Added `document_completed` and `document_returned_to_sender` aliases; skipped `afterCreate` SMS for `Pending Review` `hardware_scan` drafts; resolved `timeline[0].action` via aliases/labels; added `options.skipSms` check; narrowed cancel-on-edit guard to `eligibleRecipient(previousDoc) !== recipient` so contact reformatting does not cancel queued SMSes; wired post-commit `onQueued()` wake hook via `options.transaction.afterCommit`.
    - `backend/utils/documentHandoffs.js`, `backend/routes/documents.js`: Passed `skipSms: true` only on the 4 same-transaction auto-handoffs (`POST /scanner`, `POST /:id/register-scan`, `POST /`, `POST /:id/resubmit`) so registration/resubmission emits one SMS instead of two back-to-back texts while manual sends still emit `document_routed`; removed stale comment in `routes/documents.js`.
    - `backend/services/httpSms.js`: Fixed keep-alive socket reuse (`if (!completed) controller.abort()` in `finally`); added `verifyPhone(config)` with 60 s TTL cache keyed by `(apiKey, from, sim, minIntervalMs)` (invalidated on any `send()`/`verifyPhone()` error) and tagged preflight failures with `preflight: true`.
    - `backend/services/smsOutbox.js`: Added `wake(delayMs = 0)` + `dispatchPending` re-entry + `requeue()` immediate wake; skipped `Cancelled`/`Expired` head rows in `dispatchTick()` (loop up to 10); cleared `lastAttemptAt` only on `preflight: true` failures so preflight failures never stall subsequent queued rows while provider `429`/`4xx` failures still enforce `minIntervalMs` pacing; switched status polling to progressive backoff (`5 s` < 1 m, `15 s` < 5 m, `60 s` >= 5 m; `Unknown` `60 s`) on a `2500 ms` poll tick with `Promise.allSettled` batching (`limit: 5`); suppressed redundant `changed()` broadcasts on unchanged polls; added non-blocking `verifyPhone` warm-up in `start()` and `retryAfterAt` in `serializeSms`.
    - `backend/models/index.js`, `backend/routes/sms.js`, `backend/server.js`: Added `['status', 'sequence']` index on `SmsNotificationModel`; wired `onQueued: () => smsService?.wake?.()`; aligned `routes/sms.js` Office scoping with `getScopedDocumentReadQuery` and sort order to `[['sequence', 'DESC']]`; added `SIGINT`/`SIGTERM` graceful shutdown calling `smsService.stop()`.
  - **Frontend SMS validation & outbox UX:**
    - `dashboard/src/utils/smsValidation.js`, `dashboard/src/utils/smsValidation.test.js`: Added shared `validateSmsContact`, `isDocumentSmsEnabled`, and `getEditNotifySenderDefault` helpers with unit tests.
    - `dashboard/src/components/RegistrationFields.jsx`: Added `autoComplete="tel"`, `inputMode="tel"`, persistent format hint (`09XXXXXXXXX or +639XXXXXXXXX`), and `onContactBlur`.
    - `dashboard/src/pages/DocumentList.jsx`: Used `getEditNotifySenderDefault` on Edit open and set `senderNotificationConsent: true` on SMS re-enable; added blur/submit PH mobile validation; passed `{ inlineError: true }` on Edit submit to eliminate triple error banners; used `isDocumentSmsEnabled` in Details; eliminated outbox refresh flicker (`smsLoadedDocRef`); preserved server `sequence DESC` order; added optimistic requeue UI update, `Sent:` timestamp, and live cooldown hint with single `setTimeout` refresh on earliest `retryAfterAt`.
    - `dashboard/src/pages/ReceptionistDashboard.jsx`, `dashboard/src/components/Scanner.jsx`, `dashboard/src/App.jsx`: Added `senderContact` blur/submit validation in Intake and Scanner Step 2, `{ inlineError: true }` support in `handleEditDocument`, and an `SMS Updates` row on Scanner Step 3 Review Summary.
  - **Regression tests:** `backend/test/httpSms.test.js`, `backend/test/smsOutbox.integration.test.js`, `dashboard/src/utils/documentSend.test.js`, `dashboard/src/utils/smsValidation.test.js`.
- **Data / configuration impact:** None (additive index definition in Sequelize model metadata only; no live DB mutations, no `.env` changes, no live SMS sends).
- **Backup / recovery evidence:** Not applicable (no live DB or config changes).
- **Validation:**
  - Full backend suite on disposable PostgreSQL 18 cluster (`node --test backend/test/*.test.js` with `WORKFLOW_TEST_DATABASE_URL`): **`154/154` passed**, `0` failed, `0` skipped (`6.61 s`, temp cluster stopped and removed).
  - Dashboard unit/integration tests (`npm --prefix dashboard test`): **`148/148` passed**, `0` failed.
  - Dashboard production build (`npm --prefix dashboard run build`): passed (`2.42 s`).
  - `git diff --check`: exited `0`.
  - Independent adversarial review checked all changed backend and frontend files; 1 backend pacing defect (`POST /messages/send` `429`/`4xx` bypass) was caught, fixed, and covered by regression test.
  - **Live manual verification (user-confirmed):** User ran the live end-to-end walkthrough on the restarted local system and confirmed expected behavior (instant dispatch, single registration SMS, status updates, validation, Edit/Office flows).
  - Limits: Changes remain uncommitted in the local checkout (`main`); not pushed or deployed to remote targets.
- **Publication / deployment:** Local checkout only; no commit, push, or deployment performed.
- **Rollback:** Revert the listed backend and dashboard files together and remove `dashboard/src/utils/smsValidation.js` and `dashboard/src/utils/smsValidation.test.js`.
- **Outstanding / next action:** Restart the running backend service and reload/rebuild the deployed dashboard to activate these local fixes; on the Android httpSMS handset, disable Battery Optimization / Doze for the httpSMS app so FCM-pushed sends do not stall until the 600 s timeout.

## [2026-12-01] - SMS framework deep audit, live latency measurement, and improvement plan

- **Type / state:** AUDIT / LOCAL on `main` based on `c0e7fb9` (read-only audit; no application code, schema, config, live DB, or live SMS changes).
- **Author / time:** Antigravity; 2026-12-01 Asia/Manila
- **Request / reason:** Re-assess the full SMS framework (`ponytail-audit` + `ponytail-review`) to find every error gap and delay bottleneck and present an implementation plan.
- **Branch / revision:** `main` based on `c0e7fb9`.
- **Changes / files:** Updated only `CHANGELOG.md` and generated the read-only audit/plan artifact. Inspected `backend/utils/sms.js`, `backend/services/httpSms.js`, `backend/services/smsOutbox.js`, `backend/routes/sms.js`, `backend/routes/documents.js`, `backend/routes/devices.js`, `backend/models/index.js`, `backend/server.js`, `dashboard/src/pages/DocumentList.jsx`, `dashboard/src/pages/ReceptionistDashboard.jsx`, `dashboard/src/components/Scanner.jsx`, `dashboard/src/components/RegistrationFields.jsx`, `dashboard/src/App.jsx`, `dashboard/src/api/documentService.js`, plus read-only metadata from live `sender_sms_outbox` and httpSMS `/v1/messages/{id}`.
- **Key findings:** Identified 8 Must-fix and 4 Should-fix code issues plus an Android handset bottleneck measured live today: (1) every registration/resubmission queues 2 back-to-back SMSes (`document_received` + `document_routed`, adding 6.7 s wait and out-of-order delivery); (2) no immediate dispatch wake on commit/requeue + 1 s stalls per dead row; (3) synchronous `GET /v1/phones` + unconditional `controller.abort()` breaking keep-alive on every SMS; (4) failed preflights block subsequent valid SMSes for 6 s; (5) Edit modal shows SMS checked on disabled records and cannot restore revoked consent; (6) missing frontend PH mobile validation + triple error UI on Edit/Scanner; (7) Office `404` on legacy routed docs in SMS outbox; (8) 15–40 s status-poll lag and UI flicker; plus live httpSMS evidence that 3 SIM1 texts at 15:13 Manila expired after 600 s with `sent_at: null` because the Android handset did not complete the FCM-pushed send.
- **Data / configuration impact:** None.
- **Validation:** Read-only code inspection + read-only PostgreSQL/httpSMS timing queries (no secrets, phone numbers, or message bodies logged).
- **Publication / deployment:** None.
- **Rollback:** Remove this changelog entry to reverse.
- **Outstanding / next action:** Await user approval and answers on two policy choices (Office Requeue permission, and whether expired-unsent `sent_at: null` rows remain non-retryable) before implementing Batch A–C.

## [2026-12-01] - Enable SMS notification opt-in for Office document sends

- **Type / state:** FIX / LOCAL on `main` based on `c0e7fb9` (uncommitted).
- **Author / time:** Antigravity; 2026-12-01 Asia/Manila
- **Request / reason:** Office-created Outgoing documents showed `SMS Updates: Disabled` even when a contact number was entered because `DocumentList.jsx` defaulted `notifySender` to `false` and hid the SMS checkbox for `Office` users.
- **Branch / revision:** `main` based on `c0e7fb9` (local checkout only).
- **Changes / files:** `dashboard/src/pages/DocumentList.jsx` — changed `notifySender: !isOfficeUser` (L113) to `notifySender: true` and `showNotifySender={!isOfficeUser}` (L1587) to `showNotifySender` so Office users can opt in/out of SMS updates on both create and edit just like Admin and Receptionist.
- **Data / configuration impact:** None (existing documents can be opted in via Edit).
- **Backup / recovery evidence:** Not applicable.
- **Validation:** `npm --prefix dashboard test` passed (`143/143`), `npm --prefix dashboard run build` passed (`3.12s`), `git diff --check -- dashboard/src/pages/DocumentList.jsx` exited `0`; read-only PostgreSQL check confirmed all 3 Office Outgoing documents created earlier today had `notifySender: false, senderNotificationChannels: []` while Incoming documents had `['sms']`.
- **Publication / deployment:** Local checkout only; no commit, push, or deployment.
- **Rollback:** Revert lines 113 and 1587 in `dashboard/src/pages/DocumentList.jsx`.
- **Outstanding / next action:** Reload the dashboard so Office accounts load the updated bundle; existing Office records can enable SMS via Edit.

## [2026-12-01] - Fix httpSMS DITO SIM1 max_send_attempts policy mismatch

- **Type / state:** CONFIG / DEPLOYED (external httpSMS phone setting; no application code or database changes).
- **Author / time:** Antigravity; 2026-12-01 Asia/Manila
- **Request / reason:** Diagnose why SMS messages were failing after switching to DITO `SIM1` and fix the root cause.
- **Branch / revision:** `main` based on `c0e7fb9`.
- **Changes / files:** Updated `max_send_attempts` from `2` to `1` on the registered DITO `SIM1` phone via `PUT https://api.httpsms.com/v1/phones` while preserving `sim: "SIM1"`, `messages_per_minute: 10`, `message_expiration_seconds: 600`, and the existing FCM token. Updated only this changelog locally.
- **Data / configuration impact:** External httpSMS phone setting updated (`max_send_attempts: 2 -> 1`). Local PostgreSQL `sender_sms_outbox` rows were read-only inspected and not auto-requeued.
- **Backup / recovery evidence:** Prior setting was `max_send_attempts: 2`; revert in httpSMS Settings → Phones if needed.
- **Validation:** Read-only `sender_sms_outbox` inspection confirmed all 4 recent `SIM1` rows failed at preflight with `"Set the httpSMS phone maximum send attempts to 1 before enabling DigiPath."`. Read-only `GET /v1/phones` before and after `PUT /v1/phones` (`HTTP 200`, `"phone updated successfully"`) verified `sim: "SIM1"`, `max_send_attempts: 1`, `messages_per_minute: 10`, `message_expiration_seconds: 600`, and `sameFcm: true`. No live SMS was submitted by this fix.
- **Publication / deployment:** Applied live to the httpSMS phone profile; no backend restart, commit, or push required.
- **Rollback:** Set `max_send_attempts` back to `2` in httpSMS Settings → Phones (note DigiPath intentionally blocks sending unless it is `1`).
- **Outstanding / next action:** Click **Requeue** on a failed SMS in Document Details or register a new test document to verify live DITO `SIM1` handset delivery.

## [2026-12-01] - Update dedicated local SMS sender to DITO SIM1

- **Type / state:** CONFIG / LOCAL on `main` based on `c0e7fb9` (ignored local `backend/.env` only; no tracked application, schema, or deployment changes).
- **Author / time:** Antigravity; 2026-12-01 Asia/Manila
- **Request / reason:** Switch the dedicated httpSMS sender configuration to the user's DITO SIM on `SIM1`.
- **Branch / revision:** `main` based on `c0e7fb9`.
- **Changes / files:** Updated `HTTPSMS_FROM_NUMBER` (normalized E.164 format) and retained `HTTPSMS_SIM=SIM1` in ignored local `backend/.env` (contents omitted per privacy rule).
- **Data / configuration impact:** Ignored local `backend/.env` sender number changed; no database, schema, or tracked source changes.
- **Backup / recovery evidence:** Local `.env` edit only; restore the previous `HTTPSMS_FROM_NUMBER` in `backend/.env` and restart the backend to roll back.
- **Validation:** Verified `getSmsConfig` parses the updated `backend/.env` as enabled/ready on `SIM1` and `node --test backend/test/httpSms.test.js` passed (`10/10`). Live httpSMS `/phones` registration, backend restart, and handset SMS delivery were not run.
- **Publication / deployment:** Local ignored config only; no commit, push, or deployment.
- **Rollback:** Restore the prior `HTTPSMS_FROM_NUMBER` / `HTTPSMS_SIM` values in `backend/.env` and restart the backend.
- **Outstanding / next action:** Restart the running backend server so it loads the new `backend/.env`, and ensure the DITO number is registered under `SIM1` in httpSMS with Max Send Attempts = `1` and outgoing enabled.

## [2026-12-01] - Fix remaining Figure 5 compliance gaps and remove dead workflow code

- **Type / state:** FIX / LOCAL on `main` based on `c0e7fb9` (uncommitted).
- **Author / time:** Antigravity; 2026-12-01 Asia/Manila
- **Request / reason:** Implement the approved 8-item Figure 5 compliance fix plan and resolve all 3 edge cases surfaced by independent adversarial diff review.
- **Branch / revision:** `main` based on `c0e7fb9` (local checkout only).
- **Changes / files:**
  - `backend/routes/devices.js` — guarded `PUT /api/devices/scans/:documentId` with both an early `intakeStatus !== 'Pending Review'` check and a locked `Document.findOneAndUpdate` `validate` guard so late or racing Pi AI enrichment skips (`skipped: 'already-registered'`) without overwriting registered/in-transit/archived documents or emitting logs/invalidations.
  - `backend/routes/transmissions.js` — updated `"Route acknowledged"` notifications to point directly to `{ referenceType: 'document', referenceId: doc.id, page: 'documents' }`, targeting `{ userId: trans.sentBy }` for `Outgoing` documents (so shared-office Receptionists never receive dead links to Outgoing records) and `{ officeId: trans.fromOfficeId }` for `Incoming` documents.
  - `backend/routes/documents.js` — preserved `destinationOfficeId` (`requiredDestinationOfficeId || reviewOffice`) on shared Mayor-office resubmission (`POST /:id/resubmit`), added staff `document_scanned` Activity Logs and local-receipt notifications on non-replay `POST /:id/register-scan`, and froze `mayorRequirement` in `PUT /:id` whenever `documentTypeId` changes (including clearing to `''`/`null`) on non-`Pending Review` legacy records with `!existingDoc.mayorRequirement`.
  - `dashboard/src/utils/documentScope.js` — expanded Receptionist `Incoming` visibility to match `backend/utils/documentScope.js` (`intakeOfficeId`, `originOfficeId`, and `sendHistory.fromOfficeId`).
  - `dashboard/src/utils/documentQueue.js` — fixed Admin/Mayor next-action prompts in `getDocumentNextAction` so cleared documents awaiting destination receipt prompt `'Send document'`, legacy records missing `requiredDestinationOfficeId` prompt `'Review historical receipt'` (Admin) / `'Record an action'` (Mayor), and cleared Figure 5 records at destination prompt `'Complete processing'`; removed unreachable line 36.
  - `dashboard/src/pages/ArchiveList.jsx` & `dashboard/src/App.jsx` — disabled broken image rotation saving on archived records (`canEdit={false}` on `ScannedPreviewModal`) and removed `canEditRotation`, `handleSaveRotatedAttachment`, unused `previewDoc` state, and `onEditDocument` prop from `ArchiveList`.
  - Dead-code removal: trimmed unused pre-Figure-5 pipeline helpers (`hasUsedOfficeRouting`, `getDocumentActionLabel`, `getDocumentPipelineSteps`) from `dashboard/src/utils/documentWorkflow.js` (`-232` lines), removed unused `OTHER_OFFICE_VALUE` from `dashboard/src/pages/DocumentList.jsx`, and removed unused `getStatusAfterSend` from `backend/utils/documentRouting.js` (plus its test in `backend/test/documentRouting.test.js`). Retained `dashboard/src/components/DocumentPreviewModal.jsx` because `dashboard/test/preview-harness.jsx` still imports it.
  - Tests: added 5 PostgreSQL integration tests in `backend/test/auditRepairs.integration.test.js` and unit tests in `dashboard/src/utils/documentScope.test.js` and `dashboard/src/utils/documentQueue.test.js`.
- **Data / configuration impact:** None (no schema, live DB, or config changes).
- **Backup / recovery evidence:** Not applicable (no live DB or config changes).
- **Validation:** Full backend suite on a disposable PostgreSQL 18 cluster passed **`147/147`** (`0` failed, `0` skipped; temporary cluster stopped and removed afterward); full dashboard test suite passed **`143/143`** (`0` failed, `0` skipped); dashboard production `vite build` passed (`2.96s`); `git diff --check` exited `0`; independent adversarial diff review passed after fixing all 3 surfaced edge cases.
- **Publication / deployment:** Local checkout only; no commit, push, or deployment performed.
- **Rollback:** Revert the modified `backend/` and `dashboard/` files together to roll back cleanly.
- **Outstanding / next action:** Restart your running local backend server to load updated routes; optionally commit/push and rehearse live in the browser on the presentation installation when authorized.

## [2026-12-01] - Re-evaluation of full Figure 5 workflow compliance (`ponytail-review`)

- **Type / state:** AUDIT / LOCAL on `main` at `c0e7fb9` (read-only audit; no application code, schema, config, live DB, or deployment changes).
- **Author / time:** Antigravity; 2026-12-01 Asia/Manila
- **Request / reason:** Re-evaluate whether the system is 100% compliant with the proposed Figure 5 document flow after commits `dda4bcc`, `90169e1`, and `c0e7fb9`.
- **Branch / revision:** `main` at `c0e7fb9` (working tree had mode/line-ending status on `dashboard/src/index.css` with empty diff).
- **Changes / files:** Updated only `CHANGELOG.md`. Inspected backend workflow routes/utils (`documents.js`, `transmissions.js`, `archives.js`, `documentTypes.js`, `tracking.js`, `devices.js`, `documentRouting.js`, `documentHandoffs.js`, `archiveWorkflow.js`, `documentScope.js`, `workflowGuard.js`, `workflowOperation.js`, `sms.js`) and dashboard pages/utils (`DocumentList.jsx`, `ReceptionistDashboard.jsx`, `ArchiveList.jsx`, `DocumentTypeList.jsx`, `DashboardHome.jsx`, `Scanner.jsx`, `RegistrationFields.jsx`, `ReceptionDestination.jsx`, `LoginPage.jsx`, `App.jsx`, `documentActionRules.js`, `documentQueue.js`, `documentWorkflow.js`, `documentScope.js`, `documentSend.js`, `registrationRouting.js`, `notificationTarget.js`).
- **Key findings:** Core Figure 5 paths (registration, Direct/Approval/Signature routing, rejection/return/resubmission, completion, final-copy archiving, public tracking) pass, but 3 Must-fix and 5 Should-fix gaps remain before claiming 100% compliance: (1) late async Pi AI enrichment (`PUT /api/devices/scans/:documentId`) can overwrite already-registered/in-transit/archived documents; (2) Receptionist further-routing hides in-transit documents in `dashboard/src/utils/documentScope.js` and breaks receipt notifications (`backend/utils/documentScope.js` also omits `sendHistory.fromOfficeId` for Receptionist Outgoing sends); (3) shared-office resubmission at Mayor's Office leaves `destinationOfficeId` blank (`""`), showing `"Not recorded"` on public tracking; (4) `documentQueue.js` has unreachable `'Send document'` logic for Admin/Mayor and prompts `"Sign or acknowledge"` / `"Acknowledge document"` instead of `"Send document"` after Mayor approval/signing; (5) `ArchiveList.jsx` enables image rotation save on archived records, which always fails with HTTP `403`; (6) `POST /api/documents/:id/register-scan` omits Activity Log and local-receipt notifications; (7) `PUT /api/documents/:id` does not freeze `mayorRequirement` when an Admin/Mayor changes `documentTypeId` on a legacy `mayorRequirement: null` document; (8) ~500 lines of dead workflow/preview code remain (`DocumentPreviewModal.jsx`, `documentWorkflow.js:L30-260`, `getStatusAfterSend`, unused archive rotation handler).
- **Validation:** `npm --prefix dashboard test` passed (`141/141`); `npm --prefix dashboard run build` passed (`9.55s`); `node --test backend/test/*.test.js` passed (`60/60` non-DB unit tests, `78` PostgreSQL integration tests skipped without `WORKFLOW_TEST_DATABASE_URL`). Live PostgreSQL data, presentation deployment, physical Raspberry Pi hardware, and live httpSMS delivery were not tested.
- **Data / publication / rollback:** Read-only audit; remove this changelog entry to reverse.
- **Outstanding / next action:** Fix findings 1–3 (Must fix) and findings 4–8 (Should fix), rerun full disposable PostgreSQL + dashboard tests, and complete live browser acceptance on the presentation installation before claiming 100% Figure 5 compliance.

## [2026-12-01] - Move Receptionist office deliveries into a dedicated tab and compact urgent notice

- **Type / state:** FIX / LOCAL on `main` based on `c535765` (uncommitted).
- **Changes / files:** `dashboard/src/pages/ReceptionistDashboard.jsx` & `dashboard/src/index.css` — restored `Quick Scan Intake` and the 4 stat cards to the top of Receptionist Dashboard, moved `Office deliveries for your office ({officeDeliveries.length})` out of the vertical pill stack above the hero into a dedicated `Office Deliveries (N)` tab with a full scannable table sorted `Awaiting receipt` first, added a compact single-row notice below the hero only when deliveries are actively awaiting receipt, and placed `Corrections awaiting Reception` below the hero in a compact wrapping chip row.
- **Validation:** `node --test dashboard/src/utils/documentQueue.test.js` passed (`14/14`), dashboard production `vite build` passed, and `git diff --check` exited `0`. No backend, data, config, commit, push, or deployment changes. Revert `ReceptionistDashboard.jsx` and the appended `.receptionist-notices`/`.receptionist-delivery-banner` CSS block in `dashboard/src/index.css` to roll back.

## [2026-12-01] - Fix SMS workflow events, outbox consistency, dashboard loading, and broken SMS tests

- **Type / state:** FIX / LOCAL on `main` based on `c535765` (uncommitted).
- **Changes / files:**
  - `backend/utils/sms.js` — mapped `scanner_intake -> document_scanned`, `approve_document -> document_approved`, `document_received_local -> transmission_received`, and added fixed-ASCII label for `complete_document` so hardware-scanned registrations and Figure 5 milestones queue citizen SMS updates while internal return handoffs stay silent.
  - `backend/services/smsOutbox.js` — aligned `serializeSms().canRetry` with `requeue()` (requiring `!providerMessageId` and 60s `lastAttemptAt` cooldown) and called `changed()` when `pollTick` or `reconcile` updates rows (`affected > 0`).
  - `backend/test/smsBackendRemoval.test.js` & `backend/test/smsOutbox.integration.test.js` — added `beforeSave()`/`beforeBulkCreate()` mock hooks, seeded `'SOURCE'` and `'OTHER'` office rows, and added regression tests for scanner intake / Figure 5 SMS events, `canRetry` cooldown / `providerMessageId`, and `pollTick` expiry notification.
  - `dashboard/src/api/collectionLoader.mjs`, `dashboard/src/api/documentService.js`, `dashboard/src/components/DataSectionStatus.jsx`, `dashboard/src/App.jsx`, `dashboard/src/pages/DocumentList.jsx`, `dashboard/src/api/loading.test.mjs` — removed full-table global `senderNotifications` page downloads and replaced them with a lightweight `smsRefreshVersion` counter so only an open Document Details modal refetches `forDocument(detailDoc.id)`; kept `handleResendSenderNotification` errors inline via `{ inlineError: true }`.
  - `dashboard/src/pages/DocumentList.jsx`, `dashboard/src/components/Scanner.jsx`, `dashboard/src/pages/ReceptionistDashboard.jsx`, `dashboard/src/pages/ArchiveList.jsx` — preserved unchanged `senderNotificationChannels` on Edit so unrelated edits on legacy records never trip SMS validation or inject `'email'`, aligned Create/Scanner/Receptionist channel guards (`notifySender && trimmed contact ? ['sms'] : []`), aligned Document Details SMS-only label, removed unused `toggleSenderChannel` helpers in `DocumentList.jsx` and `Scanner.jsx`, and removed the residual empty `Email` row in `ArchiveList.jsx`.
- **Validation:** `backend/test/httpSms.test.js` + `backend/test/smsBackendRemoval.test.js` passed (`12/12`); disposable PostgreSQL 18 integration tests passed across `smsOutbox.integration.test.js` (`20/20`), `auditRepairs.integration.test.js --test-name-pattern=SMS` (`2/2`), and `directories.integration.test.js` (`6/6`) with the temporary cluster stopped and removed afterward; full dashboard test suite passed (`141/141`); dashboard production `vite build` passed (`2.16s`); `git diff --check` exited `0`.
- **Data / publication / rollback:** Local checkout only — no live SMS calls, no live `vinzons_digipath` database changes, no schema/config changes, no commit, push, or deployment. Revert the listed backend and dashboard files together to roll back. Restart your running local backend server to load the updated SMS hooks and outbox service.

## [2026-12-01] - SMS feature end-to-end audit and review

- AUDIT / LOCAL on main based on `c535765` (read-only audit; no application code, schema, config, live DB, or live SMS changes).
- Scope: End-to-end audit of the httpSMS outbox, hooks, API routes, dashboard UI, and SMS test suites (`backend/utils/sms.js`, `backend/services/httpSms.js`, `backend/services/smsOutbox.js`, `backend/routes/sms.js`, `backend/routes/documents.js`, `backend/routes/devices.js`, `dashboard/src/pages/DocumentList.jsx`, `dashboard/src/components/RegistrationFields.jsx`, `dashboard/src/components/Scanner.jsx`, `dashboard/src/pages/ReceptionistDashboard.jsx`, `dashboard/src/api/collectionLoader.mjs`, `dashboard/src/api/documentService.js`, `dashboard/src/App.jsx`).
- Key findings: (1) Hardware-scanned documents registered via `POST /api/documents/:id/register-scan` emit `scanner_intake`, which is unmapped in `backend/utils/sms.js`, so zero registration SMS is queued; (2) `DocumentList.jsx:L521` rewrites empty `senderNotificationChannels: []` to `['sms', 'email']` on Edit, breaking unrelated edits on legacy non-PH records (`400`) and displaying a non-existent `EMAIL` channel (`Scanner.jsx:L1747` also resets to `['sms', 'email']`); (3) Figure 5 workflow milestones (`approve_document`, `document_received_local`, `complete_document`) are missing from `backend/utils/sms.js` `labels`/`aliases` so opted-in citizens get no SMS for those steps; (4) 18 of 20 SMS backend tests fail (`17/18` in `smsOutbox.integration.test.js` due to unseeded `SOURCE`/`OTHER` offices after `installOfficeAssignmentLocks`, and `1/2` in `smsBackendRemoval.test.js` due to missing `beforeSave` mock); (5) `Documents` downloads the entire paginated `senderNotifications` outbox on every page open and every SMS status transition only to compute a cache-busting `smsVersion` for the detail modal; (6) `handleResendSenderNotification` in `App.jsx` lacks `{ inlineError: true }`, tripling retry errors; plus minor `canRetry` cooldown mismatch, silent `pollTick`/poll-error updates, and dead `toggleSenderChannel` helpers.
- Validation: `backend/test/httpSms.test.js` passed (`10/10`), `dashboard/src/api/smsService.test.mjs` passed (`1/1`), `backend/test/auditRepairs.integration.test.js` (`--test-name-pattern=SMS`) passed (`2/2`) on disposable PostgreSQL 18 (stopped and removed afterward); `backend/test/smsBackendRemoval.test.js` failed (`1/2`), `backend/test/smsOutbox.integration.test.js` failed (`1/18` passed, `17/18` failed). Live `backend/.env`, real httpSMS API/handset/carrier delivery, and the live `vinzons_digipath` database were not touched.
- Rollback / next action: Remove this changelog entry to reverse. Next: fix the 4 Must-fix SMS findings (and optionally the 2 Should-fix findings) once approved.

## [2026-12-01] - Skip unchanged legacy SMS validation on unrelated updates and keep Document Type errors inline

- FIX / LOCAL on main based on `c535765` (uncommitted).
- Changes: `backend/utils/sms.js` now runs the `DocumentModel` `beforeValidate` SMS phone validator only on new records (`row.isNewRecord`) or when one of `senderContact`, `notifySender`, `senderNotificationConsent`, or `senderNotificationChannels` actually changed; `backend/routes/documents.js` (`PUT /:id`) applies the same changed-field guard so editing a Document Type or updating unrelated fields on legacy documents with old non-PH contacts no longer fails with `400: SMS requires a Philippine mobile number in 09 or +639 format.` while new documents and contact edits remain validated. `dashboard/src/App.jsx` now passes `{ inlineError: true }` to `runMutation` in `handleAddDocumentType` and `handleUpdateDocumentType` so validation errors stay inside the Document Type modal instead of triggering a duplicate popup and stuck top banner. Added regression tests in `backend/test/directories.integration.test.js` and `dashboard/src/utils/directoryFormState.test.js`.
- Validation: `dashboard` `directoryFormState.test.js` passed (`7/7`), production `vite build` passed (`1.46s`), `backend` `httpSms.test.js` passed (`10/10`), `backend` `directories.integration.test.js` passed (`6/6`, including freezing active legacy documents with non-PH contacts on `PUT /types/:id`) on a disposable PostgreSQL 18 cluster (stopped and removed afterward), and `git diff --check` exited `0`. No production data, configuration, commit, push, or deployment changes. Revert `backend/utils/sms.js`, `backend/routes/documents.js`, `dashboard/src/App.jsx`, and the two test edits together to roll back. Restart your running local backend server so it loads the updated `backend/utils/sms.js`.

## [2026-12-01] - Implement Figure 5 compliance fixes and dead-code cleanup

- FIX / LOCAL on main based on `c535765` (uncommitted; SMS and hardware code/checks excluded by user instruction).
- Changes: resubmitted Figure 5 documents (`backend/utils/documentRouting.js`, `backend/routes/documents.js`) now retain `intakeStatus: 'Approved'` and restore `'For Signing'` for signature requirements so the Mayor performs one decision without a duplicate intake approval (legacy docs without `mayorRequirement` keep `'Pending Review'`). `PUT /api/documents/:id` now enforces holding-office custody and non-transit edits for Mayor, Receptionist, and Office (Admin bypasses). `DELETE /api/documents/:id` and `canDeleteDocument` block hard-deletion (`409`) once archived, completed, locally confirmed, destination-confirmed, or after any confirmed delivery receipt while keeping unreceived drafts deletable. `POST /:id/receive-local`, `review_historical_receipt`, and `complete_document` now log to Activity Logs; `complete_document` is idempotent via `workflowOperation`, notifies Admin/Mayor, and prompts Cancel-focused confirmation in `App.jsx`/`AppModal.jsx`. Public tracking (`backend/routes/tracking.js`) maps all 26 emitted workflow actions to clean labels while keeping private notes redacted. Dashboard (`DocumentList.jsx`, `ReceptionistDashboard.jsx`, `RegistrationFields.jsx`, `documentActionRules.js`, `documentQueue.js`, `actionToastMessages.js`, `App.jsx`) preserves `DT-INTERNAL` when Admin/Receptionist edits Office outgoing records, enables holding-Mayor attachment uploads and an `Edit / Attach file` action in Document Details, restores the missing `downloadAttachment` import, guards `Return to Sender` on confirmed return receipt with in-flight locks, surfaces inbound Outgoing deliveries on `ReceptionistDashboard`, opens all-direction filters and Incoming Mayor-requirement labels, removes Mayor's dead `add-document` route, preselects Mayor's Office in Send Document when `waitingForMayor`, and applies explicit `type="button"` / `aria-invalid` states. Removed 14 unused files (`TransmissionList.jsx`, `DocumentForm.jsx`, `DocumentWorkflowPipeline.jsx`, 11 legacy Mongoose models), unreachable `expandedRow` JSX, dead `App.jsx`/`actionToastMessages.js` handlers, and 3 unused packages (`mongoose`, `react-camera-pro`, `tesseract.js`) with synced lockfiles.
- Validation: 238/238 non-SMS/non-hardware tests passed — 136/136 dashboard unit tests (excluding `smsService.test.mjs` and `scannerContinuation.test.js`), dashboard production `vite build` (`1.49s`, zero errors), 46/46 backend non-DB unit tests (excluding `sms*`, `httpSms*`, `scannerTransport*`), 56/56 disposable PostgreSQL 18 integration tests across 5 suites (excluding 6 SMS/hardware cases; temporary cluster stopped and removed), `git diff --check` clean, and independent adversarial diff review passed after resolving all 5 findings.
- Data / deployment / rollback: local checkout only — no production data, schema, configuration, commit, push, SMS, hardware, or deployment changes. Roll back by reverting the backend and dashboard changes together (keep lockfiles aligned with `package.json`). Outstanding: live browser rehearsal on the presentation installation and any separate commit/push/deployment authorization; SMS and physical scanner checks remain outside this batch.

## [2026-12-01] - Full Figure 5 compliance audit and latest-change review

- AUDIT / LOCAL on main at `c535765`. Checked full repository and recent commits (`c535765`, `86057d1`) against Figure 5. Core happy paths match the chart, but the system is not yet 100% compliant: resubmission forces a duplicate Mayor approval and drops `For Signing` on Incoming signature docs; editing Office `DT-INTERNAL` records as Admin/Receptionist breaks on a blank required type; Mayor cannot attach signed scans and rejected-document detail views lack upload controls; `ReceptionistDashboard` exposes Return to Sender before return receipt; Admin Delete wipes archived records and confirmed receipts; and public tracking mislabels 7 of 10 workflow actions as `"Document update"`. Also flagged missing Activity Logs/archive alerts on completion, a failing unit test in `smsBackendRemoval.test.js`, cross-direction UI filters, and ~1,540 lines / 3 unused packages of dead code.
- Validation: source inspection of backend workflow routes/utils/models and dashboard pages/utils; `dashboard` tests passed (131/131); `backend` non-DB unit tests ran 58 passed, 1 failed (`test/smsBackendRemoval.test.js` missing `beforeSave` mock), 72 PostgreSQL integration tests skipped (no `WORKFLOW_TEST_DATABASE_URL`). Live installation, live PostgreSQL data, physical scanner hardware, and SMS provider were not tested.
- This audit changed only this log; no application code, schema, configuration, commit, push, or deployment changes. Remove this entry to reverse. Next: resolve the Must-fix findings (starting with resubmission double-approval, `DT-INTERNAL` editing, Mayor attachment upload, and Receptionist premature Return to Sender) before claiming 100% Figure 5 compliance.

## [2026-11-30] - Prefill the registered forwarding destination

- FIX / LOCAL on main based on `86057d1`. The Send Document form preselects the available registered destination when it must receive the document next. Staff still confirm the send. Additional forwarding needs a destination choice after that office receives the document. Pending send recovery keeps the original selections.
- Regression reproduced the blank selection before the fix. All 131 dashboard tests and the production build passed. Edge and disposable PostgreSQL confirmed the preselected destination after approval and signature and a blank destination on a later discretionary handoff. The rehearsal completed through archive and the disposable service stopped.
- Local dashboard and test changes are uncommitted. No production data, configuration, backend, or deployment changes. To roll back, revert the dashboard change and its test together. The defense installation needs the updated dashboard before checking the new behavior there.

## [2026-11-30] - Fix Office send validation for hidden document type

- FIX / LOCAL on main based on `b4206b4`. The Office form treated the missing document type as a request to specify an Other type. The form now uses the same condition for showing and validating that field. Office sends use the existing internal type, and external staff who choose Others still supply a description.
- Reproduced the exact form error in Edge before the fix. After the fix, all three Engineering-to-Human Resources submissions saved with fictional attachments. Approval and signature routed to Mayor first, and direct delivery went to Human Resources. An external Others registration still required and saved its description. Disposable PostgreSQL stopped after verification. All 130 dashboard tests and the production build passed.
- The dashboard and regression test are local and uncommitted. No production data, configuration, deployment, or push changes. Revert this dashboard change and its test together if rolling back. The defense installation needs the updated frontend before staff retry the Office send.

## [2026-11-30] - Close remaining Figure 5 workflow gaps

- FIX / LOCAL on main based on `95c0f0a`. Office staff can choose a Mayor requirement independently of the receiving office. Registration and document details display the same requirements. Receptionist visibility now includes outgoing documents addressed to or held by the account's office. Completion and archive share a receipt guard for historical records with no recorded destination. An Admin records the evidence for a confirmed primary receipt or documents actual local receipt at their own office where the office history supports it.
- Validation passed with 103 selected backend tests on disposable PostgreSQL, 134 focused backend and dashboard tests, the dashboard build, and `git diff --check`. Added integration cases for Office-to-Mayor-to-Reception, local historical review and concurrent retries, and historical primary receipt through final-copy archive. The disposable service stopped.
- Application and test changes are local and uncommitted. No production data, schema, configuration, push or deployment changes. Revert the dashboard and API changes together if rolling back source. Finish the [role-based acceptance checks](docs/FIGURE_5_CONFORMANCE_AND_UI_PLAN_2026-11-30.md) on the presentation installation. Keep ambiguous records open for evidence and confirm the municipality's archive deletion policy. SMS and hardware were outside this check.

## [2026-11-30] - Reassess Figure 5 conformance on main

- AUDIT / LOCAL on main at `95c0f0a`. Full Figure 5 conformance remains open. Office registration drops a requested Mayor signature when another office is the destination. Receptionists cannot open outgoing documents addressed to their office. Older records with missing destination evidence can either close without receipt or remain blocked from closure with no staff review action. The Office detail view also labels approval-only requests as informational.
- Two agents reviewed the connected staff and API paths. All 51 focused tests passed. Five synthetic PostgreSQL and HTTP probes confirmed the outgoing routing and Reception visibility gaps, both historical receipt cases, and Admin Delete removing the archive record and linked receipts. The disposable database service stopped. Earlier browser and broader regression results remain in the [Figure 5 verification record](docs/FIGURE_5_CONFORMANCE_AND_UI_PLAN_2026-11-30.md).
- This review changed only this log. No commit, push, production data or deployment changes. Remove this entry to reverse the documentation change. Address outgoing Mayor routing, Reception visibility and historical receipt review, then rehearse them on the presentation installation. Confirm the intended archival deletion policy before sign-off. The presentation installation, live historical records, SMS and physical hardware were outside this review.

## [2026-11-30] - Implement approved Figure 5 conformance plan

- FIX / LOCAL on main at a91900a. New registrations record a stable destination and separate Direct, Approval required and Signature required rules. Confirmed receipts govern custody and return handling. Shared-office receipt uses the same confirmation without a self-transfer. Archive records the selected final attachment and preserves it after restore. Registration entry points now share the same fields and preserve drafts on failure. Updated the figure notes and [verification record](docs/FIGURE_5_CONFORMANCE_AND_UI_PLAN_2026-11-30.md).
- Validation passed on synthetic records: 100 selected backend tests on disposable PostgreSQL 18, 125 dashboard tests, production build, two runs of the additive schema upgrade on a populated disposable database, and the Edge rehearsal. The browser covered direct, approval-only and rejection/signature paths through archive, same-office receipt, two Reception entry points and failure recovery. Disposable services stopped. The software scanner endpoint and location event were tested with fictional data. No physical hardware or SMS test.
- No production data, configuration, commit, push or deployment changes. Additive schema changes are present in source only. Keep audit events and final-file references intact during rollback. Use a compatible frontend/backend pair and verify backup/restore before a later authorized release. Confirm legacy document type classifications and accept the approved Figure 5 wording with staff on the presentation installation before claiming full live conformance.

## [2026-11-30] - Propose Figure 5 conformance and shared staff forms

- DOCS / LOCAL on main at a91900a. The [implementation and acceptance plan](docs/FIGURE_5_CONFORMANCE_AND_UI_PLAN_2026-11-30.md) maps all seven findings to proposed workflow and UI changes, assigns workstreams and defines evidence for each flowchart branch. Two agents reviewed the workflow and forms. Verified plan coverage against the audit and current call sites. No implementation, test run, data change or deployment. Remove this plan and entry to reverse. Application work awaits plan approval.

## [2026-11-30] - Audit current Figure 5 conformance

- AUDIT / LOCAL on main at a91900a. [Conformance report](docs/FIGURE_5_CONFORMANCE_AUDIT_2026-11-30.md) records seven findings and maps the implemented workflow to the supplied diagram. Six targeted HTTP probes reproduced the recorded behaviors. Selected PostgreSQL backend suite passed 95 tests, dashboard suite passed 122 tests, the production build passed and both staff journeys reached archive in Edge. Disposable services stopped. SMS, hardware and live installation were outside verification.
- Application code, production data, configuration and deployment were untouched. Remove the report and this entry to reverse the document update. Next decisions are the Mayor approval modes and intentional local intake exceptions. Prioritize fixing the signature requirement and return custody.

## [2026-11-30] - Clarify Reception destination wording

- FIX / LOCAL on main at a24b8eb. Both manual Reception forms use Destination office. Direct routes no longer repeat the selected office. Mayor receipt and signature guidance appears when applicable. Six rendered-component checks, 26 focused workflow tests and the production build passed. No data or deployment changes. Revert the label and hint edits together to roll back. The running presentation build remains unverified.

## [2026-11-30] - Diagnose Reception registration with the older form

- AUDIT / LOCAL on main at a24b8eb. The screenshot matches the older Dashboard Register form, which hard-codes the Mayor destination. The current API refuses a destination equal to the user's assigned office, and historical seed data includes Receptionist accounts at the Mayor's Office. The checkout's current dashboard build contains the final-office dropdown. The active browser URL, running revisions and account assignment were not verified. All 26 focused routing and receipt tests passed. No application, data or deployment changes. Next check the version serving the browser and the assigned office if the error persists. Remove this entry to reverse the documentation change.

## [2026-11-30] - Implement Figure 5 workflow repairs

- FIX / LOCAL on main at cbe57a1. Both manual Reception forms show the final office and first stop. Corrected resubmission records a private note and creates the new review delivery atomically. The holding Office can forward a signed or acknowledged document. Documented the existing information-only Mayor behavior in the diagram notes.
- Validation included 122 selected dashboard tests, the production build, 23 disposable PostgreSQL/HTTP workflow checks and an Edge rehearsal through the actual staff controls. In the first failed-save rehearsal the script stopped at the expected error dialog. After dismissing it through the interface, the rerun verified the draft, successful retry, direct and revised branches through archive, and public privacy. The disposable database stopped.
- The changes are local and uncommitted. No live data or schema changes. Roll back corresponding dashboard and API changes together and retain recorded notes and attachments. The presentation installation remains to be verified after release. SMS and hardware were outside this check. See the [Figure 5 repair and verification record](docs/FIGURE_5_WORKFLOW_REPAIR_PLAN.md).

## [2026-11-30] - Plan Figure 5 workflow repairs

- DOCS / LOCAL on main at cbe57a1. The [workflow repair plan](docs/FIGURE_5_WORKFLOW_REPAIR_PLAN.md) covers Reception routing, correction evidence and the Mayor information-only decision, with acceptance cases and rollback. Verified the current form defaults, resubmission callers and existing action handler against the plan. No application, data, test run or publication in this planning pass. Remove this entry and the November 30 plan update to reverse. Implementation and policy choice pending.

## [2026-11-30] - Review Figure 5 document flow

- AUDIT / LOCAL on main at cbe57a1. Traced manual intake, Mayor decisions, correction, handoffs, completion and archiving against Figure 5. The Reception registration form always selects Mayor; corrected resubmission does not require evidence of revision; information-only Mayor requests may complete on receipt. Reviewed existing PostgreSQL acceptance cases and ran 26 focused workflow/receipt checks, all passed. No application, data or deployment change. Remove this entry to reverse the documentation update. Resolve whether the exceptions are intended before claiming full conformance.

## [2026-11-30] - Copy tracking numbers from document details

- FEATURE / LOCAL on main at d96be17. Both document-detail headers now offer a tracking-number copy button with hover/focus styling, inline success or failure feedback and a selection-based fallback for HTTP LAN access. Production build passed. Synthetic Edge preview verified hover, click, keyboard, exact copied value, denial and fallback using a simulated clipboard. Actual system clipboard and deployed site unverified. No data changes, commit, push or deployment. Roll back the two header integrations, TrackingNumberCopy.jsx and its CSS together.

## [2026-11-28] - Execute approved local defense repairs

- FIX / LOCAL, completed November 30 on main at eda1609. Implemented the ten findings in the [defense repair plan and verification record](docs/FINAL_DEFENSE_REPAIR_PLAN_2026-11-28.md). Changes cover motor command confirmation (source review only), public tracking, persisted per-login sessions, directory transactions and references, notification concurrency, stable collection reads and Word query volume. Final review corrected secondary-date ordering and database ID ties.
- Validation: selected backend 88 passed; focused directory, session, data and realtime checks also passed. Dashboard 122 passed and production build succeeded. Five startup checks passed in isolation after a combined-run readiness timeout. Edge rehearsal passed against fictional data. Temporary cluster stopped. SMS and hardware tests excluded.
- No live configuration, data or deployment change. No commit or push. No production backup was needed or taken. Roll back matching source batches together; retain public redaction and invalidate old credentials before reverting session enforcement. Any release still requires an explicit decision and verification on the presentation installation.

## [2026-11-28] - Narrow defense rehearsal to software

- DOCS / LOCAL on main at eda1609. Revised the defense repair plan to exclude SMS work and all simulated and physical hardware tests. Motor-command repair remains proposed with source review only. Checked the revised schedule and acceptance criteria. No implementation, tests, publication, deployment or data changes. Restore the prior plan wording to reverse this documentation update. Local implementation awaits approval.

## [2026-11-28] - Proposed defense repair plan

- DOCS / LOCAL on main at eda1609. [Repair plan](docs/FINAL_DEFENSE_REPAIR_PLAN_2026-11-28.md) maps all ten audit findings to owners, dependencies, acceptance tests and recovery steps. Three agents performed read-only planning reviews. Application work is PLANNED and awaits user approval. No implementation, test run, data/configuration change, publication or deployment. Roll back by removing this plan and entry.

## [2026-11-28] - Final defense system audit

- AUDIT / LOCAL on main at eda1609. [Detailed report](docs/FINAL_DEFENSE_SYSTEM_AUDIT_2026-11-28.md) records ten source findings, recommended fixes and a December 2 rehearsal. Dashboard 123/123, backend 113/113 on a disposable PostgreSQL cluster, startup and packaging 8/8 on rerun, and dashboard production build passed. Temporary cluster stopped. No application, municipal data, configuration, branch, commit, push or deployment change. For rollback remove the audit document and this entry. Findings are open; physical, browser, handset and deployment acceptance remain pending.

## [2026-11-27] - Mark urgent documents beside the subject

- FIX / LOCAL on main at 508d4cb. DocumentList.jsx and index.css place a red exclamation mark labeled Urgent before the subject, with the same space reserved on ordinary rows. Tracking numbers align under subjects. All 123 dashboard tests and the production build passed. Browser verification pending. No deployment or data change. Revert the document cell markup and corresponding grid styles together for rollback.

## [2026-11-27] - Align urgent tags across document rows

- FIX / LOCAL on main at d9a28e9. Changed the shared document heading to a two-column grid. Subjects wrap in the first column and Urgent tags align to the right edge in the second. Dashboard production build passed. Browser verification pending. No deployment or data changes. Restore the previous flex heading rule to roll back.

## [2026-11-27] - Adjust document registration spacing

- FIX / LOCAL on main at d776fa6. Updated DocumentList.jsx and index.css to give routing its own row, place the destination hint and validation next to their controls, and remove stacked field margins from the shared registration grid. The Office variant uses three metadata columns on desktop and the narrow layout uses one column. All 123 dashboard tests and the production build passed. Headless Edge returned no layout measurement; visual acceptance remains pending. No commit, deployment or data change. Reverse the scoped registration markup and styles together to roll back.

## [2026-11-27] - Refine document row priority layout

- FIX / LOCAL on main at 50f541c. Updated DocumentList.jsx and index.css so urgent priority sits beside the subject, with tracking beneath. The shared component covers all four staff roles. All 123 dashboard tests and the production build passed. Local only. Browser retest pending. Reverse the row markup and document-row styles together to roll back.

## [2026-11-27] - Implement manual audit repairs

- FIX / LOCAL on main at 8551223. Implemented the five manual audit repairs. Office sends to the Mayor record information or signature intent. Both routing endpoints and completion enforce a requested signature. Staff dashboards open the full record directly. Reapplied centered header styling from HEAD, removed the Mayor’s standalone archive shortcut, retained record-based filing, and aligned the Office receipt controls.
- Validation: 113 backend tests passed on a disposable PostgreSQL cluster, including information and signature journeys; cluster stopped. All 123 dashboard tests and the production build passed. Local additive schema change only. No live data migration, commit, push or deployment. For rollback, revert the feature changes together and preserve any recorded intent if already in use. Outstanding: role-by-role browser and staff acceptance before release.

## [2026-11-27] - Align dashboard header actions

- FIX / LOCAL on main at 2365ba9. Centered header actions in ReceptionistDashboard and the shared DashboardHome. Removed the Receptionist offset and preserved narrow-screen stacking. Logged item 3 in the manual audit note.
- All 123 dashboard tests and the production build passed. Browser retest pending for each account role. No data or configuration impact. No commit, push or deployment. Revert the two header class changes and their CSS rules together for recovery.

## [2026-11-27] - Start the manual audit fix log

- DOCS / LOCAL on main. Logged the screenshot-reported dashboard preview duplication across account roles, with direct record opening and role-specific retests as acceptance criteria. Implementation pending.

- DOCS / LOCAL on main. Added the [manual audit fix log](docs/MANUAL_AUDIT_FIX_LOG.md) with the Engineering-to-Mayor requested-action gap and a proposed retest. Source finding recorded; manual reproduction and implementation pending. Documentation only. Remove the note and this entry to revert.

## [2026-11-27] - Enforce the registered receiving office

- FIX / LOCAL on main at 3a84862. Planned and implemented the first Figure 5 receipt check. New registrations retain the receiving office across handoffs. Primary receipt and promotion of an already received copy record fulfillment. Resubmission resets fulfillment. Completion and new archive creation check it; Documents, archive selection and the action queue reflect the restriction. Historical multi-stop plans without a saved destination require review.
- Validation: 111 backend tests passed with isolated PostgreSQL/HTTP and zero skips, including early completion refusal and onward receipt for Office, Receptionist and scanner registration. The subsequently added copy-versus-primary regression passed in a separate 18-test routing run. All 123 dashboard tests and the production build passed. Disposable database stopped. No production data, service or configuration touched; additive model migration exists locally only. No commit, push, deployment or live browser/staff acceptance. Roll back the local first-batch code and tests together; after any future rollout preserve receipt evidence and restrict closure while reconciling. Outstanding: legacy review procedure and remaining Mayor, forwarding, revision and final-copy batches.

## [2026-11-27] - Plan Figure 5 workflow repairs

- DOCS / LOCAL. Added [the repair plan](docs/FIGURE_5_WORKFLOW_REPAIR_PLAN.md) against main at 3a84862. Mapped seven findings to five implementation batches, policy decisions, acceptance cases, legacy handling and recovery. Implementation is PLANNED. Reviewed coverage against the audit. No application, data, service or configuration changes, tests, commit, push or deployment. To reverse, remove the plan and this entry. Next: confirm Mayor decision types, forwarding authority and copy policy, then implement the mandatory-receipt checks with disposable fixtures.

## [2026-11-27] - Audit of Figure 5 document sending and receiving

- AUDIT / LOCAL. Reviewed the proposed flow against registration, Mayor review and revision, office handoffs, completion, and archiving on main at 3a84862. Staff can follow the proposed route. Completion can precede the planned final receipt, acknowledgement or generic signing can strand a required signature, and signed forwarding rules differ between entry points. Type edits can change the requirement on open records. Resubmission side-effect failures can misreport a committed handoff.
- Validation: 123 dashboard tests and 22 targeted backend routing, scope and storage tests passed. Inspected PostgreSQL/HTTP test scenarios without running them. Source review only for the reported deviations. No live records, services, hardware, configuration or application code changed. This entry is local, uncommitted and undeployed. To reverse the documentation change, remove this entry.
- Next: agree which planned stops are mandatory and who may forward signed records, then test early completion, approval-only decisions, signed onward routing, and return/resubmission in a disposable database.

## [2026-11-24] - Extend skeleton feedback across pages and roles

- FIX / LOCAL. Planned on main at d33ae36 on top of the existing loading changes. LoadingSkeleton now serves the shared staff section indicator, lazy page fallback, blocked collection views, report results, initial activity results and public tracking lookup. Background collection refreshes use the small update indicator once data has loaded. Existing retry actions and report generation gates remain in effect.
- Validation passed for 123 dashboard tests, production build, 12 synthetic Chrome combinations (Dashboard, Documents and Reports across all four staff roles), public lookup and three report readiness states. Local evidence is in backend/pgdata/shared-loading-20261124. No production configuration, data change or publication. Revert the shared skeleton integration as a unit with its CSS to recover the previous Reports-only version. Live staff acceptance pending.

## [2026-11-24] - Simplify section loading feedback

- Design-hook follow-up. Reviewed the pre-existing Arial stack in the standalone printable claim slip. Recorded a file-scoped overused-font exception for Arial in .impeccable/config.json. The hook CLI confirmed the scope. Remove that entry to restore the warning. Local configuration only.

- FIX / LOCAL. Planned on clean main at d33ae36 to consolidate pending section notices and show a report placeholder. DataSectionStatus now announces one short update while any section loads. Each failed section retains its error and targeted Retry. ReportsPage shows a static, decorative skeleton while required data loads. The existing report readiness checks still govern generation. Styling is in dashboard/src/index.css.
- Passed 123 dashboard tests, the production build, and three synthetic Chrome states (all pending, mixed failure and loading, all ready). Verified indicator count, skeleton visibility, retry visibility and Preview availability. Evidence is local in backend/pgdata/report-loading-20261124. No data, configuration, commit, push or deployment changes. Revert the three dashboard files for rollback. Live staff acceptance pending.

## [2026-11-24] - Repair Reception dashboard clipping

- FIX / LOCAL. Planned on clean main at 442ce88 to repair tabs and clipped record details when a correction adds a fifth section. Updated the Reception-only CSS so sections and list rows size to their contents and the page scrolls when needed. Chrome checks at 1366 and 1920 px with and without a correction found 24 px below the tab buttons, all row sublines inside their records, and all three views selectable. Production build passed. Synthetic screenshots are in the ignored backend/pgdata/reception-layout-20261124 directory. No data changes or publication. Revert the Reception layout CSS diff to roll back. Live-account acceptance remains pending.

## [2026-11-23] - Restore the dashboard header and ease row density

- FIX / LOCAL. Planned from clean main at `ebf0dda` to restore the earlier staff dashboard header and ease row density while preserving the current arrangement.
- **Changes.** DashboardHome and its stylesheet again use the shared header sizing, personalized greeting, role-specific introduction and bottom-aligned actions. Each summary label sits above its count. Added spacing around queue filters, status bars, the activity view selector, transfer entries and table cells. Removed the repeated New markers and row tint that were based on workflow status. Records still show status and urgent indicators.
- **Validation.** All 123 dashboard tests and the production build passed. Synthetic Chrome checks covered busy, quiet and empty dashboards, light and dark themes, transfer switching and opening records. Busy vertical scroll measured 185 CSS px at 1366 × 768 and 231 at 1280 × 720. Quiet and empty cases fit at 1366 × 768. Long-record checks passed at actual 100% and 80% zoom, with no horizontal overflow. Local evidence is in `backend/pgdata/dashboard-comfort-20261123/`.
- **Publication and recovery.** Local on main. No commit, push, deployment, data or configuration change. Revert this batch's DashboardHome and dashboard CSS edits to restore the prior compact version. Physical laptop acceptance is pending.

## [2026-11-23] - Compact the staff dashboard for laptop use

- FIX / LOCAL. Planned from clean main at `d945f69` to measure the existing page at laptop sizes, bring counts forward, shorten the queue and combine the lower panels.
- **Implementation.** In `dashboard/src/pages/DashboardHome.jsx` and `dashboard/src/index.css`, the shared staff dashboard opens with a compact header and four linked counts. It previews the first four actionable records alongside status totals, with View all opening the role-scoped queue. A single lower panel switches between five priority-sorted documents and four recent transfers. The overview table shows tracking number, subject, priority, status and date. The full record provides additional fields. Removed the earlier busy-queue height rule.
- **Validation.** On a populated synthetic dashboard at 1366 × 768, vertical page scroll fell from 1,409 to 0 CSS px and the table began at 512 px instead of 1,447 px. At 1280 × 720, scroll fell from 1,579 to 27 px. A 1536 × 864 busy case and quiet and empty cases at 1366 × 768 fit vertically. Chromium checked light and dark layouts, switching to transfers and opening previews, and longer synthetic records at actual 100% and 80% zoom. All 123 dashboard tests and the production build passed. Results and previews are local in `backend/pgdata/dashboard-laptop-20261123/`.
- **Publication and recovery.** Local on main. No commit, push, deployment or data/configuration change. Restore the DashboardHome and dashboard stylesheet changes in this batch together to recover the prior overview. User acceptance on the physical laptop remains pending.

## [2026-11-23] - Use the space beneath the dashboard action queue

- FIX / LOCAL. Planned from clean `main` at `6584934` to adapt the Dashboard Home grid to queue volume and measure populated, sparse and empty states.
- **Implementation.** Above 1440 CSS pixels, a ready queue with eight or more actionable documents uses the height of Status overview and Recent transfers combined. Shorter queues use their content height, with transfers below in two columns. Wide status labels have more room. Changes are in `dashboard/src/pages/DashboardHome.jsx` and `dashboard/src/index.css`.
- **Validation.** Reproduced a 274 CSS pixel gap with the previous queue sizing. The repaired busy queue aligned with the bottom of Recent transfers and displayed eight complete rows, up from four, in the synthetic workload. Passed nine size/volume cases at widths 1366, 1652 and 1920, plus actual Chrome 100% and 80% zoom in the same window. Both zooms measured zero gap and no horizontal overflow. Keyboard focus reached the last preview row. All 123 dashboard tests and the production build passed. Evidence is in the ignored `backend/pgdata/dashboard-spacing-20261123/` directory.
- **Publication and recovery.** Local working tree only. No commit, push, deployment, data or configuration change. Revert the dashboard class selection and its wide-screen CSS block together to restore the previous layout. Live staff acceptance is pending.

## [2026-11-23] - Implement the desktop re-audit repairs (started 22 November)

- FIX / LOCAL. User authorized implementing the [seven-batch repair plan](docs/UI_UX_REAUDIT_AND_FIX_PLAN_2026-11-22.md) on existing `main` at `4dac99c`. Initial changes were the audit report and its changelog entry.
- Recorded before implementation. Batch 1 covers public tracking identity and scoped receipt alerts. Batch 2 covers same-intake scan replacement, device readiness and targeted cancellation. Batch 3 covers custody and recoverable action forms. Batch 4 covers Manila dates, date ranges and protected archive downloads. Batch 5 covers summaries and dependent directory counts. Batch 6 covers desktop keyboard operation, legibility, scanner feedback and Pi WiFi controls. Batch 7 covers public entry, queue layout and administrative feedback.
- **Record workflows (F01–F06).** The public tracking dialog owns its submitted number, discards superseded requests and keeps the last verified result through a temporary outage. Receipt alerts resolve the scoped delivery and document, and dismissal is account-specific. Preview, Reception and record detail share custody facts. Notes and approval actions preserve failed drafts and reconcile uncertain writes by operation ID. Physical scan retakes stage pages against one saved intake and require the original page list to match before registration. The backend locks registration and the first handoff together. Device settings require an identified device and pending cancellation addresses a specific scan.
- **Dates, archives and counts (F07–F10).** Calendar filters, defaults, export coverage and log bounds use Manila days. The UI blocks reversed ranges. Archive Details uses authenticated original downloads and shows session, permission and missing-file feedback. Dashboard status totals, urgency order, archive drill-downs, transfer counts and directory loading states use the relevant data and access scope.
- **Desktop usability (F11–F17).** Updated the shell focus and skip link, named row actions, Reports category selection, metadata sizes, disabled scanner controls, heartbeat example, both Pi WiFi portal copies, public tracking entry, dashboard queue and transfer layout, scoped activity, Users search recovery and profile feedback.
- **Impact and publication.** Local source only on existing `main`. No commit, push, deployment, device installation, production data operation or schema migration. Regression fixtures use synthetic records, temporary upload storage and disposable PostgreSQL. No live accounts, physical scanner or SMS dispatch were used.
- **Validation.** All 123 dashboard and 111 backend tests passed with zero skips. The backend run included PostgreSQL-backed retakes, cancellation, scope and concurrent-action replay. The production dashboard build passed. Eighteen date and queue checks also passed under both Manila and Los Angeles time zones. Chrome rendered 18 actual-App desktop scenes and passed 12 regression groups with zero runtime exceptions. These included keyboard arrival and draft recovery, claim-slip lookup with out-of-order replies, exact archive bytes and filenames, distinct 401/403/404 recovery, profile confirmation, forced colors and a magnified desktop viewport. WiFi choice text measured 14.28:1 normally and 13.53:1 selected. Both Pi portal source copies matched byte for byte. An intermediate desktop run found deferred-route focus loss and an 11.2 px device status, both corrected before the final run. Evidence and screenshots are local in `backend/pgdata/ui-repairs-20261123/`. Original audit captures remain in their separate dated directory.
- **Recovery and outstanding acceptance.** Revert client and backend workflow, scanner and date changes together against the recorded base, preserving unrelated local edits. Restore both WiFi portal copies together. Preserve command history and stored originals when rolling back. Abandoned staged captures can occupy storage and this batch does not purge files or change historical records. No production backup or restore was performed. Staff walkthroughs, screen-reader operation and physical capture, cancellation and WiFi association remain for operator acceptance before publication.

## [2026-11-22] - Re-audit the desktop UI and plan repairs

- **Type and state** — AUDIT | DOCS / LOCAL. The user requested a frontend-design re-assessment, prioritized findings and a detailed repair plan. The initial checkout was clean on `main` at `4dac99c318ea622c63d0a277d79131a862e88d63`, tracking `origin/main`.
- **Deliverable** — [Desktop UI/UX re-audit and repair plan](docs/UI_UX_REAUDIT_AND_FIX_PLAN_2026-11-22.md). It records 8 P1, 6 P2 and 3 P3 findings and seven proposed repair batches with acceptance criteria. It covers public tracking, all four staff roles, capture, record workflows, reports, administration and the Pi setup surface. Earlier desktop fixes were checked against the current source. Mobile remains excluded and PDF-viewer changes remain deferred.
- **Validation** — All 112 dashboard tests passed with zero skips. A fresh synthetic actual-App Chromium run covered 18 page/role/theme/viewport combinations at 1366×768 and 1920×1080 and targeted interactions, with zero runtime exceptions in the final run. It reproduced mixed public tracking results, the receipt-alert destination, inconsistent custody, a disappearing pending note, placeholder device controls, count discrepancies, keyboard focus behavior and a reversed report interval. A direct filter probe confirmed the wrong day around Manila midnight. Retake, cancellation scope and managed-download consequences were traced in source. An intermediate keyboard probe used an incorrect Enter event and was corrected before the passing run. Local fixture scripts, screenshots and results are ignored under `backend/pgdata/ui-reaudit-20261122/`. Blocked external fonts used the system fallback.
- **Impact and publication** — Report and changelog only in the project change set. No application implementation, data, private configuration, hardware, SMS, branch change, commit, push or deployment. The audit did not run a production build, exercise a live staff account, generate reports or perform physical or native-print acceptance.
- **Recovery and next action** — To undo this documentation batch, remove its report and this entry while preserving other changes. No runtime backup or restore is required. Start the proposed work with public lookup identity and receipt deep links. Staff acceptance, manual assistive-technology checks and any release decision remain outstanding.

## [2026-11-22] - Desktop UI conventions, consistency and final QA

- DOCS | FIX / LOCAL on `main` at `d37da9dd68a3bc9640af68a31e2c9ab84f893604`; checkout initially clean. The prior UI batches are in this local revision; this does not establish push or deployment. User approved documenting settled conventions, fixing concrete desktop consistency/state defects and final regression checks. Mobile work is excluded and PDF-viewer work is deferred by explicit user direction.
- Intended scope (recorded before implementation): derive DESIGN.md and its Impeccable sidecar from current tokens/components and observed desktop behavior; preserve existing identity and workflow rules; review forms/tables/buttons/spacing and loading/error/empty states; fix only evidence-backed drift; run appropriate source/build and synthetic desktop keyboard/visual/state checks. No new runtime dependencies, live records/API writes, private configuration, database, physical scanner/SMS/printing, branch, commit, push or deployment work. Implementation and validation are recorded separately below.
- Implemented locally: DESIGN.md and .impeccable/design.json capture the current palette, typography, spacing, components, desktop layout, dialogs, forms, queues and state conventions. App withholds false first-load empty collections while preserving cached rows and already-mounted first-record drafts during refresh/error, including previously confirmed empty results. Reports withhold incomplete results and disable generation until their category's required sources are ready; unrelated sources do not block that category. Download-menu accessibility state matches its actual visibility. Activity logs distinguish pending/failed reads from empty/filter results. Office and document-type forms retain rejected drafts, focus inline errors, block rapid duplicate saves and prevent dismissal while saving. Shared desktop task containers expose native thin themed scrollbars; report controls and user-role badges use readable theme tokens; office metadata has a 0.75rem floor.
- Validation: all 112 dashboard tests passed with zero skips, including nine new directory-save/page-availability regressions; the suite was rerun after removing the global refresh lock, and the production build passed after the final notice-spacing change. Focused defects were reproduced before fixes. An initial misplaced JSX fragment failed the build and was corrected before the passing builds. Read-only peer review found no remaining blocker in the changed paths. Design validation passed frontmatter field/type checks, 27 stylesheet-backed colors, 25 token references, eight canonical sections, sidecar schemaVersion 2 and ten real component snippets with parsed CSS/source links. External Stitch validation/live sidecar rendering and backend tests were not run for this frontend/documentation-only batch.
- Additional scope recorded before implementation: the legacy Layout refresh flag still installed a global pointer lock and floating banner for any loading section. Actual-App capture showed its banner overlaying the sidebar/header; CSS/source review established the page-wide pointer lock. App now disables that legacy flag, keeping independent section notices/readiness guards. Native category activation with unrelated office data loading passes with pointer events enabled and no duplicate refresh banner. Desktop section notices now have themed padding/borders and align with the page margins rather than touching viewport edges.
- Browser validation: six desktop regression/visual groups passed at 1366x768 and 1920x1080, including notification geometry/native keyboard/drag, registration role/edit/failure/retry and final light/dark Reports, Users, Offices and registration renders. All 28 text-contrast samples passed at least 4.5:1 (minimum: light Reports Download 4.54:1, including hover); 36 shared-scrollbar samples passed. Eight actual-App state/recovery groups passed: initial loading/error gates for five primary collections, cached records/independent failures, loaded-empty draft retention, per-category Reports readiness and menu accessibility, activity read retry, both directory forms' duplicate/pending/dismissal/error-focus/retry behavior, and canceled confirmation. Browser runtime exceptions were empty. All data/services were synthetic and application requests were blocked; no PDF-viewer/generation/native-print interaction occurred in these browser runs. Ignored evidence is under backend/pgdata/ui-audit-20261121/final-desktop-results.json, final-desktop-shots, polish-state-results.json and polish-state-shots.
- Fixture-only failures were corrected before final passing runs: a User table class assumption, bootstrap container/heading assumptions, a quoted selector syntax error and insufficient async-render settling. Historical browser evidence was preserved. No new dependency, live record/API write, database/schema/private configuration, SMS or physical hardware change occurred; only ignored build/fixture/evidence output was refreshed. Publication: this batch remains uncommitted and unpushed; no deployment or live acceptance was performed.
- Temporary synthetic Vite/Chromium helpers were stopped; final read-only port checks found no listeners on 5191/9321 or 5192/9323. Reviewed final padded loading/error notices and retained drafts in addition to normal light/dark desktop captures; notice text measured 7.58:1 in light and 10.20:1 in dark (polish-state-final-captures.json). Whitespace checks passed.
- Recovery: reverse only this batch's App/status/page/CSS/test/documentation hunks and new DESIGN.md, .impeccable/design.json, directoryFormState.test.js and pageAvailability.test.js, retaining the prior committed UI work. No runtime backup or data restoration was required. Outstanding: staff acceptance on the running desktop system, manual assistive-technology/zoom/forced-colors checks, physical scanner/SMS and native printing remain unverified by this batch. Mobile development/testing is excluded; PDF-viewer work stays deferred. Next: staff desktop acceptance, followed by a separate publication decision.

## [2026-11-21] - UI improvement batch 3: desktop registration and header clarity

- FIX / LOCAL on `main` at `367bb1ca2e162e5efafe25f99e0965db9e354144`; preserves local/uncommitted Batches 1 and 2. Started 21 November, resumed/completed 22 November 2026 (Asia/Manila) after a usage-limit interruption. User explicitly excluded mobile platform development/testing. Scope recorded before implementation: one source-organization input, clear municipal-office/sender/destination distinctions, usable desktop registration layout, reserved desktop notification placement and report controls/metadata only where desktop evidence warranted changes. Existing workflow, keyboard behavior, optional dragging and identity retained.
- `DocumentList.jsx`: replaced the two controls bound to originOfficeOther with one Source organization (optional) field inside sender information. Edit mode disables that field and explains that the source is fixed, matching the existing immutable edit payload. Office users retain their separate assigned-office and destination controls. Consolidated desktop metadata into a full-width four-column row, with wider destination fields; retained labels/hints, validation, attachments, save gates and existing payload normalization. No registration policy or record rewrite.
- `Layout.jsx`, `index.css` and `layoutNavigation.test.js`: notification defaults resolve rem/px header units correctly (the former 7.5rem parse placed the bell at y12 instead of y54). The whole desktop header reserves room, including scanner status and pages with their own action margins. Default placement follows resizing; custom dragged positions remain clamped; reset restores the default. Nonfinite saved coordinates are rejected. A small saved-position heuristic resets the old top-right y12 corner; a deliberately dragged position in that same corner may also reset. Notification lists scroll within viewport bounds and open above a bell near the bottom edge. New form/header CSS applies above 900px; no mobile-specific implementation or browser tests were added.
- Desktop Reports review found scope, coverage, dates and filters already usable at laptop/desktop widths. Kept them visible and preserved existing filtering/export behavior; mobile-only disclosure/Apply/Clear changes were excluded. Desktop-only scope applies to the remaining UI plan unless the user changes it.
- Validation: all 103 dashboard tests passed with zero skips; production build and whitespace checks passed. Three new notification regressions failed before the fix, then passed with prior gesture/navigation coverage. Eight actual-JSX synthetic role/create/edit checks verified unique source controls, associations and edit locks. Chromium passed all five grouped desktop checks: 16 page/viewport combinations across eight scenes at 1366x768 and 1920x1080 with visible/clickable bells and no header-action/scanner-status intersection; bounded notification panels, keyboard activation, resize anchoring and bottom-edge native mouse drag; Admin/Reception create failure/retry retaining source values and payloads; Office assigned-office/destination separation; immutable source edit submission. Browser runtime exceptions were empty. Reviewed representative light/dark registration, report, scanner, Reception and notification renders; ignored evidence is under backend/pgdata/ui-audit-20261121/batch3shots and batch3-browser-results.json. Backend tests were not rerun for this frontend-only batch.
- Initial browser fixture routing stripped the Office scenario suffix, and the driver assumed the edit submit label was Save Changes (the actual control is Update); corrected these fixture errors before the final passing run. A shell quoting error prevented one driver edit, and an attempted CIM process lookup was denied; neither changed application source or services. Temporary fixture servers/browsers were stopped, with no listeners on test ports at completion. No new runtime dependency, live record/API write, database/schema/private configuration, SMS/hardware, branch, commit, push or deployment change. Ignored build/fixture evidence was refreshed; no runtime backup was required.
- Recovery: reverse only Batch 3's registration/Layout/CSS/navigation-test and documentation hunks, preserving prior batches; do not restore whole shared files blindly. No data restoration needed. Outstanding: signed-in staff acceptance, native scanner/printing and manual assistive-technology/zoom checks remain separate. Mobile development/testing is excluded by user direction. Next: desktop scanned-PDF rendering/performance (Batch 4), then settled conventions and polish. Publication requires a separate release decision.

## [2026-11-21] - UI improvement batch 2: role queues and safe handoffs

- FIX / LOCAL on `main` at `367bb1ca2e162e5efafe25f99e0965db9e354144`; Batch 1 remains local/uncommitted and is preserved. User requested continuation of the Impeccable improvement plan. Intended scope, recorded before implementation: existing role/custody/action guards for queues and matching drill-downs; separate actionable work, tracking and completed Reception work; explicit custody and optional copies; retain choices during saves/failures, prevent duplicate submits and reconcile uncertain outcomes without replay; record/tracking/claim-slip continuation and accurate guidance. Approval, receipt, completion, visibility and FIFO policies remain unchanged.
- Shared documentQueue predicates now cover Mayor processing, approval-role cross-office sending, Admin corrections, incoming receipts and eligible final-copy archive work. Dashboard cards/chips/counts use the same filters as Documents; incomplete documents/deliveries/types show loading/unavailable states rather than a false no-work claim. Reception cards open matching Manila-date/Mayor-handoff subsets; Completed is excluded from Pending workflow. Current office visibility and existing action guards remain authoritative. The new archive chip uses the theme surface token for readable dark-mode contrast.
- Send forms require an explicit custody office and show independent optional copy recipients; custody is serialized first regardless of directory or selection order. A fresh detail read establishes the history baseline before any POST. Failed preflight reads send nothing; changed custody requires review. A synchronous submission gate retains/locks choices during saving. Definitive failures preserve editable choices and focus the existing error-summary pattern. Uncertain outcomes retain an attempt in App's per-user Map across component navigation/remount; another POST stays blocked while Check send status seeks a new matching delivery group. Neither unchanged reads nor partial/conflicting histories are treated as proof. Confirmed results update open details immediately and refresh collections. Unknown attempts are not durable across reload/logout; backend idempotency/reload recovery remains a limit, recorded next to the Map.
- Ready previews and scanner registration now expose Open record through existing focused navigation; loading/error previews do not. Scanner success retains the returned server ID/tracking number, and missing save confirmation stays on Review with guidance to check All Documents. Record details expose the existing claim-slip generator, without duplicating it. Reports and Reception scan guidance match current FIFO/registration behavior. Narrow App guards prevent old-session scanner/edit callbacks from starting requests, updating another session, starting a follow-up transmission or showing stale errors after a user switch; unrelated mutation success handlers were not expanded into this audit.
- Validation: all 100 dashboard tests passed with zero skips, including 35 new queue/send/session/continuation regressions; final production build and whitespace checks passed. Focused defects were reproduced before fixes. An independent synthetic Dashboard render probe passed count/callback agreement and six loading/error combinations. Chromium passed nine grouped checks: slow/failed sends, custody-first copies, duplicate blocking, retained unknown state across close/remount, confirmed recovery without replay, existing claim-slip HTML generation (printing stubbed), exact Mayor action/new/receipt/archive drill-downs, and preview/scanner continuation. Browser runtime exceptions were empty. Reviewed 13 synthetic captures: eight dashboard/dark/Reception/detail views at 1366x768/390x844, three send states and two scanner-success views. Scanner-success captures seed the existing component's view state in an ignored fixture; they do not establish a real capture/registration/sort. Evidence remains ignored under backend/pgdata/ui-audit-20261121. Backend tests were not rerun because backend source/policy did not change.
- Initial browser driver selector/active-modal assumptions and a deferred-test barrier were corrected before final passes; stopped the two stalled test fixtures. Temporary Vite/Chromium processes were stopped and test-port listeners were absent at completion. No new runtime dependency, real API/business record, database/schema/private configuration, SMS, physical scanner command, branch, commit, push or deployment change. Ignored build and synthetic fixture/evidence output were refreshed. No runtime backup was required.
- Recovery: reverse only Batch 2 hunks and its new appNavigation/documentQueue/documentSend/scannerContinuation tests/helper, retaining Batch 1 and earlier repairs; do not restore whole shared files blindly. No data restoration needed. Outstanding: live signed-in acceptance, physical scanner/sorter/SMS, native claim-slip printing and manual assistive-technology checks; uncertainty recovery across reloads is not provided. Next: Batch 3's duplicate source-field cleanup and mobile form/filter/notification clarity. Publication still needs a separate release decision.

## [2026-11-21] - UI improvement batch 1: shared accessibility and readability

- FIX / LOCAL on `main` at `367bb1ca2e162e5efafe25f99e0965db9e354144`. User authorized starting the audited improvement plan. Planned scope, recorded before implementation: keyboard navigation/activation and record drill-downs, shared modal focus/semantics, form label/error associations, visible focus, contrast and readable type. Preserve current civic styling, roles, workflow rules, prior repairs and audit documentation. Later queue/handoff, mobile-filter, PDF and convention-documentation batches remain separate.
- Shared dialogs now have unique associated headings, top-layer-only dismissal, initial focus, Tab containment, background inert state, trigger restoration and nested/StrictMode cleanup. Migrated all ModalOverlay callers. Sidebar and record drill-down controls use native buttons. Notifications activate once through native clicks/keys while dragging/cancellation preserves activation behavior. Mobile navigation hides collapsed controls, focuses on opening and restores its trigger on Escape/close. Restricting navigation transitions to colors fixed a browser-confirmed rejection of focus while inherited visibility was still hidden.
- Associated visible field labels, help text and validation errors across registration, Reception intake, login/tracking, archive, legacy transmission, user/office/type management, device controls and profile settings. Failed custom validation focuses the summary without stealing focus from a later modal; profile session updates clear stale invalid states. Shared focus indicators, semantic light/dark text/status/priority colors, avatar/notification contrast and compact table/dashboard metadata are more readable. Root type remains 16px at narrow widths; dashboard section headings follow h1/h2 order. No runtime dependency added. Source spans dashboard components/pages, index.css, priority presentation values in data/mockData.js and the small formAccessibility utility; new regression tests and modal browser fixtures are included.
- Validation: all 65 dashboard tests passed with zero skips; final production build and whitespace checks passed. Chromium executed 26 modal lifecycle/nesting assertions plus native sidebar/notification/mobile navigation and registration-error focus checks. Thirteen synthetic scenes plus mobile registration passed visible control/button naming, description-target and duplicate-ID checks; runtime exceptions were empty. A separate native mouse drag check confirmed movement without opening, followed by successful keyboard activation. Twelve representative captures at 1366x768 and 390x844 were reviewed in light/dark variants. Final targeted detector scans: Documents 2 raw findings (previously 50), registration 3 (previously 66), Dashboard 4, dark Mayor Dashboard 4 and dark Mayor Documents 2. No low-contrast, undersized-text or skipped-heading findings remain in these scans; retained findings concern the incumbent palette/font, card nesting and one line break. Counts overlap and are not unique-defect totals. Evidence is ignored under backend/pgdata/ui-audit-20261121. Backend suites were not rerun because no backend behavior changed.
- Earlier browser attempts exposed fixture viewport/Enter-event setup errors and the real visibility-transition defect; corrected reruns passed. A screenshot attempt was not executed when automatic approval review hit its usage limit; the user-requested continuation subsequently passed approval and resumed the synthetic checks. Temporary fixture servers and isolated browsers were stopped, with no test-port listeners remaining. Application fetches were blocked/service reads stubbed. No live records, database/schema/private configuration, SMS, hardware, branch, commit, push or deployment change. Ignored dashboard build output and synthetic evidence were refreshed; no runtime backup was required.
- Recovery: reverse only this batch's dashboard source/test/fixture and documentation hunks, preserving earlier repairs and unrelated work; no data restoration needed. Outstanding: axe/pa11y and manual NVDA, real touch, 200% browser zoom, Windows forced colors and signed-in/live staff/device acceptance remain unverified. This is local source validation, not WCAG certification or deployed acceptance. Next: batch 2's role queues, safe handoffs and record continuation; publication needs a separate release decision.

## [2026-11-21] - Audit whole UI/UX structure and plan improvements

- AUDIT | DOCS / LOCAL on `main` at `367bb1ca2e162e5efafe25f99e0965db9e354144`; checkout initially clean. User requested Impeccable audit and an improvement plan, not implementation. The prior source repairs are now committed in the checkout; no current deployment is inferred from that fact.
- Independent assessments: `/root/ui_design_review` evaluated task structure and usability without detector results (23/40); `/root/ui_technical_audit` evaluated accessibility, performance, themes, responsiveness and implementation integrity (11/20). Diagnostic ratings do not establish WCAG conformance or production acceptance.
- Consolidated findings: 12 groups (7 P1, 5 P2, no established P0/P3): role queues/drill-down truth; keyboard activation/navigation; modal focus/semantics; field associations; contrast; suppressed Reception focus; default/failed-send handling; small functional type; eager scanned-PDF rendering; duplicated source-organization input; mobile filters/notification overlap; missing preview/scanner continuation and contradictory guidance. Plan prioritizes shared access/readability, truthful queues and safe handoffs, registration/mobile clarity, bounded PDF rendering, then documented conventions and final verification. No visual rebrand or workflow-policy change is proposed.
- Evidence: one source detector scan (6 raw hits) plus completed synthetic Documents (50 hits) and registration (66 hits) scans; shared/overlapping hits and contextual false positives were not counted as unique defects. Rendered and inspected representative actual components with synthetic records at 1366x768/390x844, including light/dark and role variants; 38 final captures across 19 variants remain ignored under `backend/pgdata/ui-audit-20261121`. Initial blank captures were a fixture bootstrap error and were discarded; Tailwind configuration and role/theme command quoting were corrected before final captures. The fixture blocked application fetches and stubbed service reads; no live records, SMS, scanner or backend/database operations were used. Temporary server stopped. Existing application tests were not rerun for this read-only audit; axe/pa11y, NVDA, real touch, zoom/forced-colors and physical/live acceptance remain unverified.
- Report and staged plan saved through Impeccable at `.impeccable/audit/2026-11-21T10-02-20Z__dashboard-src.md`; detector JSON and screenshots are local/ignored evidence. Only this changelog entry changes tracked project content. No application implementation, private configuration, branch, commit, push or deployment change. No runtime backup required. Rollback: remove only this audit entry and its local report if desired, preserving earlier history. Next: review the staged UI plan and authorize an implementation batch; fix P1 task/accessibility issues before broad rollout, then repeat the audit.

## [2026-11-21] - Assess audit-repair deployment readiness

- AUDIT | DOCS / LOCAL on `main` at `60cc8fd`. Rechecked Git status, whitespace, latest repair evidence and the deployment checklist. All seven repairs remain local/uncommitted, including new hook/tests/browser fixtures. The preceding 171 passing checks and build remain the validation baseline; suites were not rerun for this assessment.
- Assessment: source is ready for release preparation and controlled rollout, but production acceptance is not established. Before publication, pin the reviewed release revision, verify the intended frontend/backend targets and current recovery/configuration arrangements. After rollout, verify matching runtime revision, public API/WebSocket connectivity, signed-in registration/Mayor/receipt/tracking flows and existing scan access. Actual scanner/SMS acceptance remains distinct from synthetic results. Current production state, backups and private configuration were not inspected here; historical checklist outcomes are not treated as current evidence.
- Changelog only. No commit, push, deployment, service/configuration/data change or hardware/SMS action. Rollback: remove only this assessment entry. Next: separately authorized release preparation and rollout verification.

## [2026-11-21] - Audit repair batch 3: current document previews

- FIX / LOCAL on `main` at `60cc8fd`. Dashboard preview now stores the selected ID and uses `useDocumentPreview` to fetch current details after collection changes, document invalidation and reconnect. Obsolete requests are aborted/ignored; session/selection changes hide old data immediately. Missing/inaccessible records close the preview; temporary failures show Retry and hide obsolete details. Existing modal styling retained. Added four deferred-request lifecycle tests and a synthetic browser fixture at `dashboard/test/preview-harness.html` (`?state=loading` / `?state=error`). All 57 dashboard tests and the production build passed. Loading and error layouts were visually inspected at 1440x900 and 390x844; screenshots are ignored under `.impeccable/shots`. The sandbox browser launch and cross-sandbox connection initially failed; the approved same-context server/browser run succeeded. No live records or API were used. Rollback: reverse this batch's dashboard source/test/fixture hunks. No commit, push or deployment. Next: staff walkthrough with the matching local backend; physical/live deployment acceptance remains separate.

## [2026-11-21] - Audit repair batch 2: workflow correctness

- FIX / LOCAL on `main` at `60cc8fd`. Both registration routes send only the first planned stop and retain later stops in the existing route plan for explicit onward sends. Physical creation and Mayor-reception planning retain the original Reception intake identity; ordinary edits still cannot replace that field. Generic Signed/Acknowledged updates derive notification titles from saved status and guard post-save log/notification effects so persisted outcomes return success and broadcast invalidation. No schema or historical-record rewrite.
- Validation: all 106 backend tests passed with zero skips against a newly initialized isolated PostgreSQL 18 cluster on loopback port 55479 and a separately named disposable test database. New HTTP/database cases cover Office and Reception registration through Mayor receipt/signing/onward routing, the approval guard before signing, physical scan intake identity after receipt, unrelated-office exclusion and signing success despite synthetic notification failures. Existing direct-route, multi-recipient, atomicity and SMS adapter tests also passed; no real SMS provider was called. The first sandbox database attempt was denied loopback access; the approved outside-sandbox run exposed one missing test broadcast stub (105/106 passed), then all 106 passed after correcting that fixture. A PostgreSQL recovery delay caused by the fixture log location was avoided on the final run by logging outside its data directory. The test cluster and browser fixture server are stopped; synthetic fixture artifacts remain ignored under `backend/pgdata`.
- Final combined checks: 106 backend + 57 dashboard + 8 startup/package/Pi-preflight tests = 171 passing tests; production build and `git diff --check` passed. Existing pg driver concurrent-query deprecation warning remains outside these repairs. No live business data/configuration/service change, hardware operation, commit, push or deployment. Source/test changes remain local. No application backup was needed for source-only repairs; no restoration is claimed. Rollback: reverse only this batch's source/test hunks. Next: owner review and a separate release decision; historical intake correction, actual SMS delivery and physical scanner/sorter verification remain outstanding.

## [2026-11-21] - Audit repair batch 1: maintenance safety

- FIX / LOCAL on `main` at `60cc8fd`. Removed reset scan deletion and tracked credential export; Pi updater loads and validates private configuration while preserving credential lines. Package cleanup canonicalizes destinations, rejects roots/ancestors and links, and checks containment. Six maintenance tests and two synthetic package/Pi configuration tests passed. Fixture execution needed a process-local PowerShell execution-policy setting; Git Bash initialization failed inside the sandbox and passed on the approved outside-sandbox rerun. Tests used in-memory dependencies or temporary synthetic fixtures only. No real configuration/data/service operations, commit, push or deployment. Rollback: reverse only this batch's source/test hunks. Next: workflow repair; physical Pi acceptance remains unverified.

## [2026-11-21] - Whole-codebase standards and specification review

- **Type / state:** AUDIT | DOCS / LOCAL; review completed, application repairs not implemented.
- **Request / scope:** User requested the `code-review` skill for the whole project. Adapted its two independent review axes to the complete tracked snapshot, rather than a historical diff. Reviewed backend routes/models/services, dashboard workflows/loading, Pi sources and operational scripts against repository requirements. No issue tracker was supplied; specification evidence came from local workflow specifications, current maintenance guidance and later changelog corrections.
- **Branch / revision:** `main`, `60cc8fdaea9317e8b29495ea78b547e20382986b`, initially clean and tracking `origin/main`. No branch change.
- **Standards findings (3):** (S1, P1) `backend/scripts/wipe-workflow-data.js:75-82` validates a test database but ignores `UPLOADS_ROOT` and deletes files from the default scan directory, violating separate-storage isolation. (S2, P1) `scripts/sync-network-config.js:297-303` writes the private scanner key and an optional tunnel token into tracked `scripts/pi-update-network.sh`, violating the private-configuration rule. (S3, P2, judgment call: Primitive Obsession) `scripts/sync-pi-package.ps1:145-148` calculates file paths from an unresolved destination string; a relative destination causes allowed copied files to be deleted as strays.
- **Specification findings (4):** (R1, P1) `backend/routes/documents.js:458-465,582-588` sends the whole initial route together; a required-approval route through the Mayor to another office fails its own approval guard and rolls back registration. (R2, P2) physical creation in `backend/routes/devices.js:239-255` omits the stable intake office, while generic registration edits discard that field; Receptionist tracking then disappears after forwarding. Mayor-reception route initialization can also assign the Mayor as intake instead of the original Reception office. (R3, P2) `dashboard/src/App.jsx:414-420,1432-1434` keeps the dashboard preview's original document object after realtime collection refresh, leaving custody/status/history stale. (R4, P2) `backend/routes/documents.js:761-764` uses out-of-scope `labels[action]` after a valid generic signing/acknowledgement update is saved, causing an error before success response and invalidation.
- **Validation:** Backend suite: 52 passed, 49 opt-in PostgreSQL integration tests deliberately skipped with `WORKFLOW_TEST_DATABASE_URL` unset. Dashboard suite: 52 passed. Production dashboard build passed. Startup suite initially passed 5/6 with a loopback HTTP-fixture timeout inside the sandbox; an approved rerun outside the sandbox passed all 6. Syntax checks passed for 100 backend/script JavaScript files and AST parsing passed for all 23 tracked Python files. Synthetic VM probes using in-memory filesystem/database stubs confirmed S1/S2 and all three required-approval creation failures, with a successful direct-route control. Pure path arithmetic confirmed S3. The real frontend visibility helper confirmed R2; a handler probe confirmed R4 throws after the mocked persistence call and before invalidation. R3 was verified through state/setter/render and invalidation source tracing. No actual destructive maintenance script or application service was run.
- **Changes / data / configuration impact:** This changelog entry only; the build regenerated ignored dashboard output. No application repair, environment edit, database/storage mutation, SMS/provider request, Pi command or hardware operation. No credentials or private records were copied into the review record.
- **Publication / deployment:** Documentation remains local and uncommitted. No commit, push, deployment or live-verification claim.
- **Backup / rollback:** No runtime change or new backup required. Remove only this audit entry to reverse the documentation batch, retaining later work.
- **Outstanding / next action:** Repair the seven findings in separately logged implementation batches, starting with destructive cleanup isolation, credential export and required-approval registration. Repeat targeted synthetic checks and guarded PostgreSQL/HTTP acceptance afterward. Browser interaction, physical scanner/sorter operation, live deployment behavior and current dependency advisories were not assessed; the review is not a production acceptance result.

## [2026-11-21] - Scan Documents capture and review

- LOCAL on main at 5e1a895. Admin and Receptionist share the revised Scanner.jsx capture and review screens. Layout.jsx uses the same tab name for both. Scanner status follows the command connection. The capture panel groups page count, batch progress and the capture action. Camera light, handling instructions and motor diagnostics expand individually.
- Updated index.css with container-based layouts, visible step labels on small screens, keyboard focus and touch targets. The details screen associates form errors with their fields and gives longer batches a scrollable preview. Review and registration have distinct action labels.
- Verified all 52 dashboard tests, both scanner transport tests and the production build. Seven synthetic React render cases covered device and workflow states. Parsed the responsive CSS rules. Headless Chrome and Edge could not launch, and desktop inspection stopped because the browser URL could not be verified. Screen appearance and physical capture/sorting still need an operator check.
- Source changes only. Review the scanner tab locally before publishing. Revert this batch in Scanner.jsx, Layout.jsx and index.css to restore the previous interface.

## [2026-11-21] - Give dashboard content clearance below the header divider

- FIX / LOCAL on main at 5f2f655. Corrected the zero top padding on shared filter toolbars at desktop and mobile widths. Applied the same responsive clearance to page content and Reception's separate grid in both themes. Removed Reception's redundant hero margin.
- Verified the shared layout selectors, all 52 dashboard tests and the production build. Headless Chrome did not launch for pixel measurement, so visual verification remains open. Uncommitted and undeployed. Revert the spacing edits in dashboard/src/index.css to roll back.

## [2026-11-20] - Dashboard queues, responsive documents and archive feedback

- FEATURE / LOCAL on main at 833031c. Planned role queues, compact document list, light/dark palette and recoverable archive review.
- Implemented dashboard shortcuts with matching document filters, a Reception correction queue, a five-column document list with narrow-screen stacking and keyboard date sorting, and shared status/button colors. Both archiving entry points now open the final-copy review form, which retains the selection after a save failure.
- Validation: 52 dashboard tests passed, production build passed, four affected page components rendered with synthetic records and focused queue predicate checks passed. Browser interaction, visual fit and live archive writes remain unverified.
- No backend, schema, or live data changes. Uncommitted and undeployed. Reverse this batch's dashboard and changelog changes to roll back. Next: owner review on the 14-inch laptop in both themes.

## [2026-11-20] - Clarify the sender and receiving office document views

- **Scope and state:** FEATURE / LOCAL on main at b534142. Planned and implemented the first UI pass for sender and recipient document details.
- **Changes:** DocumentList uses DocumentHandoffSummary in the expanded row and details dialog. The summary groups recorded custody, outstanding receipts, role-specific actions and revision feedback above metadata. The Reception document list now connects the existing office-scoped receipt action. Updated dashboard styling for wrapping, revision badges and visible keyboard focus.
- **Validation:** Dashboard suite 52 passed. Production build passed. Six synthetic React render scenarios covered sender, recipient, primary receipt, copy receipt, multiple pending offices and rejection. Rendered document lists exposed the receipt button only to the destination of the sample handoff. Headless Chrome failed to open and the in-app browser timed out reaching the local fixture. Visual layout, interactive keyboard navigation and live role walkthrough remain unverified.
- **Publication and recovery:** Local dashboard source and documentation only. No backend, data, schema, commit, push or deployment change. Revert this batch's dashboard edits and its log entry to reverse. Next check is the sender/receiver walkthrough at laptop and mobile widths.

## [2026-11-20] - Review dashboard and document workflow usability

- AUDIT / LOCAL on main at b534142. Reviewed dashboard attention links, document statuses, custody explanations, table controls and archive form handling in source.
- Proposed filtered work queues, custody-specific guidance, recoverable archive forms and keyboard-accessible controls. Browser layout, contrast, assistive technology and staff task performance remain unverified.
- Documentation only. Remove this entry to reverse the audit record. No application, data, commit or deployment changes. Next action is owner review of the proposed UI priorities.

## [2026-11-20] - Implement revision, completion and archive rules

- FIX / LOCAL on main at 479a60b. Implemented the planned same-record revision and transactional Mayor handoff, holding-office completion after handoffs and clearance, and readable-copy archiving with staff confirmation. Existing signed records require explicit completion. No schema or data migration.
- Backend 52 passed, 49 skipped. Dashboard 52 passed and production build passed. Database-backed walkthrough and deployment unverified. Owner review pending; no commit, push or deployment. Reverse only this batch's hunks for local rollback, retaining prior edits.

## [2026-11-20] - Audit the Figure 5 sending and receiving workflow

- **State and scope:** AUDIT / LOCAL. Reviewed the working tree on main at 479a60b, including existing local dashboard edits. Traced registration, Mayor review, revision, office handoffs, completion and archive retrieval.
- **Findings:** Return-to-sender marks the record completed and gives it a status the resubmit route refuses. The document list disables resubmission. Signing and acknowledgment can set completion time before final routing. Archive eligibility accepts For Filing and does not explicitly require Mayor clearance, a completion timestamp, or a digital copy.
- **Validation:** 20 backend routing/scope and 11 dashboard workflow/timeline/receipt tests passed. Isolated database smoke run on the designated test target returned zero passes and 33 failures. Local PostgreSQL readiness probe received no response. Disposable cluster setup was interrupted. Database-backed acceptance, browser walkthrough, production and physical scanner/sorter remain unverified.
- **Publication and recovery:** Changelog entry only. No application fix, commit, push or deployment. Remove this entry to reverse the audit documentation. Next: validate revision and archive rules with staff and repeat synthetic acceptance on a running test database.

## [2026-11-09] - Export the pre-final defense guide as a PDF

- **Type / state:** DOCS / LOCAL on `main` at `479a60b`.
- **Result:** Created `output/pdf/Vinzons-DigiPath-Pre-Final-Defense-Guide.pdf`, a four-page A4 version of the whole-system study guide. It covers the architecture, roles, document workflow, hardware, access, reporting, test evidence and limitations.
- **Validation:** Visually checked rendered pages and confirmed all six sections and key evidence in the extracted PDF text. The guide uses existing evidence. No application tests or live acceptance checks were run.
- **Publication and recovery:** Local PDF and changelog entry. No application, data, configuration, service, commit, push or deployment changes. Removing the PDF and this entry reverses the documentation batch. The guide is ready for the group to review and share.

## [2026-11-09] — Review the complete system for pre-final defense

- **Type / state:** DOCS / LOCAL on `main` at `479a60b`.
- **Scope and result:** Prepared an in-chat study guide covering architecture, roles, registration, approval, handoffs, public tracking, archiving, hardware capture and sorting, data storage, access controls, notifications, reports and evaluation evidence. Cross-checked the explanations against current source and recorded validation.
- **Validation and impact:** Read-only source and evidence review. No new application tests, live availability checks or physical verification. Changelog entry only. No application, data, configuration, service or Git state changes, publication or deployment. No runtime rollback is needed.
- **Outstanding:** Use the approved manuscript for research objectives and measured outcomes. Verify the exact dashboard, scanner and notification behavior on the intended demo setup.

## [2026-11-09] — Prepare pre-final defense rehearsal

- **Type / state:** DOCS / LOCAL on `main` at `479a60b`.
- **Scope and evidence:** Reviewed the intake, office handoff, tracking and protected scan paths alongside the Chapter 4 workflow notes and recorded software tests. Prepared a sample defense opening, one-document demo sequence and panel practice prompts.
- **Validation and impact:** Source and existing test evidence only. The thesis manuscript, research results and live demonstration setup were outside the materials reviewed. This entry is the only repository edit for the rehearsal. No tests, device commands, data changes, commits or deployments were performed.
- **Outstanding:** Match the rehearsal to the approved objectives and measured results. Rehearse the intended demo build with a synthetic document and verify hardware separately.

## [2026-11-09] — Check conveyor and lift movement after sorting

- **Type / state** AUDIT / LOCAL documentation on `main` at `479a60b`.
- **Conveyor sequence** The default deposit runs forward for 10 seconds. A positive duration takes precedence over the step count. The controller stops sending conveyor pulses and disables the sort driver before the lift parks. It uses elapsed time or steps to finish the deposit. The dashboard marks the command complete after the lift routine returns.
- **Lift finding** In door monitor mode, the post-sort park requests layer 2 while the door is detected. Its fixed downward direction sends the lift away from layer 2 after a layer 3 deposit. A bounded position-based Hall simulation reproduced the wrong direction and failed park after the conveyor had shut off. With a travel limit of zero, this branch has no step-count cutoff.
- **Validation** Six other mocked-hardware scenarios passed for timed and fixed-step deposit, parking with the door detected or released, staying at layer 2, open-loop return, and conveyor error cleanup. The relevant laptop transfer source matched the repository after normalizing file encoding markers and line endings. Read-only local database checks found the latest layer 3 sort took about four minutes from `Executing` to `Executed`. Three device reports spanning 93 seconds showed `lift_to_layer`. A late report showed `to_capture`, and the next report showed the lift idle at layer 1 with the door released. The reports do not measure belt rotation or its duration. The Pi journal remained unavailable because the current address had no saved SSH host key.
- **Data, publication and recovery** Local changelog entry only. The checks issued no hardware commands and made no configuration, application, data, Git or deployment changes. No runtime rollback is needed.
- **Outstanding** The Pi journal or physical observation is needed to identify the exact conveyor stop and lift direction in the recorded run. The reproduced layer 3 parking issue remains open.

## [2026-11-09] — Fix clipped controls in the My Documents table

- **Type / state:** FIX / LOCAL on `main`, starting at `479a60b`.
- **Intended scope:** Reserve room for the date and row controls in the document table, contain horizontal scrolling on narrow screens, and shorten the search prompt. Verify the table with synthetic records across desktop and mobile widths. Leave the changes local for review.
- **Changes:** Replaced oversubscribed percentage columns with space for the date and action buttons. The table scrolls inside a keyboard-focusable region when the viewport is narrow. Buttons wrap within their own cell if needed. The search field has an associated label and a shorter hint. Dashboard-only changes in `dashboard/src/index.css` and `dashboard/src/pages/DocumentList.jsx`.
- **Validation:** Synthetic Chrome reproduced the overlap and clipping before the fix. Afterward, Office and Admin layouts passed geometry and button hit testing at 1881, 1440, 1024 and 390 CSS pixels. Controls were fully visible at the two wider sizes and reachable by scrolling only the table at the two narrower sizes. The mobile harness waited for resize and scroll to settle before measuring. All 52 dashboard tests and the dashboard production build passed.
- **Data / recovery / next action:** Existing workflow and storage require no migration. Revert the two dashboard source edits to restore the previous layout. Local review is next. Commit, push and deployment are pending.

## [2026-11-08] — Restore Office handoff monitoring and identity

- **Type / state:** FIX / COMMITTED in the local commit containing this entry.
- **Branch / revision:** `main`, starting at `0ee41d7`.
- **Intended scope:** Keep the originating and sending Office able to monitor documents and completed outbound handoffs, including onward forwarding. Show the assigned office name under the signed-in user's name.
- **Changes:** The dashboard keeps originated and previously sent documents in My Documents. Office Deliveries keeps the office's earlier sends and their receipt status visible. The transmission API retains completed outbound rows for Office reads and preserves the update scope. Document and attachment reads can find legacy sends by their recorded sending office. Office users can track documents in transit, with edits blocked during transit and receipt restricted to the destination. The shared sidebar uses the existing office directory and identifies loading or missing assignments.
- **Validation:** 158 tests passed, including HTTP and PostgreSQL cases for sender read access, denied mutations, and legacy document/attachment access. Tests used a disposable loopback database that was stopped and removed afterward. An initial restricted run timed out on the local readiness test and skipped database cases. The complete isolated run passed both. The dashboard production build passed. An isolated Chrome run with synthetic users verified A-to-B-to-C forwarding and refresh, independent copy receipt, sender tracking, former-copy and unrelated-office exclusions, and the office label at desktop and mobile sizes. Legacy reads were verified by HTTP and unit tests. Production records and production browser sessions were outside the test scope.
- **Data / configuration and recovery:** Uses existing routing history and transmission rows. No schema migration or live record/configuration change. Reverting the fix commit restores prior application behavior without a data restore.
- **Publication / next action:** Local `main` commit only. Review the change locally before deciding on push or deployment. Existing unrelated work remains outside this commit.

## [2026-11-08] — Locate the Hall sensor detection threshold

- **Type / state:** AUDIT | DOCS / LOCAL. Source lookup on `main`, `0ee41d7`.
- **Findings:** `raspberry_pi/digipath_hall_ys27.py` uses `DIGIPATH_HALL_FILTER_REQUIRED` for the minimum active readings and `DIGIPATH_HALL_FILTER_SAMPLES` for the total. Defaults require the first reading and at least four of five readings to be active. The YS-27 supplies a digital GPIO signal, so this filter changes how the scanner accepts detections while the magnetic switching point is determined by the hardware.
- **Validation / impact:** Traced the Pi runner, mechanism and Hall driver. Repository driver copies matched by SHA-256. Four mocked-input checks passed for the default count, initial inactive input and a lower required-count override. This lookup updated the changelog only. The running Pi configuration and physical detection range were not checked.
- **Publication / recovery / next action:** Local documentation entry. No commit, push, deployment or runtime rollback needed. Inspect the installed scanner configuration if the running filter values are needed.

## [2026-11-08] — Audit Office monitoring and signed-in identity

- **Type / state:** AUDIT | DOCS / LOCAL. Reproduced both reported behaviors with synthetic data. Application repair remains planned.
- **Branch / revision:** `main`, `0ee41d7`, tracking `origin/main`. Existing local documentation retained.
- **Document monitoring evidence:** The real send and receive transitions plus the dashboard visibility helper produced sender visibility of true before send, false in transit, and false after receipt. An intermediate sender also lost visibility on onward routing. The recipient retained visibility and an unrelated office stayed excluded. The backend document SQL includes origin and sender-history checks. The dashboard re-filters those results without those checks before passing documents to the Office pages. Outbound transmission history has a separate pending-only filter in both API and UI, so the sender loses the row when the recipient confirms receipt.
- **Identity evidence:** Rendering the actual layout with a synthetic Office account produced the user's full name with the literal `Office` underneath. The identity block renders the role and receives no office-name value from the application. The session contains an office ID and authenticated pages already load the office directory.
- **Validation / limits:** All 25 targeted existing tests passed. Synthetic transition and generated PostgreSQL predicate checks passed after correcting the harness expectation for the null/empty receipt predicate. The static React render passed after externalizing its JSX runtime. No signed-in production browser run, database query, real transaction, notification, or application change was performed.
- **Planned repair:** Restore Office sender/origin visibility in My Documents and keep authorized outbound receipt history available for monitoring. Reuse stored route data and preserve recipient, former-copy, and unrelated-office boundaries. Review document and transmission action guards independently of visibility. Resolve the assigned office name from the existing directory in the shared layout and use a clear fallback for missing assignment. Validate the full A-to-B-to-C flow, multi-recipient and older records, receipt and edit permissions, reload, and desktop/mobile identity with synthetic data before any publication decision.
- **Publication / recovery / next action:** Audit and plan recorded locally. No commit, push, deployment, or runtime rollback needed. Implement and verify locally after the user directs the next phase.

## [2026-11-08] — Trace the lift motor direction setting

- **Type / state:** DOCS / LOCAL. Source lookup on `main`, `0ee41d7`.
- **Findings:** `digipath_mechanism.py` reads `DIGIPATH_LIFT_DOWN_DIR_HIGH` and passes it to `LiftAxis`. `digipath_tb6600.py` uses that value for `step_down` and its opposite for `step_up`, then applies the driver's direction inversion setting when writing the GPIO. The motor test labels the normal forward and reverse directions CW and CCW respectively. Actual rotation depends on wiring and viewing side.
- **Validation / impact:** Traced direction selection in the scanner mechanism, driver, and motor test. Inspected the laptop transfer setting only. The installed Pi setting and physical rotation were not measured. No runtime change, hardware operation, commit, push, or deployment.
- **Outstanding / next action:** Inspect the installed Pi polarity setting if its value is needed. No runtime rollback is needed for the lookup.

## [2026-11-08] — Locate sorting and scan positioning delays

- **Type / state:** DOCS / LOCAL. Source lookup on `main`, `0ee41d7`.
- **Findings:** Dashboard registration precedes the `SORT` command. The Pi sorter uses `DIGIPATH_MOTOR_SETTLE_SECS` for the pauses around lift positioning and sorting, including two consecutive pauses before deposit. `DIGIPATH_SORT_DEPOSIT_SECS` controls how long timed deposit runs. In door monitor mode, lift positioning follows the door signal after `DIGIPATH_DOOR_DEBOUNCE_SECS`. The dashboard `SCAN` handler captures and uploads without calling the separate motor preparation routine, so that routine's `DIGIPATH_SCAN_SETTLE_SECS` is outside this path.
- **Validation / impact:** Traced the dashboard, Pi command handlers and mechanism. Laptop transfer Python sources matched repository contents after normalizing line endings. Physical Pi settings and response times were not measured. No runtime changes, hardware operations, commit, push, or deployment.
- **Outstanding / next action:** Use the matching Pi setting for the observed stage if the user elects to tune it. No runtime rollback needed for the lookup.

## [2026-11-08] — Locate the scanner motor speed setting

- **Type / state:** DOCS / LOCAL. Source lookup on `main`, `0ee41d7`.
- **Findings:** The Pi scanner runner loads its installed `.env` before starting the mechanism. `DIGIPATH_MOTOR_STEP_DELAY_US` sets the shared delay for normal lift and sort moves. The startup self-test inherits that setting unless `DIGIPATH_STARTUP_TEST_STEP_DELAY_US` overrides it.
- **Validation / impact:** Checked the runner, mechanism call sites, and configuration template. The installed speed was not inspected and no configuration, motor operation, service restart, commit, push, or deployment was performed.
- **Outstanding / next action:** The user can adjust the setting in the installed configuration and reload the scanner while the mechanism is clear. No runtime rollback is needed for the lookup.

## [2026-11-05] — Resume SMS phone-pickup diagnostics after recurrence

- **Type / state:** AUDIT | DOCS / LOCAL. Phone logs remain unavailable.
- **Request / reason:** User reports SMS is not sending again after yesterday's temporary recovery. No phone-side repair was applied in that earlier investigation.
- **Branch / revision:** `main`, `0ee41d7`; existing local documentation, including separate Pi work, retained.
- **Read-only initial evidence:** Latest registration and acknowledgement both left the backend queue in under one second and are provider-scheduled without last-attempted/sent/delivery timestamps. The unique sender registration still matches SIM2 with a push token, ten messages/minute and one provider attempt. Recent heartbeats remain present. This recurrence affects both event types; acknowledgement is not consistently immune. An older routed item's provider lookup returns 404; its cause is unconfirmed and no resend is inferred safe.
- **Intended scope:** Resume the already-authorized USB investigation with the verified portable Google tools on an isolated local port. Inspect existing httpSMS package/task/log state only if the phone is connected and authorizes debugging. Keep raw device evidence ignored/private; print redacted status only. No new SMS/retry, outstanding-message claim, forced phone job, app/data reset, provider-policy change, backend/tunnel restart, or deployment as a diagnostic action.
- **Connection prerequisite scope:** User reports USB debugging enabled and no prompt after reconnecting and trying the charge-only debugging setting. Repeated inventories show no ADB device; Windows exposes only the Honor MTP/virtual-storage interfaces without driver problem codes. No phone logs can be read yet. Prepare the official HONOR Suite connection package for review and verify its published hash/digital signature; do not install PC/phone software without the user's approval of this added prerequisite. Wireless debugging availability was asked but not established by the user's USB-setting reply.
- **Actual outcome:** The isolated USB tool started and returned zero authorized devices. The automatic approval review hit its usage limit before the HONOR Suite download could execute. No installer file was present at the November 6 follow-up. Phone inspection and package verification remain pending.
- **Validation / recovery / publication:** The November 6 check found no process running from the portable diagnostic executable. This batch changed local diagnostic files and documentation. No application repair, configuration or business-data change, SMS retry, commit, push, or deployment occurred. No application tests were needed.
- **Outstanding / next action:** Confirm whether the SMS failure is still occurring before reopening phone diagnostics. The exact cause remains unconfirmed.

## [2026-11-05] — Record user-confirmed Pi and scanner recovery

- **Type / state:** DOCS / LOCAL; user reports the Pi and scanner are now working.
- **Branch / revision:** `main`, `0ee41d7`, tracking `origin/main`; earlier local documentation retained.
- **Evidence / limits:** User explicitly confirms recovery after the repair guidance. No final helper trace, backup path, authentication journal or independent fresh heartbeat was supplied or checked in this follow-up. Do not infer the exact final corrective step or claim an agent-operated hardware test.
- **Changes / validation:** Changelog only; Git state inspected and diff whitespace checked. No application/configuration/data change, remote access, service restart or additional hardware operation by the agent. Application tests not needed for this documentation update.
- **Publication / recovery:** Local/uncommitted documentation; no commit, push or deployment. No runtime rollback needed for this follow-up; actual Pi repair backup remains unverified.
- **Outstanding / next action:** Connection troubleshooting closed on user confirmation; no further diagnostic action requested. Previously noted coordinated replacement of exposed credentials remains separate outstanding work and has not been performed.

## [2026-11-05] — Inspect key-repair service-directory refusal

- **Type / state:** AUDIT | DOCS / LOCAL; physical repair stopped before configuration changes.
- **Request / evidence:** User photo shows the key-only helper run from the Pi Desktop repair folder and its service-directory verification refusal. Source review confirms this occurs before the Python configuration updater, backup creation or service restart. The check requires an absolute non-root existing service working directory containing `pi_ws_scanner.py`; the photo does not identify which condition failed.
- **Branch / revision:** `main`, `0ee41d7`, tracking `origin/main`; existing local documentation retained.
- **Changes / validation:** Documentation only; reviewed helper checks and actual Git state. No helper modification, live Pi access, configuration edit, service operation, database write or credential disclosure. No application tests needed for this read-only investigation.
- **Publication / recovery:** Local/uncommitted, no push or deployment. No runtime rollback needed for this batch; no successful repair or connection claimed.
- **Photo follow-up:** User output confirms `LoadState=loaded`, the previously identified Desktop working directory, and an existing `pi_ws_scanner.py` in that directory. Two preliminary listing attempts used an uppercase letter in the command; the final lowercase listing succeeds. These checks establish the visible installation path but do not explain the helper's earlier rejection or prove the private configuration was repaired.
- **Outstanding / next action:** Keep the verification guard enabled. Ask the user to run the same reviewed wrapper with Bash tracing to reveal the exact directory value and failing conditional. The wrapper does not read credential contents into shell variables or command arguments; its Python invocation passes filenames. If directory validation now succeeds, this user-run repair proceeds with its intended verified backup/key update and scanner restart, which can perform normal homing. No traced execution or physical operation has been performed by the agent.

## [2026-11-04] — Prepare a key-only Pi repair to avoid manual copying errors

- **Type / state:** FIX | CONFIG / LOCAL; private key-only repair bundle prepared and checked, not applied to the physical Pi.
- **Request / reason:** After the user updates/restarts the Pi, its timestamped journal confirms the intended Desktop working directory and a non-default key, but authentication still fails. A subsequent correctly named runtime-variable fingerprint differs from the verified backend configuration. An earlier empty fingerprint was caused by a mistyped variable name and was not evidence that the scanner key was empty.
- **Branch / revision:** `main`, `0ee41d7`, aligned with `origin/main`; existing local documentation retained.
- **Intended scope:** Create an ignored private `database-export/PI-KEY-FIX` repair folder with a non-hidden key file and a helper that verifies its checksum, discovers the active scanner service directory, backs up the existing configuration, changes only the device-key setting and reloads the scanner when the user explicitly runs it on the Pi. Preserve all other settings, file ownership and motor calibration. Validate the helper against disposable synthetic configuration without running Pi services, sending credentials externally, or operating hardware. This is separate from the full scanner package and must not contain a scanner marker that triggers USB auto-update.
- **Actual preparation:** Created `apply-key-fix.sh`, `repair_key.py`, `README.txt`, a private device-key file and a checksum file under ignored `database-export/PI-KEY-FIX`. The private payload is copied locally from the existing backend configuration without printing it, and matches the previously verified transfer key. This folder has no full-scanner USB auto-update marker. The helper discovers the actual service directory, verifies the payload, prepares an exclusive verified private backup when run, preserves unrelated bytes/settings and ownership/mode, atomically updates the key assignment and then reloads only the scanner service. No motor/GPIO code is invoked by preparation; user-run service startup may perform normal homing.
- **Validation:** Nine disposable synthetic checks passed: CRLF/tuning preservation, duplicate assignments, absent key, BOM-first key, BOM-only file, lone-CR EOF, checksum mismatch refusal without mutation, invalid-key refusal and idempotent already-correct input. Checks emulate the Pi loader's effective key. Python syntax, LF formatting and actual private-payload checksum/readback checks passed. Bash `-n` passed using Git Bash outside the sandbox after the sandbox's MSYS initialization failed. Linux file-ownership preservation is implemented but not exercised on this Windows host. No test or check changed actual Pi configuration or ran its services.
- **Review-service limitation:** The earlier proposed credential-free live backend identity recheck did not execute because automatic approval review hit a usage limit; this was a review-service failure rather than an unsafe-action determination. Offline comparison continued; a later separate syntax-only check received approval. No secret was sent to the public API, and no blocked network check was rerouted through another tool.
- **Publication / recovery:** Bundle and private payload remain local/ignored; changelog is uncommitted. No application-source change, commit, push, deployment, remote login, physical edit/restart, SMS or successful-reconnection claim. An actual Pi backup is created only when the user runs the helper and is not claimed to exist yet. The helper prints its backup path for recovery; later restoration must preserve any subsequent settings. The earlier private transfer-folder backup is separate.
- **Outstanding / next action:** User must copy only the PI-KEY-FIX folder to a flash drive without the old full-scanner package, then to the Pi Desktop and explicitly run `sudo bash apply-key-fix.sh`. Confirm its output and fresh backend authentication/heartbeat afterward. Previously exposed device/provider credentials still need coordinated replacement; none is rotated by this preparation.

## [2026-11-04] — Confirm Pi authentication rejection from its journal

- **Type / state:** AUDIT | DOCS / LOCAL; user-supplied Pi journal confirms the connection failure is device authentication. Physical configuration/reload remains pending.
- **Request / reason:** User supplies Pi journal photos after reinstalling again while the dashboard remains offline.
- **Branch / revision:** `main`, `0ee41d7`, aligned with `origin/main`; earlier local work retained.
- **Evidence / interpretation:** The supplied journal shows the Pi establishes WebSocket transport to the backend, then receives `auth:error` / `Invalid device credentials`, WebSocket close code 4401, and HTTP 401 for heartbeat/frame upload. Its masked key display is consistent with the development-default key previously found in the stale transfer package. This establishes a reachable backend rejecting the credential used by the logged Pi process, rather than a failure to open the network connection. The photos omit journal timestamps, so no current-process start time is inferred. The actual service environment and reason the old key persisted are uninspected.
- **Configuration boundary:** The scanner runner loads `.env` from its script's installed root first and uses `pi_ws_scanner.env` only if `.env` is absent. Its loader exports raw assignment values, so surrounding quotes become part of a key; keep the shared-key assignment unquoted and unique. Rechecked the laptop transfer package without disclosing values: its corrected key still matches backend configuration and is no longer the development placeholder. Laptop-package correction does not establish that the active Pi configuration was updated or reloaded.
- **Editor-photo follow-up:** User subsequently shows the Pi editor with the intended variable names, backend URL ending in `/api`, and a long unquoted device-key value replacing the development placeholder. This establishes visible formatting, not a saved-file or current-process change. A local in-memory OCR comparison was attempted but unavailable; no exact screenshot-to-backend key equality is claimed. The photo includes device/provider secrets, which are not copied into this log or tool output; advise coordinated replacement of exposed credentials without performing an unapproved rotation during connection repair. Save/reload and fresh authentication remain the acceptance check.
- **User restart follow-up:** A later terminal photo shows the user entered the Desktop package, ran the backup/editor commands and issued `sudo systemctl restart digipath-ws-scanner`, returning to the prompt without a visible error. This confirms the shown command sequence, not the edited file's exact saved value or successful service authentication. Two bounded read-only local PostgreSQL checks, separated by a 15-second startup allowance, still find the latest hardware heartbeat on 2026-10-27 with no fresh signal. Request a timestamped recent journal and the service's actual `WorkingDirectory` before any further repair; do not treat the accepted restart command as a successful connection. No additional restart, device event or motor command was executed by the agent.
- **Guidance / next action:** Identify the active service folder with `systemctl show digipath-ws-scanner -p WorkingDirectory --value`, preserve its existing `.env`, update only its device-key assignment from the already verified private backend/transfer configuration, then have the user restart the scanner service and confirm fresh successful authentication/heartbeat. Preserve every motor/calibration setting. Normal startup can perform configured homing. No additional program reinstall is required to correct this credential mismatch.
- **Validation / impact:** Source/configuration comparison and user-supplied journal review only; no new live credential probe, application change, database write, remote login, Pi edit, service restart, motor action or SMS. No tests necessary for the documentation-only follow-up. No credentials, raw environment data or private journal payloads recorded.
- **Publication / recovery:** Documentation remains local/uncommitted, with no deployment or successful-reconnection claim. No runtime rollback needed for this batch; the earlier private transfer-key backup remains separate and ignored. Actual Pi key correction and post-restart acceptance remain outstanding.

## [2026-11-04] — Prepare matching scanner key for the next Pi reinstall

- **Type / state:** CONFIG / LOCAL; transfer-package key corrected and accepted by the running backend through loopback. Physical Pi installation/reconnection remains pending.
- **Request / reason:** After the copied package's old key returned HTTP 401 and the backend key returned HTTP 200 through loopback, user chooses to reinstall the Pi package again.
- **Branch / revision:** `main`, `0ee41d7`, aligned with `origin/main`; earlier local documentation retained.
- **Intended scope:** Back up `D:\VinzonsDIGIPATH-Pi\.env` under ignored diagnostic storage, then replace only its development-default `DIGIPATH_DEVICE_API_KEY` with the existing verified backend key. Keep the package's other settings, formatting and motor tuning intact. Verify exact backup integrity, the single-setting change and acceptance through loopback only. Do not run broad packaging/network-sync scripts, expose credentials, or alter backend/Pi services.
- **Device-access follow-up:** User provided the current Pi hostname/address and login. The hostname resolves to the same address the user confirmed, on the laptop's current subnet. Read-only SSH stopped at unknown-host-key verification before login; no host trust was added and no remote command ran. The documented WiFi provisioner status ports timed out; this does not establish the scanner service's state. Requested on-device service status/journal, then user opted to reinstall first. The actual Pi environment and motor/calibration state remain uninspected.
- **Actual change / preservation:** The guarded edit confirmed the exact target path, existing development-default key and expected backend URL, then replaced only `DIGIPATH_DEVICE_API_KEY` in the separate transfer package. Parsed comparison verified that every other setting is unchanged; file formatting and existing tuning were preserved. No packaging/network-sync script was run. Backend, repository Pi runtime settings and application source were not edited.
- **Validation:** Created and SHA-256-verified a private byte-for-byte pre-edit backup under ignored `database-export/pi-transfer-key-repair-2026-11-04/transfer.env.before`; verified the target readback. A read-only command-list GET using the refreshed package key, solely to `127.0.0.1` with redirects rejected and response contents discarded, returned HTTP 200. The same package's old key had returned HTTP 401 before correction. No credential was sent to the public tunnel, no device heartbeat/command was requested, and no physical Pi service was started or restarted. Application tests were not needed for this single private configuration-setting correction.
- **Publication / recovery:** Transfer-folder change is local and outside tracked Git content; changelog remains uncommitted. No commit, push, deployment, physical restart or successful reconnection claimed. To roll back, restore only the package key from the ignored private backup, preserving any subsequent settings; the full backup's readback/integrity was verified, but live restoration was not performed.
- **Outstanding / next action:** User must recopy the refreshed `D:\VinzonsDIGIPATH-Pi` package to their flash drive, replacing its stale `.env`, and preserve the actual Pi's existing settings before USB auto-update replaces its folder. The user's later installation and actual Pi authentication/heartbeat must be confirmed separately; package preparation alone does not reconnect the machine.
- **Installation guidance follow-up:** Source review confirms USB plug-in auto-update requires the previously installed udev rule/update helper; its presence on the actual Pi remains unverified. That path copies the USB package to Desktop, attempts scanner restart, and attempts USB eject. Eject can occur despite a failed restart, so confirm service activity and backend authentication separately. For a first/uncertain installation, the documented manual entry point from the Desktop package is `sudo bash scripts/pi-install-all.sh`, after `bash fix-pi-scripts.sh`; it installs the boot/WiFi/USB services and starts the scanner. Normal scanner startup can perform configured homing. These are user guidance only; the agent executed no Pi installer, restart or hardware operation.

## [2026-11-04] — Diagnose scanner still offline after user reinstall

- **Type / state:** AUDIT | DOCS / LOCAL; transfer-package authentication defect confirmed against the running backend. Physical Pi inspection/correction awaits its current address and login.
- **Request / reason:** User reports reinstalling the Pi files but the machine still does not connect to DigiPath.
- **Branch / revision:** `main`, `0ee41d7`, aligned with `origin/main`; earlier local documentation retained.
- **Intended scope:** Check current backend/tunnel health, compare relevant device configuration without disclosing values, and inspect the active Pi service/configuration if access becomes available. Do not simulate device connections/heartbeats or request scanner/motor commands as connectivity probes.
- **Findings so far:** The separate transfer package at `D:\VinzonsDIGIPATH-Pi` still has a development-default device key that fails the backend strength requirement and differs from the current backend key. Its backend URL agrees with current backend configuration. Repository `raspberry_pi/.env`, root Pi environment, and network source have matching strong device-key configuration. Values were compared only in memory; no credentials or environment contents are recorded here. The copied package configuration is a confirmed defect, but the physical Pi's active configuration remains unverified.
- **Live health evidence:** Credential-free GETs to local and configured public `/api/status` both return HTTP 200, ready/connected database, revision `0ee41d71c5b53494e68211bad9e427ed2097c076`, and the same startup timestamp. The public tunnel therefore reaches the expected backend from the laptop at this check. Initial sandbox probes returned access/DNS errors; these were tool restrictions, not established service failures.
- **Blocked probe / safer continuation:** Automatic approval review rejected a proposed live check using real device keys against the public API because destination-specific approval was absent. That credential-bearing check did not run. Continued only with credential-free health requests and offline configuration comparison; no attempt was made to bypass the rejection.
- **Loopback authentication confirmation:** A narrower approved read-only check sent each existing key solely to `127.0.0.1`, with redirects rejected and response contents discarded. The running backend returns HTTP 200 for the current backend configuration and HTTP 401 for the copied transfer configuration. No key was transmitted to the public tunnel or another external host. This confirms the package credentials cannot authenticate to the running backend; it does not prove the uninspected Pi currently uses that file.
- **Persisted presence:** A bounded local PostgreSQL `BEGIN READ ONLY` query, followed by rollback, found the target scanner's last persisted hardware heartbeat on 2026-10-27. Its stored address is on a different subnet from the laptop's current active network, so it is not a reliable current SSH address. Stored `Online` alone is stale; normal runtime presence uses heartbeat freshness. No document or account rows were queried or printed.
- **Device limits:** Current WebSocket scanner has no local port-8080 status server; that endpoint belongs to the legacy bridge. No Pi SSH address/login, service journal, installed environment, current motor state, or physical heartbeat has been obtained. Requested the Pi's current IP and login username. Do not launch the scanner manually for diagnostics: normal startup can home/test motors.
- **Data / service impact:** Read private configuration in memory for comparisons only; no configuration, application source, business data, backend/tunnel, phone, or physical device changed. No tests, SMS, installer, scanner restart, heartbeat POST, or command requested.
- **Publication / recovery:** Documentation only; uncommitted and undeployed. No runtime rollback required. Remove only this audit entry to undo its notes.
- **Outstanding / next action:** Await the requested current Pi address/login; confirm its active service path and key fingerprint/configuration, inspect redacted service output, then correct only the actual mismatched setting while preserving calibration and other settings. Keep the public key-bearing diagnostic unexecuted; loopback already establishes backend acceptance/rejection. No physical repair or successful reconnection is claimed.

## [2026-11-04] — Check Raspberry Pi connectivity changes after the system audit

- **Type / state:** AUDIT | DOCS / LOCAL; source-history review only. The live Pi connection failure is not diagnosed.
- **Author / time:** Codex; 2026-11-04 Asia/Manila.
- **Request / reason:** User reports that the physical Raspberry Pi scanner no longer appears connected and asks whether recent audit work changed Pi communication or installation code.
- **Branch / revision:** `main`, `0ee41d7`, equal to `origin/main`; existing local documentation changes retained.
- **Scope / findings:** Reviewed commits since 2026-10-29 and current device-auth paths. No Raspberry Pi client, firmware, or installer files changed in those commits. The 2026-10-30 backend security hardening did change scanner authentication: the backend now requires a coordinated `DEVICE_API_KEY` of at least 32 characters, rejects a missing/weak backend key with HTTP 503, and rejects a mismatching Pi key with HTTP 401; the Pi WebSocket auth uses this same key check. `scripts/sync-network-config.js` also refuses to sync a missing/weak key. A Pi still using the development default or an old key can therefore be rejected even though its client/installer code did not change. The 2026-10-30 scan validation change may affect scan uploads, not heartbeat connectivity.
- **Configuration-file follow-up:** The WebSocket service runner loads `.env` from its installed scanner folder, falling back to `pi_ws_scanner.env` only when `.env` is absent. The installer defaults to the selected user's `Desktop/VinzonsDIGIPATH-Pi` folder; the actual service `WorkingDirectory` must identify the active installation. The older `digipath-scanner` service template instead uses `/etc/digipath-scanner.env`. Correcting a key/endpoint mismatch requires updating the active runtime configuration and reloading that service, not a full reinstall. Refer to `raspberry_pi/pi_ws_scanner.env.example` for setting names only; replacing the example does not update a deployed Pi. The active physical service/path remains unverified.
- **Pre-audit identity follow-up:** Compared current repository content with the system audit's explicit baseline `7d0631d`. Git object IDs are identical for the complete `raspberry_pi/` tree, root `pi_ws_scanner.py`, `pi_scanner_bridge.py`, `pi_webrtc.py`, `pi_wifi_provision.py`, and the checked Pi install/service/run scripts. The relevant Pi paths also have no source diff from the earlier performance baseline `73cf88f`; the broad environment-template path comparison additionally matched the separately changed backend example, which is not Pi source. These checks establish repository content identity across the audit, not identity with the uninspected physical Pi installation or its private configuration.
- **Reinstall-package lookup:** Located the existing transfer package at `D:\VinzonsDIGIPATH-Pi` and maintained source at `D:\PROJECT\VinzonsDIGIPATH\raspberry_pi`. Both contain the scanner client and `scripts/pi-install-all.sh`; private `.env` presence was checked without reading its contents. The transfer copy's `pi_ws_scanner.py` matches repository source after newline/BOM normalization, and the checked install/run/USB-update scripts match SHA-256 exactly. Removable drive `E:` has no matching package directory at its root. CIM drive enumeration was unavailable; ordinary filesystem drive/folder checks were used. No package copied or changed, USB triggered, Pi accessed, installer run, or service restarted.
- **Reinstall handling:** `scripts/pi-install-all.sh` is the documented service-install entry point when the package is already in its installed Desktop folder. The alternative staged-folder `raspberry_pi/install_digipath_scanner.sh` copies code with an `.env` exclusion. The USB auto-updater instead removes/replaces the destination folder, so the active Pi settings and motor calibration must be preserved separately before that route; reinstalling code alone does not align an old key or endpoint. Physical installation, configuration alignment and live connection verification remain pending.
- **Data / configuration impact:** None inspected or changed. No private environment values, Pi logs, live heartbeat, or running service state were read.
- **Validation:** Git branch/status, file history since 2026-10-29, and targeted before/after source review. No tests or live device probes run.
- **Publication / deployment:** This audit entry is local documentation. Repository HEAD is on `origin/main`; whether the currently running backend has that revision and whether the Pi has matching credentials are unverified.
- **Recovery:** No runtime recovery needed; remove only this documentation entry to undo it.
- **Outstanding / next action:** If connection is still failing, compare backend/Pi key configuration without sharing either key and inspect redacted Pi service output for `auth failed`, HTTP 401, or backend URL errors. Confirm the backend started on the expected revision before updating or restarting the Pi.

## [2026-11-04] — Diagnose phone task failures before selecting the SMS repair

- **Type / state:** AUDIT | DOCS / LOCAL; diagnostic preparation ended after user reports sending works again, without a confirmed root-cause repair.
- **Request / reason:** User asks to fix registration expiry while acknowledgement delivers and agrees to connect the Honor by USB. Source/server comparison identifies the failed boundary but has not established the specific phone error.
- **Branch / revision:** `main`, `0ee41d7`; existing local documentation retained.
- **Intended scope:** Prepare official portable Android platform tools under ignored diagnostic storage if no existing ADB installation is available; use user-authorized USB debugging to inspect the installed httpSMS package, permissions, task state and bounded app-process logs. Keep raw device evidence private and print only redacted classifications. Check official released app changes before deciding whether an update or another targeted repair is relevant. No new SMS/retry, provider-policy change, backend/tunnel restart, app-data clearing, or phone app installation as a diagnostic probe.
- **Actual preparation / provenance:** No installed ADB was found in PATH/checked SDK locations. Downloaded Google's platform-tools 37.0.1 Windows archive using official SDK repository metadata, verified advertised size and SHA-1, computed SHA-256, and checked extraction paths. Portable tools and provenance remain ignored under `database-export/httpsms-phone-diagnostics-2026-11-04/`. The official v1.2.1 httpSMS release/source was reviewed: it includes SMS subscription/crash hardening, but the inspected worker's unsuccessful-fetch handling remains; no app update was installed or asserted to fix this queue issue.
- **User resend / read-only evidence:** User manually resent an expired registration. Bounded provider history confirms a separate provider ID/request correlation delivered about 4.940 seconds after provider creation; the original remains expired without recorded pickup/sent/delivery timestamps. The agent made no send/retry request. The user subsequently reports everything is working and ends troubleshooting. This confirms recovery by user report and delivery of that manual resend, not reliability of future automatic registrations or a proven cause.
- **Diagnostic service / cleanup:** Requested an isolated local ADB server on port 5039 with tool preferences directed to ignored storage. Startup logged success, but the PowerShell controller waited on the daemon's process tree; it was interrupted before any device inventory or phone inspection completed. After the user's resolution message, verified zero listeners on 5039 and zero processes using the downloaded ADB executable. No phone logs, app settings/data, permissions, firmware, or device packages were inspected or changed. No claim that phone authorization or private key creation completed. Backend and tunnel were not controlled.
- **Validation / publication / recovery:** Archive integrity/tool version and final diagnostic cleanup verified; documentation JSON/whitespace checked. No application tests necessary for this preparation/docs batch. No application source, private environment, business data, provider policy, commit/push or deployment change. Raw diagnostic startup files/provenance stay ignored; no credentials, message content, phone values or device identifiers recorded in tracked files. No runtime rollback required; diagnostic service is closed.
- **Outstanding / next action:** Investigation ended at the user's report of recovery. Exact failure remains unconfirmed; phone worker logs are the next evidence if it recurs. No further SMS tests or automatic retries requested.

## [2026-11-04] — Compare registration and acknowledgement SMS delivery

- **Type / state:** AUDIT | DOCS / LOCAL; delivery difference measured, exact phone/push failure unconfirmed.
- **Request / reason:** User reports registration remains pending/expires while only the acknowledgement arrives. User confirms httpSMS stayed open and the phone was untouched throughout; reopening the app is not a supported explanation for this observation.
- **Branch / revision:** `main`, `0ee41d7`; retained prior local documentation changes. No application edit, branch change, commit, push, or deployment.
- **Comparison / evidence:** The same document's registration and acknowledgement used the same sender, recipient and SIM2, one backend attempt each, and short ASCII templates (62 versus 64 characters). Backend queue waits were 854 ms for registration and 724 ms for acknowledgement. The registration was previously observed provider-expired and remains backend `Expired`; its later provider lookup returns 404, whose cause is unknown. Acknowledgement is provider `delivered`, 3.685 seconds after provider creation; its phone pickup was recorded after about 751 ms. A later routing message also delivered promptly. Another user-created registration left the backend queue in 60 ms but remained provider `scheduled` with no last-attempted/sent/delivered timestamps at inspection. These existing events were inspected read-only; the agent created no documents or SMS. Compare durations within each clock: laptop/provider timestamps differ by a few seconds.
- **Application/source findings:** Both event types use the same transactional outbox, dispatcher, provider sender/SIM, preflight and POST shape; event type is not a priority or scheduling field in the provider request. No acknowledgement handler releases/requeues the registration. Public provider source sends a message-ID notification; the pinned phone build `64cc1b71` creates a separate network-constrained WorkManager job for that ID. That job returns `Result.failure()` if its message fetch yields no result, without scheduling a WorkManager retry; its HTTP client separately enables connection-failure retry. The acknowledgement has its own job and does not recover the earlier registration job. The phone heartbeat implementation records connectivity and does not fetch/retry queued SMS. The configured one-provider-attempt policy also prevents automatic provider rescheduling after expiry. These mechanisms explain how one message can fail pickup while a later message succeeds; they do not prove which push/job/fetch error occurred here. Current public provider revision is not verified as the hosted service's deployed revision.
- **Correction / limits:** Use "no recorded handset pickup" rather than treating absent callbacks or `Expired` as proof that a message can never arrive. Public provider source allows an expired item to be claimed later and accepts late send results. Do not use `/messages/outstanding` as a diagnostic GET: it claims work for the handset and changes status. Ordinary `/messages/{id}` reads were used here. An older registration had a different delay after recorded pickup, so not every historical delay has a proven common cause. Today's successful acknowledgements/routing show current SMS sending can work; the older native-Messages failure is historical, not sufficient to explain this specific queued notification.
- **Changes / validation:** Updated setup, plan and redacted evidence with the comparison and limits. Bounded read-only database/provider GETs and pinned app/public provider source review only. One source search initially referenced a nonexistent route filename; inspection continued against the actual documents/model/service files. No new SMS/retry, private configuration, business-data, provider-policy, device, service or tunnel change. JSON syntax and diff whitespace checked; no application tests needed for documentation-only work.
- **Recovery / publication:** No runtime recovery needed. Remove only this batch's documentation additions to undo the notes, preserving earlier local work. Documentation remains uncommitted; no deployment or delivery reliability claim.
- **Outstanding / next action:** Phone-side worker logs for an affected existing message are needed to distinguish push non-delivery, job delay and failed outstanding-message fetch. Do not add artificial registration delays, retry by making duplicate provider messages, change SIM labels again, or attribute this foreground run to screen/background state without evidence.

## [2026-11-04] — Confirm queued registration notification expired before phone pickup

- **Type / state:** AUDIT | DOCS / LOCAL; provider queue expired the notification before recording a phone send attempt.
- **Author / time:** Codex; 11:48 Asia/Manila.
- **Request / reason:** Follow up on the registration SMS that was still scheduled in httpSMS; user reports it does not appear in the phone's regular SMS app.
- **Branch / revision:** `main`, `0ee41d7`; documentation changes are local. No commit, push, or deployment.
- **Read-only validation:** Re-read the same outbox row and its provider message. Both now report `Expired`, with one attempt and no sent/delivered timestamps. The earlier check at about 11:44 showed provider status `scheduled`; the later check at about 11:48 shows it has since expired. User reports the message is absent from regular Messages. This confirms no provider-recorded handset send attempt for this notification. Absence from regular Messages alone would not prove whether a non-default SMS app invoked Android SMS sending; the provider status is the stronger boundary evidence.
- **Interpretation / limits:** DigiPath submitted promptly and httpSMS accepted the event, but the provider queue expired it before pickup. This points to the httpSMS queue-to-phone handoff/app worker, not signal strength or carrier transmission for this particular notification. Recent heartbeats and a registered push token show app connectivity/registration, not successful pickup. Exact reason remains unconfirmed. The user's earlier report that a separate plain GOMO SMS also remains pending/fails still suggests an additional native phone/carrier send issue may exist after pickup.
- **Data / privacy:** Read-only database and provider GETs only. No message body, recipient, document identifier, phone number, key, or environment content recorded. No backup needed for this read-only check.
- **Changes / recovery:** Documentation only; no message resend/requeue, application/configuration/database/provider-policy change, service/tunnel/device restart, or deployment. No recovery operation needed.
- **Validation:** Existing message state rechecked; no new SMS or test run.
- **Outstanding / next action:** Check whether the same expired item appears in the phone's httpSMS app and whether the app shows a queue/error state. Keep DigiPath retries off until the provider-to-phone path is understood; the expired notification was not resent.

## [2026-11-04] — Trace new registration SMS stalled in httpSMS queue

- **Type / state:** AUDIT | DOCS / LOCAL; new live message remains queued before phone send attempt.
- **Author / time:** Codex; 11:44 Asia/Manila.
- **Request / reason:** User asks why a new registration notification is taking too long; screenshot shows it without a delivery checkmark.
- **Branch / revision:** `main`, `0ee41d7`; existing documentation changes plus this diagnostic note are local. No commit, push, or deployment.
- **Read-only evidence:** The newest `document_received` outbox row was created at 11:36:04 and attempted once at 11:36:05 on SIM2. The provider still reported `scheduled` about eight minutes later. The backend has no sent/delivered timestamp. The unique GOMO registration matches SIM2, includes a push token, and has a one-attempt policy. The phone reported build `64cc1b71` heartbeats at 11:38:32 and 11:38:34, after the message was queued.
- **Interpretation / limits:** DigiPath handed the message to httpSMS promptly. The provider queue had not recorded pickup by the phone, so the observed wait is before Android/carrier SMS submission; signal bars do not explain this stage. Heartbeats show the app contacted the service but do not prove message delivery to its worker. Exact queue/push/phone cause is unconfirmed. The user's earlier report that plain GOMO SMS in native Messages also remained pending/fails remains a separate send-path concern after pickup.
- **Data / privacy:** Read-only database transaction and bounded provider GETs only. No recipients, SMS bodies, document identifiers, keys, or private environment values recorded. The first restricted database connection attempt returned `EACCES`; the same bounded read-only query succeeded in the approved diagnostic context.
- **Changes / recovery:** Documentation checkpoint only. No application, database, private configuration, provider policy, service, tunnel, or device change; no SMS POST/retry; no backup required for read-only inspection. No recovery action needed.
- **Validation:** Outbox row, exact provider status, sender registration policy, and recent heartbeat timestamps verified. No delivery or carrier transmission is claimed. No application tests run.
- **Outstanding / next action:** Do not resend while the accepted message is still queued. Check whether this same message appears in the phone's httpSMS app; then use its actual state/error to isolate provider-to-phone handoff. Reconcile the existing provider message before any retry.

## [2026-10-31] — Trace corrected-SIM test waiting after phone pickup

- **Type / state:** AUDIT | DOCS / LOCAL; delivery unresolved after verified registration correction.
- **Request / reason:** User reports the new, user-operated GOMO-to-own-DITO test is still pending after correcting app numbers/outgoing toggles and backend SIM2.
- **Branch / revision:** `main`, `0ee41d7`; prior documentation changes local. No branch/commit/push/deployment operation.
- **Read-only validation:** At approximately 09:52 Asia/Manila, provider GOMO SIM2 still matches the backend. Heartbeat is present at 09:51:20 with reported build `64cc1b71`. The one new test was received at 09:49:59.936 and last-attempted at 09:50:00.981, about 1.045 seconds later. Status is sending on SIM2, one provider attempt, no sent/delivered/failed/expired timestamps or failure reason. Therefore this observation is distinct from the earlier scheduled wait and the SIM1 no-service failure. Provider sending/last-attempted shows phone pickup, not successful carrier submission or receipt. Exact local phone execution/callback boundary remains unconfirmed.
- **Source / interpretation:** Read the installed-build Android worker path: it fetches the outstanding message, checks outgoing state, then invokes Android SMS handling and reports results asynchronously. A missing result can occur in phone processing/submission/result reporting; no specific exception, carrier problem, missing permission, push outage or delivery success is inferred without evidence. Asked user to inspect this same message in native Messages, including sending status and GOMO/DITO label, without resending.
- **Data / recovery:** Official provider registration/heartbeat and bounded thread/conversation GETs only; no message contents, phone values or tokens logged. Redacted evidence under ignored `database-export/sms-active-subscription-alignment-2026-10-31/corrected-mapping-pending-test.redacted.json`. No source/configuration/database/provider-policy change, SMS POST/requeue, service/tunnel restart or deployment. No backup required for read-only checks; prior configuration recovery retained.
- **Native observation / next check:** User reports the same pending test is not visible in native Messages. This does not establish whether the Android SMS invocation or its result handling failed. Requested one new user-operated plain SMS (not RCS) from explicitly selected GOMO to the user-owned DITO number in native Messages; delivery result pending. This tests the current radio/subscription path independently of httpSMS without retrying the uncertain message.
- **Native baseline outcome:** User reports a new plain SMS explicitly sent from GOMO to the user-owned DITO number in native Messages also remains pending or fails. This establishes a problem affecting the native GOMO SMS path as well as httpSMS; an httpSMS-only or DigiPath-only explanation does not account for this baseline. Exact radio/registration/allowance/error cause remains unconfirmed; no specific carrier fault is proven. No further SMS tests requested while this baseline fails.
- **Phone/carrier guidance:** Checked official HONOR ordinary-SMS support and GOMO PH FAQ/dashboard allowance guidance. Asked user to check remaining text credits or active UNLI-text offer (not data balance), and advised HONOR's Airplane-mode on/off first step while observing existing pending text. No unsupported SMS-center value, reset, app installation, remote debug-log upload or confirmed outage was prescribed. User reports remaining text allowance is available; an empty allowance is not supported by that report. Requested a single phone restart with both SIMs enabled and observation of the already-pending native text, without creating/resending another message. Radio reconnection/native delivery result pending.
- **Outstanding / publication:** Restore native GOMO SMS operation first using current phone/carrier guidance and the actual error, then verify the existing provider test without blind retries. The function is not yet live-accepted/reliable after the correction. Documentation local/uncommitted; no source/configuration/deployment changes or redundant application test rerun for this diagnosis.

## [2026-10-31] — Correct required two-SIM login mapping and restore GOMO SIM2 configuration

- **Type / state:** AUDIT | DOCS / LOCAL; corrected registration and backend reload verified, fresh delivery acceptance pending.
- **Request / reason:** User reports SIM2 cannot be blank at login and confirms the second displayed number is the other installed DITO SIM. Screenshot puts GOMO in app SIM1 despite its known physical slot 2; the current app detects a dual-SIM login. The user-shown manual test is provider-failed on SIM1 with the safe error category no service on selected subscription.
- **Branch / revision:** `main`, `0ee41d7`; prior audit/configuration documentation local. No source/branch/commit/push/deployment operation planned.
- **Intended correction:** Supersede the unverified single-active-subscription instructions with a stable two-active-SIM setup: user keeps DITO and GOMO enabled in Android, registers each distinct real number in its matching slot (DITO SIM1, GOMO SIM2), and enables app outgoing only for GOMO/SIM2. Preserve current private backend configuration recovery, then restore only its SMS SIM label to SIM2. This does not enable/submit messages from the DITO number through DigiPath. Phone-side steps and backend restart remain user-controlled.
- **Actual configuration / validation:** The selective edit stopped before writing because the expected old SIM1 value was no longer present. A fresh read showed the environment had already changed to SIM2 during the task; preserved that concurrent change without overwriting it. No environment write or new recovery copy by this batch. Initial provider lookup registered GOMO as SIM1, so final alignment remains pending after the user corrects phone fields. The manually submitted test was failed on SIM1 with no service, one provider attempt and no sent timestamp; it was not retried. Earlier owner-only history GET returned HTTP 422 because contact is required; bounded thread/conversation GETs located the exact test without recording content/phone values. No application edits, schema/business changes, provider-policy changes, service restart or new SMS. Existing private configuration recovery retained.
- **Source correction / limits:** Login source at build `64cc1b71` requires a valid second number when dual-SIM detection is true; prior blanket advice to leave it blank was incomplete. Android documents the active list sorted by SIM slot then subscription ID; the installed sender uses its first/second entries. Both-active setup therefore uses actual DITO slot 1/app SIM1 and GOMO slot 2/app SIM2, with app SIM1 outgoing off and SIM2 outgoing on. Both number fields remain populated with distinct real SIM numbers. Hardware active-state and completed mapping are not independently verified.
- **Completed verification:** User reports completing DITO SIM1/GOMO SIM2 login, both Android subscriptions active, and app outgoing only for GOMO. Official phone GET at approximately 09:50 Asia/Manila returns the unique configured GOMO sender as SIM2 and the other registered phone as SIM1. Backend file is SIM2; one provider attempt and pacing checks match. Latest observed heartbeat is 09:49:05. A read-only process/loopback check confirms a Node listener on port 5000 started after the latest environment change. Initial unprivileged listener inventory was empty; escalated inventory and direct HTTP response established liveness. Root HTTP 404 only establishes server response, not authenticated/database readiness. No services controlled by the agent.
- **Outstanding / publication:** Requested one user-operated short test from GOMO to the user-owned DITO number; receipt pending. Configuration alignment is verified, not end-to-end delivery. No agent SMS POST/retry, commit, push or deployment; documentation local. Do not blindly retry any accepted event.

## [2026-10-31] — Align backend with the sole active GOMO subscription

- **Type / state:** CONFIG / LOCAL configuration applied; phone toggle and runtime reload pending.
- **Request / reason:** User confirms the other physical SIM is disabled in Android and its SIM1 outgoing/incoming toggles are off in httpSMS. The sole active GOMO card is physically in slot 2, but the installed app uses active-subscription order and the provider registers it as SIM1. Backend SIM2 preflight therefore rejects new events.
- **Branch / revision:** `main`, `0ee41d7`; prior read-only audit documentation local. No branch/commit/push/deployment operation planned.
- **Intended scope:** Preserve a private checksum-verified backend environment copy, change only its configured httpSMS SIM label from SIM2 to SIM1, and verify all other parsed settings remain unchanged. Keep sender/key/pacing/attempt policies unchanged and preserve user-managed service startup. User must enable app SIM1 outgoing for the GOMO number and reload their backend; no automatic retry/queue flush or test message.
- **Actual change / recovery / validation:** Saved a private backend environment recovery copy with a checksum-verified manifest under ignored `database-export/sms-active-subscription-alignment-2026-10-31/`. Changed only `HTTPSMS_SIM` from SIM2 to SIM1; parsed every setting before/after and verified all unrelated settings unchanged. Recovery restoration was not rehearsed. Source/runtime tests were not rerun for the isolated setting change; previous 152-test validation is historical. Added the verified active-subscription-order explanation to setup/plan/evidence. No database/schema/provider-policy change, SMS POST/requeue, service/tunnel restart or deployment.
- **Rollback / publication:** Restore only `HTTPSMS_SIM=SIM2` if returning to the original two-active-subscription mapping, after verifying the app/provider label; do not overwrite the whole environment or change sender/key. Private configuration applied locally; user runtime reload pending. Documentation uncommitted; no commit/push/deployment.
- **Further finding / phone repair:** A post-edit GET observed the provider label change back to SIM2, so alignment is not yet stable. User then confirmed both app slots contain the same GOMO number. Source at reported build `64cc1b71` checks dual-SIM saved state from both nonempty fields and sends registration updates for those fields in separate threads; duplicate numbers can overwrite one provider phone with competing labels. This matches the observed flip, although exact individual update timing was not traced. The same build logout path clears both saved number fields. Asked user to keep only GOMO active in Android, log out/in with GOMO under app SIM1 only and SIM2 blank/absent, confirm SIM1 outgoing, then reload their own backend. API key stays private and unchanged; no phone action performed by agent.
- **Outstanding / next action:** Verify stable provider SIM1 after the user clears the duplicate app mapping and reloads the backend. If login still requires SIM2, inspect active subscriptions/phone permission before proceeding. No provider-record override, automatic retry or SMS test performed; the previous check still showed a mismatch. Current settings are not claimed live-working.

## [2026-10-31] — Diagnose renewed failure as sender SIM registration mismatch

- **Type / state:** AUDIT | DOCS / LOCAL; phone registration repair pending user-side information.
- **Request / reason:** User returned from work and reported sending stopped again; confirmed httpSMS was open and the working GOMO SIM physically remains in SIM2.
- **Branch / revision:** `main`, `0ee41d7` (same local `origin/main` tracking revision), clean working tree at inspection. The user has committed the prior submission/pacing changes; no new commit/push/deployment performed by this audit. Actual Vercel/runtime source revision was not established.
- **Read-only findings:** Two earlier sampled events are Delivered in both database and provider. Latest three events are Failed/retryable with one attempt and admission waits of 522, 770 and 504 ms. Each has the exact safe preflight error that registered sender/SIM does not match configuration, and no provider message ID. Official phones GET returns the unique sender as SIM1 while the backend remains configured for SIM2. Maximum provider attempts remains one. Heartbeats are present; this is a deterministic pre-POST SIM check failure, distinct from the prior scheduled/push delay. A generic loopback `/api/health` probe returned HTTP 401; that unverified path does not establish readiness, but the backend responded. No authenticated runtime revision check performed.
- **Interpretation / correction:** Physical slot alone does not establish the provider SIM label. Source at the phone-reported build reference `64cc1b71` uses the first active subscription for SIM1 and the second for SIM2, with dual-SIM detection based on active subscription count. A sole active GOMO card in physical slot 2 can therefore correctly register as provider SIM1. Earlier advice to retain backend SIM2 based only on physical slot was incomplete and was corrected with the user. Whether the other SIM is disabled/removed is pending confirmation. Earlier screenshots also showed duplicate numbers in both app fields; current field contents remain unconfirmed. Do not change provider mapping or bypass the guard without establishing the active-subscription situation.
- **Data / recovery / validation:** Read-only PostgreSQL transactions and official phone/message/heartbeat GETs only. Provider response bodies, private sender/recipient values and push tokens not logged. Redacted evidence under ignored `database-export/sms-duplicate-investigation-2026-10-30/return-*.redacted.json`. No SMS POST/requeue, database/schema/environment/provider-policy change, service/tunnel restart or deployment. No backup required for the read-only audit; existing recovery preserved. No application change/test rerun.
- **Outstanding / publication:** Asked user whether both phone-app SIM fields still contain the same number and whether GOMO is the only active SIM. Align the backend with the verified app/provider label after confirming active subscriptions; verify the match before any intentional retry of the failed events. No automatic queue flush. Documentation local only, no commit/push. Localhost versus online entry point is not yet answered and does not explain the verified provider preflight mismatch.

## [2026-10-31] — Verify phone connectivity after mobile-data comparison

- **Type / state:** AUDIT | DOCS / LOCAL; user subsequently reports localhost sending without delay; provider-message disappearance not explained.
- **Request / reason:** User switched from Wi-Fi to mobile data, reopened httpSMS and tapped heartbeat; reported the three existing texts still pending.
- **Branch / revision:** `main`, `a3902abbaf4bb04db1e15cfa0620a7cbcee6cc9e`; existing source and documentation changes remain local/uncommitted.
- **Read-only findings:** Official heartbeat GET reports a phone heartbeat at 07:30:12 Asia/Manila, with reported app version `64cc1b71`; this proves phone-to-provider HTTP connectivity, not incoming push delivery. Phones GET returns HTTP 200, matching registered sender/SIM and a nonempty push token (contents never recorded); one provider send attempt remains configured. Around 07:30-07:31, all three previously available message IDs return HTTP 404. One bounded conversation GET returns HTTP 200 with four entries and zero matches for the three exact stored request references. Existing database rows remain Accepted. Initial aggregate lookup stopped at the first 404; subsequent bounded checks captured all three without provider mutations.
- **Interpretation / limits:** Wi-Fi alone does not explain the continued result. Neither a heartbeat nor a stored token proves incoming Firebase/Android work processing. Current 404/absent references prevent confirming the messages' final outcome; do not infer deletion, delivery, expiry or an outage from 404 alone. Asked user whether they removed the conversation/messages or changed account/API credentials; answer pending. Exact root cause remains unconfirmed.
- **Data / recovery / validation:** Read-only database transactions plus official provider message/phone/heartbeat/conversation GETs; no SMS POST, retry, deletion, business/schema/configuration change, service restart, tunnel change or deployment. Redacted evidence under ignored `database-export/sms-duplicate-investigation-2026-10-30/mobile-data-*.redacted.json`. No backup required for read-only checks; existing recovery retained. No application edits or redundant test rerun.
- **User outcome / limits:** User subsequently reports that localhost is now working with no SMS delay. This is user-reported local acceptance, not a new agent-generated SMS or independently timed delivery check. The response does not establish why the earlier provider IDs disappeared; no deletion/account change or specific recovery cause is inferred. Stop additional probes while local sending is satisfactory.
- **Publication / outstanding:** Documentation local only; no commit/push. Matching source publication/Vercel rollout and online-flow verification remain pending. Existing ambiguous/accepted messages must not be blindly requeued; do not increase provider attempts to compensate for uncertain delivery.

## [2026-10-31] — Locate continued morning SMS delay after provider acceptance

- **Type / state:** AUDIT | DOCS / LOCAL; read-only timing investigation, phone-side network check pending.
- **Request / reason:** User still observes pending registration/signing/acknowledgement messages despite full cellular signal; confirmed the phone internet connection was Wi-Fi.
- **Branch / revision:** `main`, `a3902abbaf4bb04db1e15cfa0620a7cbcee6cc9e`; prior source/documentation edits remain local/uncommitted.
- **Validation / findings:** Latest three event types and provider request timestamps match the screenshot. Backend admission waits were 233, 304 and 814 ms, each with one attempt. At approximately 07:29 Asia/Manila the provider still reported all three scheduled, with null last-attempted/sent/delivered timestamps and no failure reason. Phone policy remains ten messages/minute, one attempt and 600-second expiry. Initial exact/suffix screenshot-reference queries returned no rows; latest-event timestamp correlation established the match without copying identifiers or message contents. Backend/provider clocks differ by several seconds, so no cross-clock subsecond latency claim is made.
- **Interpretation / limits:** Current waiting is after backend dispatch/provider acceptance. Official provider source defines scheduled separately from phone sending and uses a Firebase-triggered, network-constrained Android worker. Provider/Wi-Fi/push/Android processing remains the uncertain boundary; neither strong cellular bars nor a foreground app proves that path is ready. No confirmed root cause or service outage claimed. User asked to switch phone from Wi-Fi to mobile data, reopen httpSMS and tap one heartbeat while observing only existing messages; answer pending.
- **Data / configuration / recovery:** Read-only PostgreSQL transactions and official provider GETs only. No SMS POST, requeue, business/schema/configuration change, phone-setting action by agent, restart or tunnel change. Redacted private evidence retained under ignored `database-export/sms-duplicate-investigation-2026-10-30/followup-2026-10-31.redacted.json`; no new recovery backup required. Prior source/data recovery retained.
- **Publication / outstanding:** Documentation local; no commit, push or deployment. Existing source-fix test results were not rerun for this read-only diagnosis. Await Wi-Fi/mobile-data comparison, then check the same provider statuses; do not blindly resend pending/accepted messages. Existing duplicate/pacing source changes still require matching publication as previously recorded.

## [2026-10-31] — Prevent repeated registration submits and reduce avoidable SMS queue latency

- **Type / state:** FIX | AUDIT / LOCAL; scope recorded IN_PROGRESS on 30 October, completed locally on 31 October (Asia/Manila).
- **Request / reason:** User reported duplicate registration texts and slow sending, sometimes completing near acknowledgement. User confirmed the phone app was foreground and messages appeared in native Messages only later.
- **Branch / revision:** `main`, base `a3902abbaf4bb04db1e15cfa0620a7cbcee6cc9e`; existing local workflow-restoration documentation retained. No branch operation.
- **Planned scope:** Correlate existing events read-only; guard rapid registration submission, remove unnecessary queue spacing and isolate status polling. Preserve atomic claims, consent checks, no-repeat handling and truthful delivery states. No live retry, migration or manual service restart.
- **Findings:** Two distinct documents with matching subject/recipient were created 1,202 ms apart, each with one provider attempt; this was not a retry of one outbox event. Backend dispatch waits were 826 and 19,637 ms; subsequent provider-to-phone waits were roughly 59 and 41 seconds. All three observed registration/acknowledgement messages ultimately reported Delivered. Acknowledgement contains no release/retry logic for earlier SMS. Exact repeated-click origin and remaining handset/push/job delay are unproven.
- **Actual changes / files:** Added `dashboard/src/utils/submissionGate.js` and regressions; applied one synchronous per-form gate around validation, attachment conversion and saving in `DocumentList`, `ReceptionistDashboard` and `Scanner`. Document form now displays Saving and disables Save/Cancel/close while pending; other paths retain their existing busy feedback with synchronous protection. `backend/services/smsOutbox.js` now checks dispatch every second, uses a bounded configurable six-second default instead of twenty seconds, and runs delivery reads independently every five seconds with 15-second Accepted/Sent and 60-second Unknown eligibility. `httpSms.js` checks configured pacing against the registered phone rate before POST; example configuration and setup/evidence/plan updated. Atomic database admission, attempt limits and no-repeat semantics remain.
- **Data / configuration impact:** No business-record deletion/merge, live retry/resend, schema migration, private environment edit or phone/provider-policy change. No user backend/tunnel manually started/stopped/restarted; user-owned development watchers may reload edited source. Existing accepted messages are not resubmitted. Existing private backup history retained.
- **Validation:** Final guarded disposable-PostgreSQL backend/startup suite 102 passed, zero failed/skipped; frontend suite 50 passed; production dashboard build passed. Regressions cover rapid submissions before async attachment work, gate release/retry, independent forms, slow status reads alongside dispatch, concurrent single dispatch, interval boundaries and phone-rate rejection before POST. A browser double-click on the actual DocumentList form with synthetic attachment and blocked backend produced exactly one pending save, disabled Save/Cancel, and closed only after simulated completion; zero browser console errors. Initial fixture resolution failures and one source-encoding build failure were corrected before the successful checks. Receptionist/scanner were not separately exercised in-browser; live post-fix SMS timing remains unverified.
- **Backup / recovery:** Original five edited application files and hashes, private read-only diagnostic references, redacted timing/provider evidence, final test output and synthetic browser screenshot retained under ignored `database-export/sms-duplicate-investigation-2026-10-30/`. No data restore needed for this source-only change. Test-only loopback fixture stopped after verification; user services unaffected.
- **Publication / deployment:** Local/uncommitted only; no commit, push or Vercel deployment. Prior live deployment does not include these changes. No real SMS sent by this batch.
- **Rollback:** Selectively reverse this batch's source edits using the saved originals/diff while preserving unrelated changes and all outbox/business data; remove the new helper/tests only if reversing their callers too. Restore prior worker pacing if necessary; no database rollback/table drop.
- **Outstanding / next action:** Publish matching frontend under the user's normal Git/Vercel flow and reload the backend using `npm run dev:backend` with manual Public VS Code port-5000 forwarding. Verify an agreed normal registration once, without repeated saves or blind resends. Investigate remaining post-provider wait on the handset/push/job path; full signal/foreground state alone does not establish the cause. No complete latency fix or live acceptance claimed.

## [2026-10-30] — Restore the user's VS Code port-forwarding workflow

- **Type / state:** CONFIG | SERVICE | DOCS / LOCAL CONFIGURATION APPLIED | FRONTEND DEPLOYED; preferred VS Code workflow restored.
- **Request / reason:** User explicitly prefers running `npm run dev:backend`, manually forwarding port 5000 in VS Code and making it Public; requested switching back to the original VS Code address. The replacement CLI tunnel was unnecessary for this preferred workflow.
- **Branch / revision:** `main`, `a3902abbaf4bb04db1e15cfa0620a7cbcee6cc9e`; existing local handoff documentation retained.
- **Intended scope:** Back up current private endpoint configuration; restore only backend/network public endpoint fields, remove the replacement CLI tunnel binding and keep automatic CLI hosting disabled. Update Vercel's production API destination and redeploy the current matching source. Keep backend startup and VS Code forwarding under user control; do not change database, SMS/scanner credentials or Pi tuning.
- **Actual configuration / files:** Restored only backend/network public endpoint fields to the original VS Code address, removed the replacement CLI ID assignment and set automatic CLI hosting off. Verified all unrelated parsed settings, including SMS/scanner credentials, unchanged; dashboard's local proxy and Pi tuning unchanged. Added the selected manual workflow to SMS/deployment/operation guidance and aggregate evidence. No application source edit, database write, SMS, service start/stop/restart or port-visibility change by the agent. The unused CLI resource was not deleted; its configuration binding is retired.
- **Backup / recovery:** Three private configuration recovery copies checksum-verified under ignored `database-export/restore-vscode-forwarding-2026-10-30/`, with a manifest. Restored fields were applied selectively rather than copying whole historical environments. Restoration not rehearsed; prior recovery histories retained.
- **Validation / publication:** Production Vercel API variable updated through the existing authenticated browser after the user completed its authenticator check directly. Redeployed matching main revision `a3902abbaf4bb04db1e15cfa0620a7cbcee6cc9e` as `dpl_AqUdGmJnaKhQuzgZSrddVBuZrwyN`, Ready/current. Public frontend HTTP 200; downloaded production bundle embeds the original VS Code API address and no replacement CLI address. Local endpoint/automatic-hosting/preserved-settings assertions and whitespace checks passed. Three Vercel build warnings reported with a successful build; no application code change justified rerunning the prior suite. Screenshot and redacted evidence retained privately in the restoration directory. A bounded old-address API probe returned 404 before deployment; live API reachability is not claimed while the user-owned forward is stopped/private.
- **Rollback:** Restore only this batch's endpoint fields from the private recovery copy and production variable, then redeploy if required. No tunnel resource deletion, Git commit or push planned.
- **Outstanding / next action:** Requested switch-back completed. User to restart their backend to reload the restored setting, manually forward port 5000 in VS Code and select Public. No CLI hosting command is required. Verify actual API availability once that user-controlled forward is active; do not replace the chosen workflow because an inactive/private forward is unavailable. No Git commit or push performed; completion documentation remains local.

## [2026-10-30] — Clarify VS Code forwarding versus the dedicated tunnel

- **Type / state:** AUDIT | DOCS / LOCAL; manual hosting instructions clarified.
- **Request / reason:** User observed different public addresses in backend output and VS Code Ports after taking over startup.
- **Branch / revision:** `main`, `a3902abbaf4bb04db1e15cfa0620a7cbcee6cc9e`; previous documentation edits retained.
- **Validation:** Read-only parsing confirms backend and network public endpoints match the replacement used by the production frontend. The saved dedicated tunnel ID matches recovery metadata, remains readable in the signed-in CLI account and contains port 5000. User screenshot shows VS Code maintaining its separate older Private forwarding address; the environment screenshot already matches the new backend address. Backend's Public output advertises configuration and does not itself create/start a tunnel.
- **Data / configuration impact:** None; no service started/stopped, endpoint or access setting changed, SMS, database operation or deployment. No credential from the screenshots copied into output or documentation.
- **Recovery / publication:** Existing recovery retained; documentation local/uncommitted, no commit/push. No backup required for read-only clarification.
- **Outstanding / next action:** User to keep the backend running and host the saved dedicated tunnel with the CLI in another terminal. VS Code's separate Private forward is not the tunnel used by the currently deployed frontend; changing the backend's advertised URL does not control VS Code forwarding.

## [2026-10-30] — Hand tunnel hosting back to the user

- **Type / state:** SERVICE | DOCS / LOCAL; recorded agent-started tunnel host already stopped.
- **Request / reason:** User additionally requested stopping the agent-started tunnel so they can host it themselves. A subsequent problem report has no details yet; clarification requested while completing this authorized stop.
- **Branch / revision:** `main`, `a3902abbaf4bb04db1e15cfa0620a7cbcee6cc9e`; prior handoff documentation changes retained.
- **Intended scope:** Verify the recorded dedicated tunnel process executable, command identity and creation time; stop only that host process, preserving the persistent tunnel/port configuration and all backend/dashboard/database processes.
- **Backup / recovery:** No data/configuration changes planned; existing recovery retained. Restart the same saved tunnel identity to restore public forwarding.
- **Validation / outcome:** Current process inventory contains no process for the recorded agent-started tunnel PID. It was already stopped, so no process termination or other service change was performed. No claim about an independently restarted user-owned host is made.
- **Publication / deployment:** Local service handoff only; no tunnel deletion, endpoint change, commit, push or deployment.
- **Outstanding / next action:** User can restart the same saved tunnel identity using `devtunnel host` with the private recorded tunnel ID. Details of the user's subsequent problem are pending; investigate the exact error/behavior when provided. No configuration, database, SMS, Git publication or cloud deployment change in this handoff.

## [2026-10-30] — Hand backend startup back to the user

- **Type / state:** SERVICE | DOCS / LOCAL; backend stopped for user-managed startup.
- **Request / reason:** User requested termination of the agent-started backend so they can run it themselves.
- **Branch / revision:** `main`, `a3902abbaf4bb04db1e15cfa0620a7cbcee6cc9e`; clean at inspection.
- **Intended scope:** Verify the recorded backend process against its executable, creation time and port-5000 listener, stop only that backend, and confirm the port is free. Leave the dashboard, PostgreSQL and public tunnel running; no configuration edits, automatic restart, SMS or deployment.
- **Backup / recovery:** No data/configuration changes planned; existing recovery retained. User can start the backend from the project using `npm run dev:backend`.
- **Validation / outcome:** Recorded PID, Node executable/server command and port ownership matched; backend was stopped and port 5000 was confirmed free. Dashboard port 5173, PostgreSQL port 5432 and the dedicated tunnel process remained running. The additional creation-time comparison encountered PowerShell JSON date-conversion/parsing errors and did not validate the timestamp; this limitation is recorded rather than claiming that check passed. No unrelated process was stopped.
- **Publication / deployment:** Local service handoff only; no commit, push or Vercel changes.
- **Outstanding / next action:** User to run `npm run dev:backend` from the project root. Public/local API and automatic SMS dispatch are unavailable while the backend is stopped; the tunnel/database/dashboard are retained. No configuration, database, SMS, commit/push or deployment action in this handoff.

## [2026-10-30] — Restore public backend tunnel

- **Type / state:** CONFIG | SERVICE | DOCS / DEPLOYED; public backend connection restored, matching production frontend redeployed and verified.
- **Request / reason:** Continue the user's requested public connection repair. Existing configured tunnel addresses are unavailable and absent from the saved tunnel account's inventory.
- **Branch / revision:** `main`, `40963ca4fbaa42147492ece0ce7f3bd8cae4b0c3`; no branch/commit/push operation planned.
- **Intended scope:** Preserve private endpoint/configuration recovery copies, create a dedicated labelled replacement tunnel for the existing port 5000 API, verify public health and authentication, and align the necessary endpoint settings without overwriting scanner/SMS credentials. Inspect/update the matching Vercel frontend when team authorization permits. Existing unrelated tunnels remain untouched; no database migration or test SMS.
- **Explicit approval / progress:** User explicitly approved the internet-accessible port-5000 tunnel after the automatic-review rejection. A dedicated labelled tunnel was then created and hosted without changing unrelated tunnels. Its generated public health endpoint returned HTTP 200/database ready. Vercel project/settings requests still return 403 after user-reported team consent; no frontend settings/deployment change claimed.
- **Actual configuration / services:** Updated only backend public API URL and network public URL/dedicated tunnel ID, preserving every other parsed setting and leaving local dashboard/Pi configuration unchanged. Checked zero in-flight SMS claims, verified ownership of the old backend process and restarted only that process. Dedicated tunnel and matching local dashboard remain running. No database changes or additional SMS performed.
- **Verified public result:** Public health HTTP 200/database ready on revision `40963ca4fbaa42147492ece0ce7f3bd8cae4b0c3`; advertised API URL matches the new public endpoint. Unauthenticated protected SMS endpoint HTTP 401; production-origin CORS preflight HTTP 204 with matching allow-origin. The public frontend serves HTTP 200, but its published bundle still contains the old tunnel API address. Private runtime/tunnel references and redacted verification retained in the repair folder.
- **Vercel handoff:** Connector project/settings access remained 403 despite reported consent. The existing signed-in browser can access the correct project, but editing the production API variable triggered an authenticator verification gate. User was asked to complete verification directly in Vercel; no code was requested in chat, no authentication barrier bypassed and no production variable saved/redeployment performed yet.
- **Completed Vercel update:** User completed authenticator verification in their own browser tab. Updated only production `VITE_API_BASE_URL` from the previously published obsolete tunnel to the verified replacement API. Browser save confirmation observed; redeployed the current `main` source `40963ca4fbaa42147492ece0ce7f3bd8cae4b0c3` with the latest project settings. Production deployment `dpl_6jNxWXymtBKnUmKRA3RKrWXZwWUr` became Ready and current on the existing production domain. Earlier pending/auth-blocked notes above describe intermediate states and are resolved through the authenticated browser; connector access itself remains unverified.
- **Final validation:** Published production bundle now contains the repaired API destination. Public health HTTP 200 with the expected current revision, public unauthenticated protected SMS HTTP 401, authenticated SMS status HTTP 200/enabled/ready, production-origin CORS preflight HTTP 204, and authenticated public WebSocket all passed. A two-minute existing-Admin token stayed in memory and was sent only to the approved user-owned public API. Live production sign-in rendered with zero browser console warnings/errors; no sign-in password, business workflow mutation, SMS or physical-device command used for verification. Deployment Ready/source/domain screenshot retained privately as `deployment-ready.jpg` in the repair folder. Vercel reported three build warnings but a successful Ready build; warning details were not reviewed in this connection-repair scope. No new application source change or test-suite rerun.
- **Backup / recovery evidence:** Five private configuration recovery copies prepared and checksum-verified under ignored `database-export/public-tunnel-repair-2026-10-30/private-config-before-repair/`; native activation recovery retained. Public port-5000 tunnel action prepared for review; no endpoint edits applied.
- **Initial validation / approval history:** Automatic approval review initially rejected the proposed new tunnel's anonymous transport access because the public access boundary/audience had not been specifically authorized. That command did not execute. Private backups were prepared independently, then the user explicitly approved the public port-5000 audience; subsequent tunnel creation/hosting, endpoint alignment and frontend redeployment completed as recorded above. No credential or authentication-policy weakening beyond the specifically approved tunnel transport.
- **Rollback:** Restore only endpoint changes from the private recovery copies and stop the newly identified tunnel host. Preserve business data, SMS outbox and newer writes.
- **Outstanding / next action:** Public connection repair and frontend alignment complete. Keep the laptop backend and dedicated tunnel host running; their private process IDs/recovery details are retained. No new automatic startup/service supervision was installed. Full signed-in workflow, physical Pi/native printing, phone-background delivery reliability and separate-storage recovery remain separate acceptance items. This completion documentation is local/uncommitted; no additional Git commit/push was made by the agent.

## [2026-10-30] — Diagnose public tunnel configuration mismatch

- **Type / state:** AUDIT | DOCS / LOCAL; connection repair awaits Vercel team authorization.
- **Request / reason:** User requested repair of the public backend connection after pushing/syncing changes.
- **Branch / revision:** `main`, `40963ca4fbaa42147492ece0ce7f3bd8cae4b0c3`; working tree clean at inspection. User reports push/sync; no remote release verification claimed.
- **Changes / files:** Read-only tunnel/account/project inspection and this completion record. Backend and network configuration reference different public tunnel addresses; neither served a healthy API. Neither configured tunnel appears in the saved CLI account's existing-tunnel inventory. No existing unrelated tunnel selected or modified.
- **Validation:** Local API HTTP 200/database ready, still running the earlier process revision. Backend-configured public health HTTP 404; network-configured health did not respond successfully within the bounded probe. Vercel project discovery found the expected project; project/settings requests returned HTTP 403 requiring the owning team's authorization. A short-lived consent link was provided to the user; no consent token/link stored here.
- **Data / configuration impact:** No configuration edits, database writes, SMS, service restart, tunnel creation/access change, commit, push or deployment. Private read-only tunnel metadata retained under ignored `database-export/public-tunnel-repair-2026-10-30/`; no keys/environment contents copied into this log.
- **Backup / recovery evidence:** Existing activation recovery retained; no new backup needed for read-only inspection.
- **Publication / deployment:** Repair is incomplete; local services retained unchanged. Vercel team consent is pending.
- **Rollback:** Documentation correction only; no runtime change to undo.
- **Outstanding / next action:** After team access is granted, inspect the deployed frontend endpoint, restore a dedicated usable tunnel, align only the necessary endpoint settings with private recovery copies, and verify public API/WebSocket/CORS and frontend behavior. Do not run broad network synchronization that could overwrite unrelated scanner credentials/settings.

## [2026-10-30] — Review public deployment readiness

- **Type / state:** AUDIT | DOCS / LOCAL; public go-live not ready.
- **Author / time:** Codex; 2026-10-30, Asia/Manila.
- **Request / reason:** User asked whether the SMS feature is ready for deployment; this request authorizes assessment, not publication.
- **Branch / revision:** `main`, `16b489671e3a8204a38cba25cefa976082a965fe`; SMS implementation still modified/untracked locally and uncommitted.
- **Changes / files:** Read-only release assessment; this record, operation checkpoint and aggregate evidence only. Private redacted runtime evidence retained under ignored `database-export/httpsms-deployment-readiness-2026-10-30/`.
- **Validation:** Current local health HTTP 200, database connected, SMS configuration ready; configured public API HTTP 404. Aggregate live outbox has two Delivered and one Accepted row; latest message independently reports Delivered with sent/delivered timestamps. No recipient, document body, reference or credential copied into the log. Earlier development evidence records 145 passing tests and a passing dashboard build; those were not rerun for this read-only assessment. Confirmed test receipt and native recovery rehearsal remain valid historical evidence, not public acceptance.
- **Data / configuration impact:** Read-only local database/health and existing-message provider GET only; no new SMS, retry, configuration change, database write, service restart or deployment.
- **Backup / recovery evidence:** Verified local activation recovery bundle retained. Separate physical storage remains outstanding; the user's waiver covered the prior activation only.
- **Publication / deployment:** No commit, push or publication performed. Local runtime is active; matching Vercel release and external signed-in workflow acceptance are unverified.
- **Rollback:** Documentation correction only; no runtime/data rollback needed.
- **Outstanding / next action:** Restore public backend reachability, prepare/publish a matching tested source revision, verify external signed-in workflow and phone-background delivery/status confirmation, and resolve the applicable recovery requirement before broader go-live.

## [2026-10-30] — Investigate delayed normal-workflow SMS

- **Type / state:** AUDIT | DOCS / LOCAL; delay isolated after DigiPath submission, user subsequently reported the message sent.
- **Author / time:** Codex; 2026-10-30, Asia/Manila.
- **Request / reason:** User reported slow delivery of the first normal-workflow SMS after activation.
- **Branch / revision:** `main`, `16b489671e3a8204a38cba25cefa976082a965fe`; existing local changes retained.
- **Changes / files:** This record, [setup troubleshooting](docs/HTTPSMS_SETUP.md) and [aggregate evidence](docs/httpsms-evidence-2026-10-30.json). No application/configuration change. Private diagnostic references and redacted timing/status evidence retained under ignored `database-export/httpsms-delay-2026-10-30/`; no phone numbers, document contents, keys or raw provider bodies copied into documentation.
- **Validation:** Read-only database inspection showed exactly one attempt and 2,187 ms from outbox creation to dispatch. The correlated provider message was scheduled with no sent/delivered timestamp; sender, SIM and one-attempt registration matched. This locates the observed multi-minute wait after backend submission. After being asked to open the phone app and send a heartbeat, the user reported the message sent; this does not independently establish which action resolved the wait or confirm recipient receipt. A final read-only lookup still mapped to Accepted with no sent/delivered timestamp, so provider reporting had not confirmed completion at that check. Honor's official background-launch guidance was verified; a phone background restriction is a possible cause, not established by this investigation. Evidence JSON and whitespace checks passed; no code test rerun for read-only diagnosis/documentation.
- **Data / configuration impact:** Read-only database/provider requests only. No retry, requeue, new SMS, deletion, provider setting change, local configuration change or service restart. Normal background worker remains responsible for status reconciliation.
- **Backup / recovery evidence:** No new backup needed for read-only checks; activation recovery bundle retained unchanged.
- **Publication / deployment:** Local documentation only; no commit, push or deployment.
- **Rollback:** Documentation correction only; do not resubmit a message whose provider outcome is pending.
- **Outstanding / next action:** Provider final status/recipient receipt remain unconfirmed at the last lookup. Review Honor app-launch/background settings and observe future delivery while the app is in the background; retain the original message/reference and allow read-only reconciliation.

## [2026-10-30] — Activate the verified httpSMS feature

- **Type / state:** CONFIG | SERVICE | DOCS / LOCAL; SMS enabled and running on the laptop, authenticated API verified. Public tunnel unavailable.
- **Author / time:** Codex; 2026-10-30, Asia/Manila.
- **Request / reason:** User explicitly requested activation after confirming receipt of the controlled test SMS.
- **Branch / revision:** `main`, `16b489671e3a8204a38cba25cefa976082a965fe`; existing local application changes retained.
- **Intended scope:** Inspect the stopped/running system and current schema; take fresh native database, scan, configuration and source recovery copies and verify restoration in a separate test database. Prepare activation of the existing private httpSMS configuration, start the matching local backend/dashboard as needed, and verify authenticated readiness/history and worker operation without sending another test or requeueing old rows. Respect the operation plan's backup/cutover gates. No branch change, commit or push planned.
- **Changes / files:** Changed only the private SMS enable flag in ignored `backend/.env`; started the current backend and matching local dashboard in hidden background processes. The dashboard launch uses process-only local API/WebSocket settings; frontend/private network/Pi files are unchanged. Normal server startup starts the configured SMS worker after the listener binds. Updated SMS setup/evidence and operation/deployment checkpoints; no application source edit in this activation batch.
- **Data / configuration impact:** Created the separate live `sender_sms_outbox` table and its indexes/FK. Normal existing startup filled five missing incoming-document intake-office values from their origin offices, exactly as rehearsed; all other document fields and existing tables matched the before-state. The new outbox remained empty with zero delivery attempts. No historical SMS import, manual requeue, extra test SMS, device command, seed or data reset. No business records were created by verification.
- **Backup / recovery evidence:** Fresh private bundle retained under ignored `database-export/httpsms-activation-2026-10-30/20261030T070143Z/`: native dump, all 70 scans, five configuration files, 364 source files, manifests, prior settings, activation candidate and runtime evidence. Native restore into a new separately named test database passed; all 12 original table counts/full-row fingerprints matched, and copied scans/configuration/source hashes matched. The restored startup rehearsal created only the new table and five expected backfills; all other fields/tables stayed unchanged. Main source data/files were checked unchanged immediately before live startup. Restored test copy retained with SMS disabled and no real provider key. Separate physical storage is not available or claimed.
- **Explicit rollout exception:** After the fresh native restore, full-table fingerprint comparison, 70 scan checksums and successful startup rehearsal, the user explicitly authorized proceeding with the verified local backup for this activation, waiving the plan's separate-storage-copy gate for this batch only. No separate physical/off-machine backup is claimed.
- **Validation:** Local backend HTTP 200, database ready, revision `16b489671e3a8204a38cba25cefa976082a965fe`, started `2026-10-30T07:08:31.653Z` (15:08:31 Asia/Manila); source includes retained uncommitted changes. Authenticated SMS status HTTP 200 with enabled/ready true, unauthenticated status HTTP 401, history HTTP 200 with zero rows. A two-minute existing-Admin verification token stayed in memory and was used only for read-only local requests. Dashboard HTTP 200; its proxy returned the same backend start time and authenticated SMS readiness. Browser sign-in page rendered with zero console warnings/errors; signed-in document workflow acceptance was not performed. Existing-table fingerprints and zero outbox attempts confirmed no activation/verification SMS. Prior 145 automated tests and user-confirmed real delivery remain separate; application source unchanged, so no full suite rerun. JSON and Git whitespace checks passed.
- **Publication / deployment:** Backend and matching dashboard started locally on ports 5000/5173; private activation persisted. No commit, push, Vercel publication, Pi deployment or autostart/service installation. Existing configured public API returned HTTP 404; read-only CLI inspection could not locate that configured tunnel under the saved login. No new tunnel, endpoint change, access-policy change or token/configuration synchronization performed.
- **Rollback:** Restore only the prior SMS enable flag and restart the identified backend; preserve the new outbox and all newer business writes. Do not restore an older business database merely to disable SMS.
- **Outstanding / next action:** Local SMS activation complete; use the running local dashboard for new consented workflow events. Restore the existing public tunnel under its owning account and publish/verify the matching Vercel frontend as a separate external rollout. Signed-in browser/physical Pi acceptance and a separate-storage backup remain open; the storage waiver applies only to this activation.

## [2026-10-30] — Confirm test SMS handset receipt

- **Type / state:** DOCS / LOCAL; recipient receipt confirmed by the user.
- **Author / time:** Codex; 2026-10-30, Asia/Manila.
- **Request / reason:** User answered “Yes, received it” for the single controlled integration test message.
- **Branch / revision:** `main`, `16b489671e3a8204a38cba25cefa976082a965fe`; existing local changes retained.
- **Changes / files:** Updated aggregate SMS evidence, setup guidance and operation/deployment checkpoints to record user-confirmed handset receipt. This follow-up resolves the pending recipient confirmation in the earlier test entry; its historical result is retained.
- **Data / configuration impact:** Documentation only; no SMS, provider request, database operation, configuration change or service restart. Normal sending remains disabled.
- **Backup / recovery evidence:** Not applicable to this documentation-only follow-up; prior private test recovery evidence retained.
- **Validation:** Aggregate evidence JSON parses and records confirmed handset receipt; pending items retain matching rollout/activation and running-browser acceptance. Git whitespace check passed. No application tests needed for recording user confirmation.
- **Publication / deployment:** Local and uncommitted; no push or deployment.
- **Rollback:** Revert only this receipt-confirmation documentation if a correction is needed.
- **Outstanding / next action:** The controlled backend-to-phone test is confirmed. A current backup, matching rollout, normal activation and running-browser acceptance remain pending.

## [2026-10-30] — Controlled DigiPath SMS integration test

- **Type / state:** AUDIT | SERVICE | DOCS / LOCAL; single-message integration test completed, provider reports delivery.
- **Author / time:** Codex; 2026-10-30, Asia/Manila.
- **Request / reason:** User authorized a controlled integration test and supplied the agreed recipient for exactly one message containing `DigiPath integration test`.
- **Branch / revision:** `main`, `16b489671e3a8204a38cba25cefa976082a965fe`; existing local changes retained.
- **Intended scope:** Exercise the current document/outbox model, scoped SMS API, real provider adapter and delivery reconciliation using one synthetic document in a uniquely named schema in the existing disposable test database. Queue and dispatch only its single notification; guard the provider POST against any repeat. Keep the main backend disabled, existing business queues untouched and private settings unchanged. Record only aggregate results.
- **Changes / files:** Ignored one-shot harness plus this record, [setup](docs/HTTPSMS_SETUP.md), deployment/operation checkpoints and [aggregate evidence](docs/httpsms-evidence-2026-10-30.json). No application source change in this test batch. The harness used the current wrapped document model, transactional event hook, actual SMS API router, outbox dispatch and provider adapter. Loopback API authentication was an isolated synthetic Admin fixture; this does not establish live login/browser acceptance.
- **Data / configuration impact:** Exactly one synthetic document and notification created in a new isolated test schema, one real authorized provider send request, then read-only reconciliation of that message. The main database and historical queues were not accessed; private settings remained byte-for-byte unchanged and normal sending remained disabled. No business migration, normal server restart, activation or bulk dispatch.
- **Backup / recovery evidence:** No live backup required because this test did not modify live data/configuration. Private control/recovery references, a final outbox copy and redacted evidence are retained under ignored `database-export/httpsms-controlled-test-2026-10-30/20261030T065050Z/`. After the terminal delivery result, the harness validated and removed only its exact isolated schema. No restoration was needed or rehearsed.
- **Validation:** Wrapped creation atomically produced one Paused outbox row; intentional API queueing returned HTTP 202 Queued; the normal adapter verified sender/SIM and one-attempt policy and made exactly one POST containing only the agreed test message. Result advanced from Accepted to Delivered through a read-only provider lookup; sent/delivered timestamps were recorded and document-specific history matched the database. One delivery attempt, one provider POST, no retry or broad worker start. Persistent exclusive-create POST guard prevents rerun. Private harness syntax and Git whitespace checks passed. Prior 145 automated tests remain separate; no application code changed to justify a full rerun. Recipient handset confirmation remains separate from the provider's Delivered report.
- **Publication / deployment:** Local isolated integration test only; no commit, push, frontend publication or normal backend deployment/restart.
- **Rollback:** Test process stopped and synthetic schema removed after recording the final outcome. Private recovery evidence retained; do not rerun a send. The delivered SMS/provider record cannot be recalled by a local rollback.
- **Outstanding / next action:** Recipient handset confirmation is pending. Normal activation, a current backup before matching backend/frontend rollout, and running-system browser acceptance remain separate next steps; existing queues have not been dispatched.

## [2026-10-30] — Verify httpSMS authentication and registered sender read-only

- **Type / state:** AUDIT | DOCS / LOCAL; provider configuration verified, sending remains disabled.
- **Author / time:** Codex; 2026-10-30, Asia/Manila.
- **Request / reason:** User explicitly approved using the saved private key for one read-only request to the official httpSMS phones endpoint after the earlier automatic-approval rejection.
- **Branch / revision:** `main`, `16b489671e3a8204a38cba25cefa976082a965fe`; existing local implementation changes retained.
- **Changes / files:** This completion record and current operation checkpoint only. Private environment file unchanged; no key, phone number, provider response body or FCM value copied into output or documentation.
- **Validation:** One authenticated HTTPS GET to the exact approved official phones endpoint succeeded. Provider accepted the key; exactly one registration matched the configured sender; registered SIM matched the selected SIM; maximum send attempts matched the required one-attempt policy. The private file's before/after bytes matched. Sending remains disabled. This resolves authentication/registration uncertainty from the preceding local-format check; it does not establish phone availability or DigiPath SMS delivery.
- **Data / configuration impact:** Read-only provider metadata request only; no provider-setting change, SMS, database action, local environment edit or service restart.
- **Backup / recovery evidence:** No new backup required for this read-only check; prior private recovery copies retained. No restoration claimed.
- **Publication / deployment:** Local documentation only; no commit, push or deployment.
- **Rollback:** Documentation correction only; no data/configuration rollback needed.
- **Outstanding / next action:** Reviewed matching rollout with the required current backup and a controlled DigiPath-to-phone test remain pending. The explicit permission covered the read-only verification, not activation, sends or provider changes.

## [2026-10-30] — Verify saved private httpSMS field format

- **Type / state:** AUDIT | DOCS / LOCAL; local validation complete, provider authentication unverified.
- **Author / time:** Codex; 2026-10-30, Asia/Manila.
- **Request / reason:** User asked whether their private API-key and sender configuration had been entered correctly.
- **Branch / revision:** `main`, `16b489671e3a8204a38cba25cefa976082a965fe`; existing local implementation retained.
- **Changes / files:** Read-only parsing and validation of ignored `backend/.env`; this record only. No private values copied into output or documentation.
- **Validation:** All required fields are present and unique; key is populated, not an obvious placeholder, and header/whitespace-safe; sender format is canonical Philippine international form; selected SIM and timeout meet the current adapter configuration requirements. Sending remains disabled. A proposed read-only authentication/phone-registration request was rejected before execution by automatic approval review because external use of the private credential requires explicit permission. No provider response or credential validity claimed; the configured number's ownership/registration is not established by syntax validation.
- **Data / configuration impact:** None; no environment edit, provider/network call, SMS, database operation or service restart.
- **Backup / recovery evidence:** No new backup required for this read-only check; prior private recovery copies retained.
- **Publication / deployment:** Documentation local and uncommitted; no push/deployment.
- **Rollback:** Documentation correction only; no configuration/data rollback needed.
- **Outstanding / next action:** Obtain explicit permission before using the saved key for one read-only official httpSMS phones request. Sender/SIM registration, provider retry policy and controlled DigiPath delivery acceptance remain unverified in this check.

## [2026-10-30] — Add missing private httpSMS configuration fields

- **Type / state:** CONFIG | DOCS / LOCAL; fields added and verified.
- **Author / time:** Codex; 2026-10-30, Asia/Manila.
- **Request / reason:** User could not find the API-key field in the actual backend environment file; the new fields had been added to the example and guide only.
- **Branch / revision:** `main`, `16b489671e3a8204a38cba25cefa976082a965fe`; existing local implementation retained.
- **Intended scope:** Add a clearly labelled httpSMS section with only missing fields to ignored `backend/.env`, using empty credential/sender placeholders and a disabled default. Preserve all existing bytes/parsed settings and do not display private values.
- **Changes / files:** Appended a labelled httpSMS section with five previously missing fields to ignored `backend/.env`; API-key entry is on line 41. Credential and sender fields are empty, and sending remains disabled. No application source change.
- **Data / configuration impact:** Private local field scaffolding only; no API key supplied, activation, database operation, service restart, provider request or SMS. Existing configuration bytes/values preserved; none copied into this log.
- **Backup / recovery evidence:** Prior private bytes and SHA-256 manifest retained under ignored `database-export/httpsms-env-fields-2026-10-30/1793342247950/`. Recovery copy checksum matched; restoration not rehearsed.
- **Validation:** Confirmed all five fields parse, each new assignment occurs once, all prior bytes remain an unchanged prefix and prior parsed settings match, saved bytes match the prepared result, and private/recovery paths are ignored. No application suite rerun for adding inactive fields; previous source test results remain separate.
- **Publication / deployment:** Private/local only; no commit, push or deployment.
- **Rollback:** Remove only the new section/fields using the private manifest if needed; preserve later private edits.
- **Outstanding / next action:** User to enter the API key and registered sender number privately, retaining the disabled setting until controlled integration setup; no key should be pasted into chat.

## [2026-10-30] — Remove obsolete sender-provider environment settings

- **Type / state:** CONFIG | DOCS / LOCAL; cleanup and validation complete.
- **Author / time:** Codex; 2026-10-30, Asia/Manila.
- **Request / reason:** User identified the former sender-provider block in the private backend environment file and requested its removal.
- **Branch / revision:** `main`, `16b489671e3a8204a38cba25cefa976082a965fe`; existing local httpSMS implementation changes retained.
- **Intended scope:** Remove only obsolete sender-provider/Twilio/SendGrid/Resend/email-from/webhook settings and their former heading from ignored `backend/.env`. Preserve the new httpSMS fields and every unrelated setting byte-for-byte. Do not copy environment values into this log or tool output.
- **Changes / files:** Removed the ten obsolete sender-provider/Twilio/SendGrid/Resend/email-from/webhook assignments and the former sender-notifications heading from ignored `backend/.env`. New httpSMS fields and every unrelated line/parsed setting were preserved; no application source change in this cleanup.
- **Data / configuration impact:** Private local configuration cleanup only; no activation, database operation, service restart, provider request or SMS. No environment values recorded here.
- **Backup / recovery evidence:** Previous private bytes and checksum manifest retained under ignored `database-export/sender-env-cleanup-2026-10-30/1793342114975/`. Copy SHA-256 matched the original before editing; restoration not rehearsed. Keep the private copy out of Git.
- **Validation:** Backend/scripts have no references to the obsolete names. Confirmed all obsolete assignments are gone, new httpSMS/unrelated parsed values and untouched lines are preserved, saved bytes match the prepared result, and both private file/recovery paths are ignored. No application suite rerun for removal of unused settings; the preceding 145-test source validation remains separate.
- **Publication / deployment:** Local/private change only; no commit, push or deployment.
- **Rollback:** Restore only the deleted settings from the private recovery copy if required; preserve any later private configuration edits.
- **Outstanding / next action:** Private httpSMS setup and controlled integration acceptance remain separate; no additional legacy-provider settings are needed.

## [2026-10-30] — Rebuild sender SMS with httpSMS

- **Type / state:** FEATURE | FIX | CONFIG | DOCS / LOCAL; implementation and automated validation complete, uncommitted.
- **Author / time:** Codex; 2026-10-30, Asia/Manila.
- **Request / reason:** User authorized rebuilding after confirming a successful httpSMS Android/GOMO test and correcting the SIM registration.
- **Branch / revision:** `main`, starting `16b489671e3a8204a38cba25cefa976082a965fe`; clean and aligned with local `origin/main` at start. Earlier reset is now committed; its original lifecycle entry remains historical.
- **Intended scope:** A new, separate PostgreSQL SMS outbox written atomically with document workflow changes; disabled-by-default httpSMS adapter and paced background worker; truthful provider states, bounded requests, current-consent/recipient checks, atomic attempt limits, unknown-outcome reconciliation without blind retransmission; scoped/paginated APIs and document-specific history integrated with preserved frontend. Add synthetic and disposable database/HTTP regressions and setup guidance. Existing historical sender tables are not reused or flushed.
- **Changes / files:** Added `backend/utils/sms.js`, `services/httpSms.js`, `services/smsOutbox.js` and `routes/sms.js`; a separate indexed `sender_sms_outbox` Sequelize/Prisma model; transactional document hooks and transactional new wrapped inserts. Provider validation verifies the sender/SIM and one-attempt phone policy; response/body deadlines, privacy-safe errors, one in-flight claim per row, five-attempt manual cap, paced dispatch, unknown-outcome reconciliation and distinct Accepted/Sent/Delivered states are covered. Preserved SMS UI/forms, reconnected its API adapter, added document-specific history and errors/paused/safe-retry controls, and corrected the queue toast and phone-format hint. Updated private configuration examples, JSON export table list, README/deployment/performance guidance and [setup](docs/HTTPSMS_SETUP.md); added unit and disposable PostgreSQL/HTTP regressions. [Aggregate verification](docs/httpsms-evidence-2026-10-30.json).
- **Data / configuration impact:** Source/schema definitions/examples only; tests created/dropped disposable restored-test schemas and synthetic files. No live backend restart, real SMS/provider call, business-record rewrite, private environment edit/key collection, automatic historical send, push or deployment. A redacted file-only readiness check found private activation still pending; no values recorded. The first authorized live startup will create the new table and run existing startup checks; a current native backup remains required first. Historical sender tables/rows are not reused or flushed.
- **Backup / recovery evidence:** Clean source revision is the rollback baseline. Do not run a live schema/data migration; preserve historical SMS tables and records. No new live database backup/restore claimed.
- **Validation:** All 145 distinct automated tests passed: final complete backend/startup run 98 passed, 0 failed, 0 skipped (47 regular backend, 45 PostgreSQL/HTTP, 6 startup); frontend 47 passed. Dashboard production build passed; 100 backend/startup CommonJS files parsed; diff whitespace check passed. Provider tests use mocked fetch; database/HTTP tests use disposable schemas in the guarded restored test database and temporary synthetic fixtures with teardown. Two initial integration fixtures omitted required subjects; fixed fixtures and reran successfully. Existing pg concurrent-client-query deprecation warning remains nonblocking. React review covered primitive effect dependencies, cancellation, parallel reads and loading/error/retry accessibility. No rendered-browser or DigiPath-to-real-phone acceptance performed. Prisma CLI unavailable; mirror updated, no Prisma migration/db push run.
- **Publication / deployment:** Local implementation only; no commit, push, or deployment requested.
- **Rollback:** Revert the focused source batch while keeping sending disabled; retain data and historical tables. Never restore an old business database solely to undo this feature.
- **Outstanding / next action:** Add private httpSMS key/sender/SIM settings, configure the provider phone's maximum attempts to one, then review matching rollout and perform one controlled DigiPath-to-phone acceptance. Sending stays paused until configured/enabled. User's standalone phone test is not evidence of DigiPath delivery. Do not send old queued messages automatically.

## [2026-10-30] — Remove SMS backend and preserve frontend for rebuilding

- **Type / state:** FIX | CONFIG | DOCS / LOCAL; removal and validation complete, uncommitted.
- **Author / time:** Codex; 2026-10-30, Asia/Manila.
- **Request / reason:** User requested removing the SMS backend to start again while preserving the SMS frontend.
- **Branch / revision:** `main`, starting `990a423bb66d2e454e9c88183ee8dfa5551ee0de`; existing Android implementation and audit working changes present. No new branch.
- **Intended scope:** Remove SMS provider/template/queue/retry implementation, workflow hooks, sender-outbox API routes/model/schema maintenance, obsolete SMS tests and setup settings. Preserve normal in-app notifications and frontend SMS components/forms/styles. Retain document contact/preferences as passive metadata for the preserved frontend; disconnect its SMS service from removed endpoints with explicit unavailable-send behavior. Preserve existing database records/tables and private environment files; no live data/schema reset.
- **Changes / files:** Deleted the sender notification utility, legacy model and provider tests; removed all workflow SMS hooks, outbox/resend API routes, Sequelize/Prisma sender model and startup schema maintenance, sender import/export/wipe support and provider settings from examples/test helpers. Ordinary in-app notifications remain. Preserved document contact/preferences as passive metadata; only the existing frontend API adapter changed: empty SMS history locally and an explicit unavailable error for sending. Added focused router/model/frontend regressions, updated README/deployment/current checkpoints, and marked the earlier SMS audit/probes as historical. [Aggregate evidence](docs/sms-backend-reset-evidence-2026-10-30.json).
- **Data / configuration impact:** No live business records, historical SMS rows/tables, private environment files or running services changed. PostgreSQL/HTTP tests created and removed disposable schemas/synthetic files in the restored test database only. No real SMS or gateway call. Existing private provider settings are now unused by this source; no live database migration/drop, import/export or workflow wipe was run.
- **Backup / recovery evidence:** Preserved 26 affected source files under ignored `database-export/sms-backend-reset-2026-10-30/1793331650893/`, with matching SHA-256 copies and a manifest. Frontend before-hashes cover 81 existing files; only `dashboard/src/api/documentService.js` changed, with components/forms/styles intact. Source restoration was not rehearsed; this is not a database backup.
- **Validation:** Backend: 39 passed, 0 failed, 27 opt-in checks initially skipped. Dashboard: 47 passed, 0 failed. All 27 opt-in PostgreSQL/HTTP checks then passed separately against disposable restored-test schemas; startup suite: 6 passed. Total 119 distinct passing tests. Production dashboard build passed; 94 backend/startup CommonJS files parsed; whitespace diff check passed. Two sandbox startup-readiness attempts failed because localhost fixture access returned EACCES; the unchanged suite passed outside the sandbox. A nonblocking pg concurrent-client-query deprecation warning appeared during integration. No live browser/phone/Pi acceptance claimed.
- **Publication / deployment:** Local work only; no commit, push, or deployment requested or performed.
- **Rollback:** Restore only the affected pre-removal source from the checksum manifest and remove the newly added reset tests/evidence if reverting the batch; preserve later/unrelated changes. No business database/configuration rollback is needed.
- **Outstanding / next action:** Replacement SMS backend remains future work. No source publication or restart was performed; an already running older backend is not changed by editing this checkout. Publish/restart matching frontend/backend separately when requested.

## [2026-10-30] — SMS feature audit and synthetic reproductions

- **Type / state:** AUDIT | DOCS / LOCAL; audit complete, repairs remain proposed.
- **Author / time:** Codex; 2026-10-30, Asia/Manila.
- **Request / reason:** User requested an audit of the system SMS feature.
- **Branch / revision:** `main`, `990a423bb66d2e454e9c88183ee8dfa5551ee0de`; eight existing modified files, including the uncommitted Android gateway implementation, were present at start and preserved. No branch change.
- **Changes / files:** Added `docs/SMS_AUDIT_2026-10-30.md` and synthetic probe source/output under `docs/sms-audit-evidence-2026-10-30/`. Identified eight findings: premature Sent status, ambiguous-send duplication/stuck claims, retry consent/stale-recipient bypass, non-transactional lost notifications, synchronous multi-office gateway waits, non-atomic retry cap, truncated dashboard history, and intake/provider number-validation mismatch. Four P1 and four P2; no application repair in this batch.
- **Data / configuration impact:** None. Configuration readiness inspected through a redacted file-only check; no environment contents or private records recorded. No real SMS, phone/gateway request, business database access/write, service restart, or live configuration change.
- **Backup / recovery evidence:** Not applicable for documentation and in-memory synthetic probes; no backup created or restoration claimed.
- **Validation:** Existing focused SMS tests: 7 passed. Full backend suite: 44 passed, 0 failed, 27 opt-in PostgreSQL/HTTP cases skipped. Eight added probes passed by reproducing current defects/observations using mocked storage/provider/authorization; passing probes do not mean repairs are complete. Whitespace diff check passed. Official gateway API/status guidance consulted. No real phone, carrier, SQL SMS-claim race, or production browser acceptance performed.
- **Publication / deployment:** Audit artifacts remain local and uncommitted; pre-existing source changes remain separate. No commit, push, deployment, or running-service readiness claim.
- **Rollback:** Remove this audit report/evidence and this entry if needed, preserving the prior local Android implementation/docs. No database/configuration rollback needed.
- **Outstanding / next action:** Keep delivery in outbox. Implement the proposed transactional outbox/delivery lifecycle/consent/retry repairs, then validate with disposable PostgreSQL/HTTP scenarios and separately authorized controlled phone acceptance. See the audit report for concrete repair order and limits.

## [2026-10-30] — Local Android SIM SMS gateway

- **Type / state:** FEATURE | FIX | DOCS / LOCAL; implementation and local tests complete, uncommitted.
- **Author / time:** Codex; Asia/Manila date.
- **Request / reason:** User selected sending through an always-on Android phone and its Philippine SIM/text promo instead of Twilio.
- **Branch / revision:** `main`, starting `990a423`; checkout clean and aligned with `origin/main` before this entry.
- **Intended scope:** Replace the Twilio SMS path with a local Android SMS Gateway API adapter. Configure a private LAN endpoint and credentials; retain default outbox, protected manual retries and the retry limit. Update SMS setup docs and tests with mocked provider requests only.
- **Changes / files:** Replaced Twilio SMS sending with an authenticated request to the SMS Gateway for Android Local Server API. The endpoint must be a private IPv4 LAN URL, redirects are rejected, and response bodies are not read or persisted. Recipients are limited to Philippine mobile numbers. Preserved the URL-free message, outbox default, atomic send claim and five-attempt manual retry limit. Updated environment example, retry response, deployment checklist, performance checkpoint and repair handoff. Tests mock the local gateway.
- **Data / configuration impact:** No live phone, SIM, backend environment, database, historical outbox row, or recipient data will be changed. No real SMS.
- **Backup / recovery evidence:** Source can be reverted as a focused batch; no data backup required.
- **Validation:** Focused SMS tests: 7 passed. First focused run found a private-IP validator bug (2 failed); corrected it and reran successfully. Full backend suite: 44 passed, 0 failed, 27 opt-in PostgreSQL/HTTP cases skipped. `git diff --check` passed. All gateway requests in tests used a stubbed `fetch`; no phone, network gateway, credentials or SMS were used. Android/network acceptance is pending.
- **Publication / deployment:** Source/docs/tests are local and uncommitted on `main`; user authorized implementation/tests only. No push, deployment, SMS provider call, device setup, service restart or live config change.
- **Rollback:** Revert the focused source/docs batch; keep SMS in outbox mode.
- **Outstanding / next action:** Confirm whether phone and backend laptop share a trusted Wi-Fi/LAN. Install and configure the Android gateway only after that; verify carrier terms and promo coverage. Keep outbox mode until a separately approved live test. No old queued notifications are automatically sent.

## [2026-10-30] — Multiple-office document detail layout

- **Type / state:** FIX / LOCAL; implementation and validation complete, included in the local UI commit containing this entry.
- **Request / reason:** User screenshot shows a long destination badge escaping the modal, a squeezed workflow heading, crowded delivery rows, and duplicate sender contact.
- **Branch / revision:** `main`, `73753da`; existing local startup-recovery documentation retained.
- **Intended scope:** Keep workflow summaries concise, allow location text to wrap without shrinking the heading, improve delivery/date and detail-row sizing, remove duplicate contact, and verify synthetic multi-office layouts across screen widths. No business data, backend, credential, Pi, SMS or deployment change.
- **Actual changes:** Workflow/detail location text summarizes multiple pending offices while the delivery card retains every recipient/status. Banner wraps with a stable heading; location icons do not shrink. Detail columns wrap long office names; delivery custody labels and received timestamps use separate lines. Removed the duplicate Sender Contact row. Extended the development-only delivery harness with seven synthetic destinations, six pending and one received; no real record copied into the fixture.
- **Validation:** All 46 frontend tests passed; production dashboard build passed. Synthetic browser verified modal/banner/card overflow absent at widths 390, 768, 1024 and 1280, all seven recipients and the received timestamp retained, no browser warnings/errors. Desktop proof saved in ignored `database-export/ui-layout-2026-10-30/after.jpg`. The sandbox-only preview could not be reached initially; rerunning the loopback fixture outside the sandbox resolved that check. Temporary preview server/tab stopped after validation; existing user services were not restarted.
- **Publication / recovery / outstanding:** Source and documentation are local on `main`; no push or deployment. Includes previously local startup-recovery documentation; private configurations remain ignored. Revert the focused UI change if needed; no database/file rollback required. Verify the actual record after the next frontend publication; physical Pi pairing and SMS remain separate pending work.

## [2026-10-30] — Scanner credential startup recovery

- **Type / state:** CONFIG | SERVICE / LOCAL; startup recovery validated.
- **Request / reason:** After syncing and stopping services, user reported backend startup blocked by the old weak device credential.
- **Branch / revision:** `main`, `73753da77189bfdb9834fe9a586975ca43ce6418`; checkout initially clean and aligned with local `origin/main`.
- **Intended scope:** Preserve current private configuration, apply only a coordinated strong scanner credential to local backend/network/Pi configuration copies, validate runtime and local readiness. Preserve existing database, URLs, JWT secret and device tuning. Physical Pi configuration/reconnect requires its actual update method; no hardware command or SMS.
- **Actual changes:** Applied the previously prepared strong scanner key to five ignored local files: `backend/.env`, `network.env`, `pi_ws_scanner.env`, `bridge.env`, and `raspberry_pi/.env`. All other parsed settings, including existing JWT secret, endpoints, database and device tuning, were preserved. No application source change or weakened startup guard.
- **Recovery evidence:** Previous bytes and before/after checksum manifest retained under ignored `database-export/credential-startup-recovery-2026-10-29T16-43-08-957Z/`. Configuration recovery evidence only, not a database backup; physical Pi not modified. Old weak values will still be rejected by the guard and should not be reused for normal startup.
- **Validation:** All five local copies match the strong credential; runtime validation passed. Briefly started the current backend bound to loopback port 5000: `/api/status` returned HTTP 200, ready=true, database=connected, revision `73753da`. Normal startup schema checks ran; no business-record mutation or hardware command was issued by verification. Stopped only that temporary backend afterward so the user can start it in their terminal.
- **Publication / outstanding:** User reported syncing and a Vercel build; local checkout aligns with local `origin/main` at `73753da`. No push or frontend deployment performed/independently verified in this recovery. User says physical Pi is not connected yet; copy matching private key settings to its actual runtime when connected, then verify heartbeat/scanning. User can now rerun backend start and restore port forwarding. SMS remains outbox-only. This log update is local.

## [2026-10-30] — Audit remediation: plan, implementation, tests and commits

- **Type / state:** FIX | CONFIG | DOCS | GIT / COMMITTED source; implementation and local validation complete. Final verification/handoff documentation accompanies this entry.
- **Author / time:** Codex; began 2026-10-29, local implementation verified 2026-10-30, Asia/Manila.
- **Request / reason:** User authorized comprehensive planning, execution, testing and commit of the audit repairs.
- **Branch / revision:** `main`, starting `7d0631dc534fbac9a58e9c85ade12ea731055727`; verified source committed as `d0291ff23133565d28283fcf1a430885fad657d9`. Prior audit report/evidence and changelog retained; no branch change.
- **Intended scope:** Follow `docs/SYSTEM_REPAIR_PLAN_2026-10-29.md`: insert-only creation and immutable identities; file/log/WebSocket authorization and session checks; safe print HTML/bridge targets/device configuration; transactional registration/edit/sign/archive/command admission and recoverable scan cleanup; guarded recovery/export/seed/import operations; compatible dependency remediation; focused regressions, isolated database/HTTP/browser/build checks; explicit local commit after review. SMS excluded by the user's later explicit exception below.
- **Data / configuration impact:** Planned tests use synthetic data and disposable schemas/storage. Live reconciliation begins read-only; no guessed historical repairs. Preserve existing private exports outside future Git snapshots. No production restart, Pi command, real SMS, push or deployment authorized by this entry.
- **Backup / recovery evidence:** Existing recovery artifacts retained; private export originals/copies checksum-matched and retained. No exact missing-file recovery candidate verified, and no new native live backup/restore/separate-storage check completed in this source repair. Source changes can be reverted by focused commit; preserve business records and files. See the recovery/configuration evidence below.
- **Actual changes / files:** Insert-only model creation, server document IDs, immutable identity, shared transaction context, atomic initial deliveries, locked state/custody checks, archive create/restore and device command admission/cancellation, terminal-command replay protection, and transactional document deletion. Protected file serving now checks owning-document permissions; image/PDF/download clients send scoped bearer headers and clean up previews. Office logs are scoped; WebSocket accounts/expiry/roles and command recipients are checked, with no full-document broadcast. Print markup is escaped; bridge requests require registered numeric LAN targets, reject redirects, and include response-body deadlines. Old scan files are retained rather than deleted on saves. Runtime requires strong credentials in every mode and advertises revision/start time. Added guarded PostgreSQL maintenance/reconciliation/configuration tools; removed predictable password recipes and future Git tracking of 11 private export files while preserving their local bytes/copies. Backend and dashboard dependencies/lockfiles updated; no automated major Sequelize downgrade. Updated runbooks and added synthetic/HTTP/PostgreSQL/browser regression coverage.
- **Validation:** Final regular suite: 89 passed, 0 failed, 27 opt-in cases skipped; all 27 separately passed against disposable PostgreSQL/HTTP schemas (116 distinct passing tests). Includes refusal of weak network-source scanner keys before any configuration rewrite. Production Vite 8.3.5 dashboard build passed; 95 backend/startup CommonJS files parsed; backend/dashboard npm audits both report zero vulnerabilities. Browser verified protected image/PDF rendering, expired-session denial, restored previews, and a 68-byte synthetic image download whose checksum matches the fixture. Original multi-office tests remain green. Initial sandbox readiness failure and a missing URL constructor in a VM test fixture were corrected/rerun; final checks passed. Physical Pi, native printing, four-device load and production rollout remain untested.
- **Explicit exception:** User directed that SMS (A17) be handled last in a later operation. Leave it disabled/outbox-only; no SMS implementation or real messages in this repair.
- **Recovery / configuration evidence:** Private export copies match all 11 retained local originals. Read-only reconciliation checked 85 documents: 15 absent stored files, 8 with inline covers, zero exact verified backup originals, 8 invalid custody references, 4 absent receipt timestamps with zero unambiguous event candidates, and 8 legacy queues. A private per-record manifest is under ignored `database-export/reconciliation-2026-10-29T15-32-32-188Z/`; no historical values were guessed or applied. Latest private coordinated config bundle (including previous settings) is under ignored `database-export/secure-rollout-2026-10-29T16-09-22-034Z-bd8859/`; no live configuration applied. Existing backend remained HTTP 200/ready and still lacks the new revision field, consistent with no source rollout. Temporary synthetic browser/API processes were stopped; user-owned services were left running.
- **Publication / deployment:** Source committed on `main` at `d0291ff`. [Final results](docs/SYSTEM_REPAIR_RESULTS_2026-10-29.md) and [aggregate evidence](docs/system-repair-evidence-2026-10-29/summary.json) record per-finding disposition, test boundaries, private recovery paths and release requirements; repair/performance plan checkpoints updated. No push, deployment, backend restart or physical Pi update. The documentation commit containing this entry is identifiable in Git history; no recursive self-hash commit is required.
- **Rollback:** Preserve business data/configuration and previous source revision. Keep frontend/backend attachment contracts aligned at rollout. No historical database rollback solely to undo source changes.
- **Outstanding / next action:** Review the committed handoff and schedule a separately authorized matching frontend/backend/Pi credential rollout with live role acceptance. Actual devices/native printing, historical record/original-file reconciliation, off-machine recovery and remaining measured performance phases stay pending. SMS remains the explicit user exception. Removing exports from the new snapshot does not erase Git history; assess/rotate any credentials reused from older published examples during rollout.

## [2026-10-29] — Full system audit and remaining defects

- **Type / state:** AUDIT | DOCS / LOCAL; application repairs remain PLANNED.
- **Author / time:** Codex; 2026-10-29, Asia/Manila.
- **Request / reason:** User requested a full audit for remaining errors and missing system capabilities.
- **Branch / revision:** `main`, `7d0631dc534fbac9a58e9c85ade12ea731055727`; clean checkout at start. Read-only remote check confirmed the same GitHub `main` revision. No branch change.
- **Changes / files:** Added `docs/SYSTEM_AUDIT_2026-10-29.md` and redacted aggregate evidence/reusable read-only and synthetic probes under `docs/system-audit-evidence-2026-10-29/`. Identified 18 findings/gaps, including create/upsert overwrite, default scanner-key configuration, unauthenticated scan downloads, WebSocket document disclosure, Office-wide log access, print HTML injection, early attachment deletion, archive linkage/concurrency, scanner command concurrency, backend custody checks, existing missing files/reference/timestamp/queue issues, dependency advisories, SMS outbox-only delivery, and tracked database exports. Distinguished proven behavior, source/configuration evidence, and unverified exploitation/runtime outcomes. Recorded remaining performance, production, recovery and physical-device acceptance work. No application fixes implemented.
- **Data / configuration impact:** Live database work used read-only transactions and aggregate/file-existence checks. User explicitly approved 60-second in-memory role tokens for bounded authenticated GETs. Integration writes used synthetic records in disposable schemas of the existing restored test database; teardown removed the schemas. Fault/concurrency/security probes used synthetic in-memory dependencies, intercepted bridge requests and fake WebSocket clients. No live business record, environment, persistent credential, backend/tunnel service, Pi file, or hardware command changed. Automatic review declined the separate device-key public probe; it was not executed or bypassed, and no device credential was transmitted. Report/evidence contain no credentials, private rows, scan contents or backup contents.
- **Backup / recovery evidence:** Existing ignored 28 October recovery artifacts retained. No new live backup, restore test or separate-storage verification performed in this audit. Missing attachment references require reconciliation against retained originals/backups; permanent loss was not established. Raw non-secret audit outputs retained in ignored `database-export/system-audit-2026-10-29/`.
- **Validation:** Regular suite 77 passed, 0 failed, 11 opt-in cases skipped; all 11 separately passed against PostgreSQL/HTTP (88 distinct passing tests). Production dashboard build passed. Syntax checks passed for 80 CommonJS, 23 Python, 6 PowerShell and 55 shell files; matching root/Pi Python/shell copies agreed. Ten isolated probes reproduced defects, not successful repairs. Local/public health and approved role GET checks passed; unauthenticated public scan range returned 206; sampled Office logs exposed the same 9,524 total as Admin. Read-only snapshot found 15 documents with absent stored attachments, 8 invalid custody references, 4 missing receipt timestamps, 8 legacy queues, 37 inline covers and 40 queued sender notifications. npm registry scans completed with 9 backend/11 dashboard affected package entries, including one critical entry in each; exploitability is context-dependent. Browser sign-in rendered and a synthetic missing tracking number returned a bounded error with recovered controls. Initial sandbox localhost/Bash/registry failures were resolved by authorized reruns. Actual device/motor/native-print/four-physical-device acceptance remains unverified.
- **Publication / deployment:** Audit documents/evidence are local and uncommitted. Earlier report/workflow source is now committed and on remote `main` at `7d0631d`, superseding the older entries' LOCAL publication snapshots. Published frontend assets contain report-worker and receipt-confirmation features and the configured public backend. Different local/public asset hashes alone do not establish staleness. Running backend revision and live multi-office mutations were not verified. No commit, push, restart or deployment performed by this audit.
- **Rollback:** Remove only the newly added audit report/evidence and this entry if unwanted; preserve prior application/history/data. No application or data rollback is required for the audit. Future repairs need focused regression checks and the existing operation plan's recovery/rollout process.
- **Outstanding / next action:** Review the report's prioritized repair order. First protect document creation, file access, WebSocket/log visibility, print metadata and coordinated device credentials; then make file/archive/workflow/command changes atomic. Reconcile existing data on the restored copy with a reviewed manifest and verified recovery before any live data change. Dependency remediation, SMS delivery if required, production/runbook drift and physical acceptance remain pending. Logging this audit does not authorize those repairs, data changes or publication.

## [2026-10-29] — Multiple-office delivery and explicit receipt confirmation

- **Type / state:** FIX | FEATURE / LOCAL
- **Author / time:** Codex; 2026-10-29, Asia/Manila.
- **Request / reason:** Group assessment found that only the first checked office gets a document; add a confirmation button for receiving documents.
- **Branch / revision:** `main`, `f5bfa866879c36e449055320a85f19f820e80520`; clean checkout at start. No branch change.
- **Intended scope:** Create independent deliveries to every selected office, preserve office access and per-office receipt history, and require explicit confirmation before recording receipt. Check both document and transmission send paths, approval gates, duplicate/concurrent receipt behavior, and focused regression coverage.
- **Changes / files:** Both send paths now create one transmission, timeline event, and office notification for every selected destination. `backend/utils/documentRouting.js` records a delivery group and independent receipts; the first selection remains the custody destination, and other offices receive copies. New `backend/utils/documentHandoffs.js` commits sends, receipts, and cancellation with a document row lock and one transaction, preventing conflicting sends, duplicate receipt, partial saves, or lost concurrent history. Cancellation retains other deliveries. Backend/frontend scope includes current copy recipients; SQL translation now recognizes `sendHistory` predicates instead of silently producing an unconstrained clause. Older copy access markers expire on onward sending. Approval gates cannot be bypassed by placing Mayor first in a multiple-office selection. Generic edits cannot rewrite route history or receipt identity. `dashboard/src/pages/DocumentList.jsx` restores Receive in rows/details, shows all office deliveries and receipt states, and explains custody/copies; `TransmissionList.jsx`, `App.jsx`, and new `utils/receiveDocument.js` use explicit Cancel / Confirm receipt, server-recorded identity/time, pending controls, and retryable failures. Routing/archive controls respect pending recipients. Added unit/SQL/HTTP/PostgreSQL coverage and a development-only synthetic browser harness. No dependency added.
- **Data / configuration impact:** No live record, application schema, credential, environment, backend/tunnel service, or Pi change. Integration writes used synthetic records inside a uniquely named temporary schema in the existing restored test database, then dropped that schema. Browser fixture used in-memory synthetic data only. Existing queued live deliveries were not backfilled or resent.
- **Backup / recovery evidence:** Existing operation backups retained. No new live backup needed for this source-only batch; disposable integration schemas were removed by test teardown. Screenshot retained in ignored `database-export/workflow-validation-2026-10-29/delivery-browser.jpg`.
- **Validation:** Final regular regression command (`node --test backend/test/*.test.js dashboard/src/utils/*.test.js dashboard/src/api/*.test.mjs scripts/start-all.test.js`): 77 passed, 0 failed; 11 opt-in integration cases skipped in that command and then separately all 11 passed against PostgreSQL. Integration covered both actual HTTP send handlers, notifications to all destinations, document visibility, confirmed receipt with server identity/time, receipt order, concurrent receipts/sends, duplicates, approval gates, atomic rollback, cancellation, and legacy single-office receipt. Browser verified three selected offices, second/third receipt before primary, Cancel with zero saves, synthetic failure/retry, final three receipts and custody, and visible per-office status. Production dashboard build passed. Initial obsolete queue assertion and incomplete SQL fixture were corrected; sandbox-only localhost connection/readiness failures passed when rerun with local network access. See `docs/workflow-evidence-2026-10-29.json` for aggregate evidence. These checks are synthetic acceptance, not production/four-device/Pi acceptance.
- **Publication / deployment:** Local uncommitted changes on `main`; no commit, push, deployment, or live backend restart. Prior report work was already committed at the starting revision `f5bfa86`; its deployment was not inspected here.
- **Rollback:** Before publication, reverse only this source batch while preserving earlier work and records. After any future multiple-recipient writes, finish/reconcile pending deliveries before downgrading to the old single-destination backend; keep frontend/backend contracts aligned. Do not restore an older database solely to revert source code.
- **Outstanding / next action:** Publish only when authorized, coordinate the updated backend and frontend, then verify a real three-office send and receipt with the intended roles. Existing legacy queued destinations require an explicit resend after their pending handoff is completed. Physical four-device/Pi acceptance and remaining optimization phases stay pending.

## [2026-10-28] — Large activity-report preview and printing reliability

- **Type / state:** FIX / LOCAL
- **Author / time:** Codex; 2026-10-28, Asia/Manila.
- **Request / reason:** User reported that ordinary online actions are smooth, but a roughly 490-page all-time activity preview hiccups and printing/export leaves the page stuck on Generating.
- **Branch / revision:** `main`, `4c8649e`; prior local verification-documentation changes preserved. No new branch.
- **Changes / files:** Intended scope was recorded before implementation: bounded, complete report generation and recoverable printing/export. Completed in `dashboard/src/pages/ReportsPage.jsx`, `utils/reportPdf.js`, `utils/reportWorkerClient.js`, `utils/reportExport.js`, `workers/reportPdf.worker.js`, `components/ReportPdfPreview.jsx` and report CSS. Removed the duplicate full-report DOM/measurement tree, per-second parent report recomputation and report screenshot export. Generate selectable paginated text in a background worker; snapshot filters/data/time per job, rate-limit progress, prevent overlapping jobs, and terminate the worker on cancellation/deadline. Preview renders one page at a time with direct page navigation and cleanup. Print reserves a PDF tab during the click and hands off the completed file; the user prints from that tab. PDF download reuses the prepared file. JPEG uses one canvas at a time: one-page JPG or a complete multi-page ZIP, with cancellation and an explicit archive-size limit. Added focused regression tests, synthetic fixtures and a development-only browser harness under `dashboard/test/`. Declared already-installed/locked `fflate` as a direct dependency; no package version changed.
- **Data / configuration impact:** Frontend source/tests and documentation only. Synthetic report fixtures used without account login or database access. No live records, schema, endpoints, credentials, services or Pi files changed. The user-owned main backend/tunnel remains running. Browser test downloads contain synthetic records only.
- **Backup / recovery evidence:** Existing verified database/scan/configuration backups and restored test copy retained. No data migration planned; source recovery through the existing committed checkpoint.
- **Validation:** Final frontend suite: 39/39 passed, including actual worker cancellation after progress, fresh retry, stalled seal-body deadline, failed assets, obsolete callbacks, summary/empty reports and oversized rows. Production build passed. Synthetic 10,000-row PDF: 589 pages, 1,639,972 bytes, every unique reference retained; actual caller timer continued while the worker ran. Production-built worker also generated all 10,000 records. A 4,000-word cell continued across 11 pages with no missing words and the next record intact. Rendered/visually inspected first/middle/last pages of large and oversized-row PDFs: seal, table boundaries, text, numbering and signature footer correct. Browser: complete 589-page preview, direct last-page navigation, 100,000-row cancellation and recovered controls, print handoff hint, downloaded three-page PDF containing all 30 records, three JPGs in a ZIP and one-page JPG at 918x1188. Initial Vite optional-HTML-chunk and browser UMD interop failures were corrected; final source and bundled workers passed. Offline dependency metadata lookup was unavailable; reused the existing locked package. Aggregate evidence: `docs/performance-evidence-2026-10-28/report-verification.json`; synthetic PDFs/images/screenshot retained in ignored `database-export/performance-operation-2026-10-28/report-validation/`. Screenshot alone does not establish which overlapping print/export action was pending in the original incident.
- **Publication / deployment:** Local work only; no commit/push/deployment for this fix yet. The currently published first batch remains unchanged.
- **Rollback:** Reverse this report-specific source batch while preserving earlier loading fixes, documentation and records; no database restore needed.
- **Outstanding / next action:** Review/test this local frontend fix, then include it with the existing verification documentation in the next authorized `main` commit/push and Vercel build. No commit, push or deployment performed here. Confirm the actual historical report and native PDF viewer/print dialog in the user's browser after publication; physical printing and live report acceptance were not performed. The in-app browser did not expose a separately inspectable native PDF print tab, so the handoff hint is not evidence of physical printing. Four physical devices/Pi, SQL report queries and other planned optimization phases remain pending.

## [2026-10-28] — User push and published frontend verified

- **Type / state:** AUDIT | DOCS / LOCAL verification record; application source PUSHED and updated frontend observed DEPLOYED
- **Author / time:** User synced the commits; Codex verified; 2026-10-28, Asia/Manila.
- **Request / reason:** User reported syncing and asked for the next step.
- **Branch / revision:** `main`, `4c8649eb3ede815b4c62592d10f1578a7cba08a6`, including application commit `c1ac509`; GitHub `refs/heads/main` matched exactly and the checkout was clean before this verification record.
- **Changes / files:** Verified GitHub publication, the served Vercel frontend and public read paths. Updated the log, plan and handoff only; no additional application changes, commit, push or deployment performed by Codex in this verification.
- **Data / configuration impact:** Read-only Git/public HTTP checks and a read-only database lookup for 60-second role-verification tokens. No business-record writes, account/password changes, stored tokens, Pi commands, environment rewrites or database restoration.
- **Backup / recovery evidence:** Existing verified native database dump, scan/configuration copies and restored test copy retained. No new backup required for the read-only verification; a separate-storage backup remains pending before future live data migration.
- **Validation:** GitHub main matched local `4c8649e`. Public API health returned HTTP 200 with connected database. Vercel served updated entry `/assets/index-a87e601a.js` (312,755 bytes), containing the new deadline/discovery/section-loading code, lazy document page and matching public backend origin. All five deferred document/archive/scanner/report/device-control assets returned valid JavaScript. Four concurrent role clients successfully read paginated documents and logs through the public API: Admin/Mayor 80 visible documents, sampled Receptionist 54, sampled Office 4. These are role/API checks from one client environment, not four physical devices or completed browser/Pi acceptance. Vercel's internal deployment commit/status metadata was not inspected; publication is established by the served updated assets. No unchanged application tests rerun; earlier 55-test/build results remain separate evidence.
- **Publication / deployment:** User's commits are on GitHub `main`; the new frontend is observed serving on the usual Vercel site and the matching laptop backend is publicly reachable. This confirms publication/connectivity of the first batch, not resolution of all remaining performance findings.
- **Rollback:** Retain backups and business records. If a release rollback becomes necessary, keep frontend/backend response contracts compatible; do not restore an older database dump solely to revert source code. No rollback performed.
- **Outstanding / next action:** User to refresh the usual online site, sign in, browse existing documents/scans/logs/reports and confirm behavior. Keep laptop, backend terminal and forwarding session running. Four physical devices/Pi, detailed workflow acceptance and remaining software/optimization phases are still pending. Follow-up documentation changes can be included with the next substantive batch; they do not require another frontend release for this check.

## [2026-10-28] — Forwarded backend verified before frontend publication

- **Type / state:** AUDIT | DOCS / LOCAL record; application source COMMITTED
- **Author / time:** Codex; 2026-10-28, Asia/Manila.
- **Request / reason:** User supplied the forwarded port-5000 address after starting the main backend.
- **Branch / revision:** `main`, source commit `c1ac509`; local tracking shows one unpublished commit. Follow-up log/plan/handoff edits remain separate local documentation changes.
- **Changes / files:** Verified the supplied public address and updated readiness records. No application code, endpoint setting, branch, or service configuration changed during this verification.
- **Data / configuration impact:** Health/config GETs, a browser-origin preflight, a read-only account lookup for a short-lived WS authentication check, and a public frontend asset read. No business-record writes, saved credentials, Pi commands, or database restoration.
- **Backup / recovery evidence:** Existing verified native backup, scan/configuration copies, and restored test copy retained; no new backup required for these read-only checks.
- **Validation:** Local and forwarded `/api/status` returned HTTP 200 with the expected API identity and connected database. Public config advertised the matching HTTPS API and WSS route. Vercel-origin preflight returned HTTP 204 with matching allowed origin/authorization headers. Authenticated public WS connection passed using a 60-second token kept out of logs. Current Vercel bundle contains the supplied backend origin; future-build environment settings were not directly inspected. This supersedes the earlier failed public check. No application suite rerun because source is unchanged; earlier 55-test/build results remain separate evidence.
- **Publication / deployment:** Laptop backend and public route verified. No push or new Vercel deployment performed by Codex; source `c1ac509` remains the pending application publication. These checks do not establish four-device capacity or complete the remaining software phases.
- **Rollback:** No configuration/data rollback needed for the verification. Preserve matching frontend/backend versions if a later release is reverted; do not restore the database merely to undo a source release.
- **Outstanding / next action:** Publish the tested application commit through the existing `main`/Vercel workflow and verify the resulting build and online login/document loading. Keep the laptop backend and tunnel running. Four-device/Pi acceptance and other planned optimization phases remain pending.

## [2026-10-28] — User commit verified and main laptop backend started

- **Type / state:** GIT | AUDIT / LOCAL record; application batch COMMITTED; main laptop backend RUNNING
- **Author / time:** User committed and started the backend; Codex verified; 2026-10-28, Asia/Manila.
- **Request / reason:** Verify the user's commit and backend startup before publishing the frontend.
- **Branch / revision:** `main`, `c1ac50905be6444d068ab74257f0237564b95cc2`; user commit title: Add performance audit scripts and validation summaries for 2026-10-28. Checkout was clean and one commit ahead of `origin/main` before this documentation entry; the last remote check still showed `73cf88f`.
- **Changes / files:** User committed the 57-file application/audit/test/documentation batch and ran `npm.cmd --prefix backend start`. This follow-up changes the log and plan only; no additional application code or branch created.
- **Data / configuration impact:** Main backend now uses its existing live configuration on port 5000. Standard startup database verification/backfill routines ran. This verification performed only health GETs; no separate data migration/restoration, password reset, environment rewrite, or Pi command was performed.
- **Backup / recovery evidence:** Previously verified native database dump, scan/configuration copies, and restored test copy remain in the ignored operation directory. No new backup or restore performed in this verification.
- **Validation:** Local `/api/status` returned HTTP 200 with the expected API identity and connected database. The configured public tunnel returned HTTP 404, so public availability remains unverified. Earlier isolated test services were listening on 5501/5174; their readiness does not establish main/public readiness. Application tests were not rerun for these runtime/documentation checks.
- **Publication / deployment:** Application changes committed locally on `main`; not pushed by Codex. Updated backend is running on the laptop; the matching Vercel frontend has not been deployed by this operation. No complete live-system acceptance claimed.
- **Rollback:** Stop the main backend in its user-owned terminal if required; retain data and backups. Any source rollback must keep frontend/backend contracts compatible. Do not restore an older database dump merely to stop or revert a service.
- **Outstanding / next action:** Verify the current forwarded address for port 5000 and its public visibility, then align/verify endpoint configuration before a push can publish the matching frontend. Physical Pi/four-device acceptance and other pending software phases remain separate work.

## [2026-10-28] — Initial manual browser feedback

- **Type / state:** DOCS / LOCAL
- **Author / time:** Codex; 2026-10-28, Asia/Manila.
- **Request / reason:** Record the user's report that the isolated local test feels smooth.
- **Branch / revision:** `main`, `73cf88f`; existing local application changes preserved.
- **Changes / files:** Recorded manual feedback in `CHANGELOG.md` and updated the operation plan's validation checkpoint. This records the user's observation, not a measured speedup or complete acceptance of every workflow.
- **Data / configuration impact:** Documentation only. No account, database, environment, service, Pi, or deployment change in this batch.
- **Backup / recovery evidence:** No new backup needed for documentation; previously verified native backup and restored test copy retained.
- **Validation:** User reported “i think its all smooth now” after receiving the local browser checklist. Specific roles, pages, operations, timing measurements, and concurrent-device coverage were not confirmed. Earlier 55-test/build results remain separate evidence; no application tests rerun for this documentation-only update.
- **Publication / deployment:** Local documentation only; no commit/push/deployment. No claim that the running Vercel site has these fixes.
- **Rollback:** Add a correction if later testing contradicts this feedback; preserve the original observation and test evidence.
- **Outstanding / next action:** Continue remaining workflow/preview/SQL optimization batches, then complete detailed role checks and the deferred physical Pi/four-device/public-route acceptance before rollout.

## [2026-10-28] — Start the isolated dashboard for manual browser testing

- **Type / state:** CONFIG / LOCAL; isolated test services RUNNING
- **Author / time:** Codex; 2026-10-28, Asia/Manila.
- **Request / reason:** User asked how to test the improvements; make the isolated setup accessible with a direct address and a short checklist.
- **Branch / revision:** `main`, `73cf88f`; existing local changes preserved.
- **Changes / files:** Started the guarded test backend on loopback port 5501 and dashboard on loopback port 5174. Left both available for the user's browser checks at `http://127.0.0.1:5174/`. No application source edits in this batch.
- **Data / configuration impact:** Test services use the restored database and cloned scan directory, separate device key, and outbox notifications. No live database/environment-file/public-route/Pi/hosting changes; no account passwords reset. Proxy validation used synthetic frames in the isolated relay only.
- **Backup / recovery evidence:** Existing verified native backup and restored copy retained under ignored `database-export/performance-operation-2026-10-28/`.
- **Validation:** Both ports were unused before startup; backend connected to the test database. API/config proxy, authenticated WebSocket, uploaded PDF checksum, and preview-frame rate-limit checks passed through the isolated setup. Manual authenticated screens and physical devices remain unverified.
- **Publication / deployment:** Local test services only; no commit/push/deployment.
- **Rollback:** Stop only the test backend/frontend processes. Retain test data and backups; do not overwrite or restore the live database.
- **Outstanding / next action:** User to open the test address on this laptop, sign in, check the dashboard/documents/scans/logs/reports and a clearly labeled test edit. Physical Pi remains separate and may appear offline. Services intentionally left running for the manual check; stop only these test processes when finished.

## [2026-10-28] — Defer optional page bundles and prepare later local acceptance

- **Type / state:** FIX | DOCS / LOCAL
- **Author / time:** Codex; 2026-10-28, Asia/Manila.
- **Request / reason:** Keep the backend/database on this laptop and prepare the physical four-device test for later; reduce initial browser download cost before that test.
- **Branch / revision:** `main`, `73cf88f`.
- **Changes / files:** Lazy-loaded document, archive, scanner, report and device-control pages; added Vite environment/proxy regression coverage and actual HTTP/WS/upload proxy verification. Startup now preserves existing configuration unless synchronization is explicitly requested, and reports the backend-configured public URL. Added the implementation/acceptance handoff, aggregate verification evidence, and clarified current PostgreSQL setup guidance.
- **Data / configuration impact:** Source/documentation only; no hosting migration, live environment rewrite, or Pi package deployment.
- **Backup / recovery evidence:** Verified native dump/test restore retained in the ignored operation directory. Separate-storage copy still pending before live data migration/cutover.
- **Validation:** All 55 regression tests passed; production build passed. Initial JavaScript entry is about 312 KB (approximately 91 KB gzip), down from the audited approximately 1.49 MB entry. Actual isolated Vite API/config, authenticated WS and PDF checksum checks passed. Initial proxy check could not reach the sandbox-bound Vite listener; restarting the isolated frontend with localhost access enabled resolved it. Browser automation stopped because its policy check could not verify the Windows browser URL; authenticated screen checks remain pending. Final read-only comparison verified all five live configuration files, 64 original scan hashes and 12 live table counts against backup. Disposable test fixtures were removed and isolated test services stopped.
- **Publication / deployment:** Local only; no commit/push/deployment.
- **Rollback:** Reverse this batch's source edits; keep the verified backups and completed records.
- **Outstanding / next action:** User selected laptop backend/database hosting and deferred physical acceptance. Follow docs/PERFORMANCE_IMPROVEMENTS_2026-10-28.md for later browser/device/public-route acceptance. Remaining SQL summaries/indexes/metrics, cross-record workflow guards, idle-preview work and rollout are explicitly pending; no live incident resolution claimed.

## [2026-10-28] — Existing-row update safety and scanner connection repairs

- **Type / state:** FIX / LOCAL; broader Phase 3 remains incomplete
- **Author / time:** Codex; 2026-10-28, Asia/Manila.
- **Request / reason:** Continue the approved operation; user confirmed laptop hosting remains in place and physical four-device acceptance will occur later.
- **Branch / revision:** `main`, `73cf88f`.
- **Changes / files:** Added transactional row locks for existing-record findOneAndUpdate and relevant updateOne history/counter operations; corrected $each append and previous-value return semantics. Retained presence registration across hub initialization. Added a separate authenticated 30 FPS preview-frame budget, validated device identifiers, and preserved control-request limits. Full cross-record workflow transactions, schema guards and idle-preview transport changes remain pending.
- **Data / configuration impact:** Created and removed disposable synthetic records in the restored test database; live database/configuration and all Pi Python/mechanism package files unchanged.
- **Backup / recovery evidence:** Verified ignored native dump, scan/configuration copies, and restored test copy.
- **Validation:** All 55 final tests passed. Real PostgreSQL rehearsal preserved 20 concurrent writes, 22 individual history events after a two-event append, and counter 21 after another increment. Previous-value semantics verified. Presence-before-initialization regression passed. Simulated 25 FPS over one minute left the command quota available; actual authenticated burst accepted 30 and limited the 31st. Restored table/file counts matched after fixture cleanup. No physical Pi test performed.
- **Publication / deployment:** Local only; no commit/push/deployment.
- **Rollback:** Reverse only this batch's source edits. Preserve live originals and verified backups; disposable test records use an exact generated identifier and are cleaned by the test harness.
- **Outstanding / next action:** Review and implement the remaining multi-record workflow/pending-command guards, idle/hidden preview demand and physical acceptance before marking Phase 3 complete.

## [2026-10-28] — Document payload reduction and paginated listing foundation

- **Type / state:** FIX / LOCAL; broader Phase 2 remains incomplete
- **Author / time:** Codex; 2026-10-28, Asia/Manila.
- **Request / reason:** Reduce the audited 34 MB document download and growing log requests after the loading reliability fixes.
- **Branch / revision:** `main`, `73cf88f`.
- **Changes / files:** Implemented SQL field projection with password exclusion, bounded/filterable document/log listing envelopes, metadata-only document pages, detail-on-open for scans/history and complete metadata collection for existing totals/report callers. Activity Logs uses server paging/search/filtering. New covers prefer persisted URLs; report generation excludes unused scan bodies/history. Existing inline covers remain intact.
- **Data / configuration impact:** No live cover migration or environment change. Synthetic image registration/persistence was tested against the isolated API; its exact fixture, notifications/logs and cloned-storage file were removed.
- **Backup / recovery evidence:** Verified ignored native dump, scan/configuration copies, and restored test copy from Phase 0.
- **Validation:** All 55 final tests and production build passed. Four concurrent local role clients matched scoped database IDs/totals and authorized detail access. Admin/Mayor first 50-document page: 56,244 response-body bytes; both pages covering all 80 records: 90,897 bytes. First 20-log page: 3,911 bytes with correct total 9,462. This is distinct from the original 34,170,244-byte full-record serialization measurement. Synthetic saved cover used its stored URL and downloaded bytes matched. Source-data/configuration checks and fixture cleanup passed.
- **Publication / deployment:** Local only; no commit/push/deployment.
- **Rollback:** Reverse this source batch; originals remain in the untouched live database and verified backup.
- **Outstanding / next action:** Complete SQL dashboard/report summaries, filtered report queries, server-driven document-page UI, and reviewed dry-run/rollback for legacy inline covers. Existing callers intentionally collect all metadata/log pages where complete totals are required; this preserves correctness but is not the final large-dataset design.

## [2026-10-28] — Loading reliability, independent sections, and endpoint verification

- **Type / state:** FIX / LOCAL
- **Author / time:** Codex; 2026-10-28, Asia/Manila.
- **Request / reason:** Begin the approved improvements after verifying the recovery/test checkpoint.
- **Branch / revision:** `main`, `73cf88f`; no branch created.
- **Changes / files:** Added request/body deadlines, cancellation and bounded safe-read retries; independent page-first collection commits and section retries; collection cache/deduplication/stale-response guards and targeted invalidation; verified API/WS selection independent of ICE; strict startup readiness; Vite `loadEnv`; 503 for authentication database failures; preservation of existing Pi camera tuning during network synchronization (explicit tuning opt-in required). Application shell renders before discovery completes.
- **Data / configuration impact:** Application source only. Validation uses the restored database and cloned storage. No live data normalization or endpoint/environment rewrite in this batch.
- **Backup / recovery evidence:** Verified dump, scan/configuration copies, and test restore at ignored `database-export/performance-operation-2026-10-28/`; separate-storage backup remains pending before live migration/cutover.
- **Validation:** 47 tests passed, including stalled JSON/blob bodies, cancellation, safe-read-only retries, discovery HTML rejection/recovery/deduplication, independent section loading, stale-response/session guards, ICE/WS consistency, authentication 503, and startup readiness. Production build passed. Initial test run found a test-loader syntax issue (corrected) and sandbox-denied localhost connections; the complete suite passed with localhost access enabled. Real four-device/Pi acceptance remains pending.
- **Publication / deployment:** Local only; no commit, push, or deployment performed.
- **Rollback:** Reverse this batch's source edits while preserving prior documentation and backups; no live data rollback is required.
- **Outstanding / next action:** Verify UI against the isolated running backend after payload changes. Public URL alignment awaits a reachable canonical endpoint; no existing environment files rewritten. Continue payload reduction and pagination; real devices/deployment remain pending.

## [2026-10-28] — Performance operation: backups and isolated test setup

- **Type / state:** CONFIG / LOCAL
- **Author / time:** Codex; 2026-10-28, Asia/Manila.
- **Request / reason:** User authorized beginning the performance improvement operation.
- **Branch / revision:** `main`, `73cf88f`; existing documentation changes preserved.
- **Changes / files:** Added guarded backup/restore and isolated-launch scripts, shared configurable upload storage, and storage isolation regression coverage. Created a native custom PostgreSQL dump, scan/configuration backups, and the separately named restored test database. Upload writers, file readers, and HTTP serving now share `UPLOADS_ROOT`, retaining the existing default.
- **Data / configuration impact:** Read-only production backup; created/restored `vinzons_digipath_perf_test_20261028` and cloned scan storage. Test backend uses loopback port 5501 and a separate device key. Live environment files and Pi mechanisms unchanged. No API listener or other PostgreSQL clients were connected before backup; source table counts and file hashes remained unchanged afterward.
- **Backup / recovery evidence:** Ignored `database-export/performance-operation-2026-10-28/`: `database.dump`, scan/configuration copies, scan manifest, verification and HTTP-storage verification. All 12 table counts match, including 80 documents and 9,462 logs; 64 files / 33,004,896 bytes match SHA-256 checksums. Restored test copy verified. Additional backup on separate storage remains pending before live migration/cutover.
- **Validation:** Backup/restore, all table counts, unchanged source/copy checksums, connected test health, and PDF/JPEG/PNG HTTP downloads verified. Initial backup command found the parent backup folder absent; corrected parent creation and reran successfully. Storage regression and existing test suite run before Phase 1. Four physical devices are unavailable for baseline testing.
- **Publication / deployment:** Local work only; no commit, push, or deployment authorized by this entry.
- **Rollback:** Retain backups; reverse only this batch's source edits. Stop test processes and retain the test database for inspection rather than dropping data automatically.
- **Outstanding / next action:** Test environment ready; proceed with loading fixes. Keep private files ignored and take a separate-storage copy before any live migration/cutover.

## [2026-10-28] — Change recording instructions and current-work history

- **Type / state:** DOCS / LOCAL
- **Author / time:** Codex; date recorded in Asia/Manila
- **Request / reason:** Create a log that records system changes and includes instructions for maintaining it.
- **Branch / revision:** `main`; starting revision `73cf88f`.
- **Changes / files:** Extended the existing `CHANGELOG.md` with maintenance instructions, lifecycle states, an entry template, and backfilled records for this chat's completed work. Added discoverability links in `README.md` and the operation plan. Added a narrow root `AGENTS.md` instruction requiring future coding work to maintain this log.
- **Data / configuration impact:** Documentation only. Removed plaintext database/demo-account credential values from historical entries; retained the descriptions of those past actions. This redaction does not rotate credentials or remove them from Git history.
- **Backup / recovery evidence:** Existing tracked documentation can be recovered through Git. No database backup was performed for this documentation task.
- **Validation:** Initial documentation QA identified missing recovery-information fields in two entries; corrected them before final checks. Documentation links, required logging fields, preservation of historical sections, credential redaction, and file-change scope checked. No application tests required for this documentation-only change.
- **Publication / deployment:** Local changes only; no commit, push, or deployment performed for this entry. `AGENTS.md` is a local instruction file ignored by the existing `.gitignore`; tracked documentation also contains the logging instructions.
- **Rollback:** Remove the new instruction/link sections and local `AGENTS.md` if needed; retain credential redactions and completed historical records.
- **Outstanding / next action:** Begin the operation plan with verified database/scan backups and an isolated test copy when implementation resumes.

## [2026-10-28] — Performance and deployment operation plan

- **Type / state:** DOCS / LOCAL; application work remains PLANNED
- **Author / time:** Codex; backfilled from the plan created during this chat.
- **Request / reason:** Prepare the operation while the user is away.
- **Branch / revision:** `main`, `73cf88f`.
- **Changes / files:** Created [the operation plan](docs/PERFORMANCE_AND_DEPLOYMENT_PLAN_2026-10-28.md), covering backups/restoration, request deadlines, independent loading, verified endpoints, payload reduction, targeted refreshes, concurrent-update handling, scanner transport, four-device tests, staging, cutover, and rollback. Incorporated the friend's additional loading findings.
- **Data / configuration impact:** None. Full database/scan backups, test restoration, migrations, fixes, and deployment have not started. The earlier Pi environment backup is separate from this planned full backup.
- **Backup / recovery evidence:** No data backup was performed for the planning task. Verified database/scan backups and restoration are the first pending operation checkpoint.
- **Validation:** Plan links, phase coverage, rollback section, and Markdown structure checked.
- **Publication / deployment:** Plan saved locally; not committed, pushed, or deployed.
- **Rollback:** Remove or revise the plan; no application/data rollback is needed.
- **Outstanding / next action:** Phase 0: recheck the checkout, make coordinated backups, and verify a restored test environment.

## [2026-10-28] — Four-user performance and loading audit

- **Type / state:** AUDIT / LOCAL
- **Author / time:** Codex; backfilled from the audit and saved evidence. Runtime samples were approximately 11:34–11:42 AM, Asia/Manila.
- **Request / reason:** Investigate slowness across four users/devices, sometimes on different internet connections.
- **Branch / revision:** `main`, `73cf88f`.
- **Changes / files:** Created [the full audit](docs/MULTI_USER_PERFORMANCE_AUDIT_2026-10-28.md) and [evidence/probe files](docs/audit-evidence-2026-10-28/). Confirmed oversized document payloads, global reload amplification, endpoint-discovery defects, missing request deadlines, and additional concurrency/scanner/query issues.
- **Data / configuration impact:** Read-only database queries and bounded public GET checks; no business records, application configuration, services, or Pi hardware changed. The production build produced ignored `dashboard/dist` output.
- **Backup / recovery evidence:** No full database/scan backup created during the audit; measurements were read-only.
- **Validation:** All 33 existing backend/frontend-utility/startup tests passed; production build passed. Isolated probes reproduced the reported defects. Actual Document-model JSON measured 34,170,244 bytes across 80 records; this is a serialization measurement, not captured live HTTP transfer size. A real four-device authenticated load run was unavailable because the local API was not listening and tunnel health checks failed.
- **Publication / deployment:** Report/evidence remain local and uncommitted; no application fixes deployed.
- **Rollback:** Remove the audit artifacts if no longer required; application/data state was not modified.
- **Outstanding / next action:** Implement and measure the fixes according to the operation plan; do not treat identified defects as resolved.

## [2026-10-28] — Remove the superseded experiment branch

- **Type / state:** GIT / completed locally and on GitHub
- **Author / time:** Codex; backfilled from verified Git command results in this chat.
- **Request / reason:** User requested deletion of `codex/render-local-db-experiment` after the Pi changes reached `main`.
- **Branch / revision:** Active checkout remained `main`, `73cf88f`; deleted branch tip was `e786bb4`.
- **Changes / files:** Deleted that exact local and remote branch. Before deletion, verified the nine Pi updates matched `main`. Its only file differences were two audit reports and an audit screenshot.
- **Data / configuration impact:** Git references only; no database, application configuration, Pi deployment, or `main` file changes.
- **Backup / recovery evidence:** Pi file parity with `main` was verified before deletion, and the former tip `e786bb4` is recorded here. No database/file backup was needed for this reference-only change; branch restoration was not tested.
- **Validation:** GitHub reported the branch deleted; local branch listing confirmed removal and `main` was unchanged.
- **Publication / deployment:** Remote branch deletion completed. No application deployment performed.
- **Rollback:** The former tip was `e786bb4`; restoration requires that commit to remain recoverable from repository history/reflog or another retained copy.
- **Outstanding / next action:** No further branch cleanup requested.

## [2026-10-28] — Update root Raspberry Pi package and publish on main

- **Type / state:** FIX / PUSHED
- **Author / time:** Codex; backfilled from source comparison, test results, Git history, and push verification. Commit time: **11:01:30 AM, Asia/Manila**.
- **Request / reason:** Replace outdated root Pi files with the package from `D:\VinzonsDIGIPATH-Pi` and ensure the changes are on `main`.
- **Branch / revision:** Result `main`, commit [`73cf88f`](https://github.com/ckdecodeder/VinzonsDIGIPATH/commit/73cf88fd14a7ddc85771a3431c6dd9a5e50a0328). Pi changes were initially committed/pushed by the user on the already-active experiment branch; the Pi-only changes were then applied and pushed to `main` as requested.
- **Changes / files:** Updated `digipath_hall_ys27.py`, `digipath_mechanism.py`, `digipath_tb6600.py`, both relevant Pi environment examples, and four Pi bootstrap/install/restart/USB-update scripts. This brought the newer motor/sensor handling, startup self-test, and installation fixes into the root package.
- **Data / configuration impact:** Copied the standalone `.env` into ignored root `pi_ws_scanner.env`. The runtime configuration remains local and is not included in the Git push. Website/backend application code and database records were unchanged.
- **Backup / recovery evidence:** Previous Pi runtime configuration preserved as ignored `pi_ws_scanner.before-replacement-2026-10-28.env`. This was a configuration copy, not a full database/scan backup or tested restore.
- **Validation:** All 30 mapped package files matched the standalone source after normalizing line endings; seven Python modules and 18 shell scripts passed syntax checks. Required mechanism imports and document-layer mapping passed. Lift/sort tests ran in simulation only. GitHub `main` was verified at `73cf88f` after push.
- **Publication / deployment:** Nine tracked Pi files were committed and pushed to `origin/main`. Physical Pi deployment and motor/camera operation were not performed or verified by this task.
- **Rollback:** Prior tracked baseline is `db1ba42`; restore a consistent package as a unit and validate its scanner imports before using it. Restore local Pi configuration from the preserved copy if needed. Do not overwrite subsequent user work.
- **Outstanding / next action:** Future physical deployment needs a package copy/restart and hardware validation. The audit also found that network synchronization can overwrite local Pi settings; resolve configuration alignment during the planned loading work.

---

## Historical entries

The entries below predate the current audit and are retained as historical records. Their completion/planned labels describe what was recorded at that time, not a fresh verification of today's system.


## [2026-09-30] — Phase 4: Frontend UI ✅

### FEATURE — Document Types Management Page (Admin Only)
- **New File:** `dashboard/src/pages/DocumentTypeList.jsx`
- New admin page accessible via the **Administration → Document Types** sidebar link
- Displays a table of all document types with their routing track and Mayor Approval status
- Admin can create, edit, and delete document types
- Edit/Create form includes a **toggle switch** for `requiresMayorApproval` and a **dropdown** for `routingTrack`

### FEATURE — Route Progress Stepper in Document Detail
- **File:** `dashboard/src/pages/DocumentList.jsx`
- Added a visual route progress bar inside the expanded document detail row
- Shows each office in `routePlan` as a pill-shaped badge
- **Current stop** is highlighted in primary color with a 📍 pin icon
- **Completed stops** show a ✓ green checkmark
- **Future stops** are shown in muted color
- Only displays if the document has a `routePlan` with more than one stop

### WIRED — App.jsx Plumbing
- **File:** `dashboard/src/App.jsx`
- Imported `DocumentTypeList` page and `documentTypeService` API
- Added `document-types` to the admin `ROLE_PAGES` access list
- Added three handler functions: `handleAddDocumentType`, `handleUpdateDocumentType`, `handleDeleteDocumentType`
- Added `case 'document-types'` to the admin page `renderPage` switch

---

## [2026-09-30] — Phase 3: API Updates ✅

### FEATURE — Document Types API
- **File:** `backend/routes/documentTypes.js`
- Updated the `POST /api/document-types` and `PUT /api/document-types/:id` routes.
- Safely extracts and casts `requiresMayorApproval` and `routingTrack` from the request body to ensure data integrity when admins update routing rules.

---

## [2026-09-30] — Phase 2: Mayor Gate & Route Logic ✅

### FEATURE — Mayor Gate on Document Creation
- **File:** `backend/routes/documents.js`
- Added logic in `normalizeDocumentPayload` to automatically lookup the `requiresMayorApproval` flag for the selected document type.
- If true, automatically generates a `routePlan` targeting the Mayor's office and forces the document into the Mayor's inbox with a `For Signing` status.

### FEATURE — Route Auto-Advancement
- **File:** `backend/routes/transmissions.js`
- Added logic to automatically increment `routeStep` whenever a transmission is received, moving the document to the next logical stop in the `routePlan`.

---

## [2026-09-30] — Phase 1: Database Schema Changes ✅

### FEATURE — Added Routing Fields to `DocumentType`
- **File:** `backend/models/index.js` (`DocumentTypeModel`)
- Added `requiresMayorApproval` (BOOLEAN, default: `false`) — flags a document type as needing Mayor sign-off before routing
- Added `routingTrack` (TEXT, default: `'direct'`) — defines the routing track: `direct`, `mayor`, or `sequential`
- Migration function `migrateDocumentTypeRoutingFields()` added; runs `ALTER TABLE IF NOT EXISTS` on every server start (safe to re-run)

### FEATURE — Added Routing Fields to `Document`
- **File:** `backend/models/index.js` (`DocumentModel`)
- Added `routePlan` (JSONB, default: `[]`) — ordered array of office IDs the document must visit
- Added `routeStep` (INTEGER, default: `0`) — pointer to the current position in `routePlan`
- Added `mayorApprovalCleared` (BOOLEAN, default: `false`) — flag set to `true` once the Mayor has signed/approved a document that required it
- Migration function `migrateDocumentRoutingFields()` added; runs `ALTER TABLE IF NOT EXISTS` on every server start (safe to re-run)

### Verification
- Ran `node -e "syncModels()"` — all 5 new columns applied to live PostgreSQL database successfully ✅

---


## [2026-09-30]

### CONFIG — Environment Setup
- Created `backend/.env` from `backend/.env.example`
- Set `DATABASE_URL` credentials to match the local PostgreSQL installation (credential value redacted)
- Generated secure random values for `JWT_SECRET` and `DEVICE_API_KEY`
- Set `MONGODB_URI` to `mongodb://127.0.0.1:27017/vinzons_digipath`
- Set `PORT=5000`, `NODE_ENV=development`, `HOST=0.0.0.0`

### FIX — Database Migration Script
- **File:** `backend/scripts/migrate-pg.js`
- Changed `sequelize.sync({ alter: true })` to `sequelize.sync({ force: true })`
- **Reason:** Running `npm run seed` (old MongoDB script) before `npm run migrate` created
  corrupted/partial PostgreSQL tables. The `force: true` flag drops and recreates all tables
  cleanly, resolving the "Validation error / id must be unique" crash during migration.

### MIGRATION — PostgreSQL Data Import
- Ran `npm run migrate` successfully
- Imported all collections from `dbcollections/` into PostgreSQL (`vinzons_digipath` database)
  - offices: 11 records
  - document_types: 9 records
  - users: 15 records
  - documents: 9 records
  - transmissions: 3 records
  - devices: 1 record
  - device_events: 8 records
  - notifications: 35 records
  - sender_notifications: 10 records
  - logs: 8,182 records

### CONFIG — Demo Passwords Reset
- Ran `node scripts/set-demo-passwords.js`
- Reset demo passwords for 15 accounts (credential values redacted)
- Affected demo accounts included Admin, Mayor, and Office roles; credential values are intentionally omitted

---

## [PLANNED] — Professor's Workflow Requirements

The following changes are planned and approved. They have not been implemented yet.
See `workflow_modification_plan.md` for the full technical breakdown.

### PLANNED FEATURE — Dynamic Routing Tracks (Track A / B / C)
- **Files:** `backend/models/DocumentType.js`, `backend/models/Document.js`
- Add `requiresMayorApproval` (boolean) and `routingTrack` (enum) to DocumentType
- Add `routePlan[]` (array of office IDs), `routeStep` (number), and
  `mayorApprovalCleared` (boolean) to Document
- **Purpose:** Support Direct, Mayor-Mediated, and Sequential multi-office routing

### PLANNED FEATURE — Mayor Gate on Document Creation
- **File:** `backend/routes/documents.js`
- When an Office user creates an Outgoing document, automatically check the document type
- If `requiresMayorApproval === true`, force document to Mayor's Office and lock it
  until Mayor signs it before it proceeds to the destination office

### PLANNED FEATURE — Route Advancement on Transmission Receive
- **File:** `backend/routes/transmissions.js`
- When a transmission is marked as received, auto-advance `routeStep` and update
  `currentOfficeId` to the next office in `routePlan`

### PLANNED FEATURE — Routing Preview UI on Document Form
- **File:** `dashboard/src/pages/ReceptionistDashboard.jsx`
- Show a visual preview of the routing path when a document type is selected

### PLANNED FEATURE — Route Progress Stepper UI on Document Detail
- **File:** `dashboard/src/pages/DocumentList.jsx`
- Show a horizontal stepper showing all stops in `routePlan` with the current
  `routeStep` highlighted so staff can see exactly where a document is in its journey

---

*This file is updated manually whenever a change is made to the system.*
*Add new dated entries after the instructions/template and before older dated entries. Follow the maintenance instructions at the top of this file.*
## [2026-10-30] — Philippines SMS sender and content requirements

- **Type / state:** FIX / LOCAL; implementation and validation complete, documenting for local commit.
- **Request / reason:** User plans to test the SMS feature with their Philippine SIM. Review of Twilio's current Philippines guideline found the prior SMS template included a tracking URL and deployment documentation did not specify registered alphanumeric Sender ID requirements.
- **Branch / revision:** `main`, starting `dfa2e09`.
- **Intended scope:** Keep the SMS template URL-free, support the configured registered alphanumeric sender ID, document registration before live delivery, add synthetic tests. No Twilio configuration/API request or real message.
- **Data / configuration impact:** None; outbox default and existing environment settings unchanged. No queue flushed.
- **Actual changes:** SMS templates now omit tracking URLs (retained for email only); `TWILIO_FROM_NUMBER` is documented as a registered Philippines alphanumeric Sender ID. Twilio's approximate registration lead time and requirement are documented. Test now checks that the message body has no URL and the configured sender value is used.
- **Validation:** Backend: 43 passed, 0 failed, 27 opt-in PostgreSQL cases skipped; dashboard: 46 passed, 0 failed; production Vite build passed. Synthetic Twilio tests verify registered sender value forwarding, URL omission, recipient formatting, bounded requests, redacted failures, one-at-a-time sends and outbox behavior. No credentials or real messages were used.
- **Publication / outstanding:** Commit source/docs locally on `main`; no push/deployment. Actual sender registration and one approved-recipient delivery remain operational steps. SMS stays disabled/outbox by default and the old queue will not be flushed.

## [2026-10-30] — SMS delivery completion

- **Type / state:** FEATURE | FIX / LOCAL; implementation and validation complete, committing source/docs on `main`.
- **Request / reason:** User returned after the usage reset and resumed the previously deferred SMS function.
- **Branch / revision:** `main`, starting `02c1f79`; clean checkout; four-hour Codex window reset and currently 0% used.
- **Intended scope:** Complete the existing Twilio SMS path with safe recipient normalization, bounded provider requests, privacy-safe delivery errors and protected/recoverable retry behavior. Add focused tests using a stubbed provider; no real messages, bulk sends or external service calls. Keep `SENDER_NOTIFICATION_PROVIDER=outbox` unless the user later configures Twilio themselves.
- **Data / configuration impact:** No environment credentials or existing queued sender messages changed; avoid retrying/backfilling existing outbox. No SMS sent.
- **Actual changes:** Twilio recipient validation accepts Philippine `09` mobiles and valid international numbers; requests have a 10-second default/30-second maximum and provider bodies are never persisted. Delivery rows are claimed under a lock (`Sending`) so concurrent retries send once; attempts/time are recorded, transient errors are redacted, and retries stop at five per message. Admin/Receptionist can retry visible SMS only; outbox mode remains default and will not flush old notifications. The UI explains number formats. `.env.example` and the deployment guide document configuration. No credentials were added.
- **Validation:** Backend suite: 42 passed, 0 failed; 27 opt-in PostgreSQL tests skipped because no disposable database was requested for this source change. SMS tests stub the provider and cover number formats, bounded requests, privacy-safe failures, one concurrent send claim, retry counting and outbox-only behavior. Dashboard: 46 passed, 0 failed. Production build passed. No Twilio call or real SMS sent.
- **Recovery / publication / next action:** Source rollback by focused commit revert; no database changes. Commit locally on `main`; no push or deployment. To activate later, the owner must set Twilio credentials privately, review consent/recipient and approve a single test phone; keep outbox mode until then. Legacy queued notifications require individual intentional requeue and are never automatically flushed.
