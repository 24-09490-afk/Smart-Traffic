# Smart Adaptive Traffic Light Management System

A **frontend-only** web application: HTML + CSS + vanilla JavaScript, with data kept in the browser's **LocalStorage**.
There is no Node.js server, no Express, no MySQL, no PHP and no XAMPP. Open it in a browser or host it on GitHub Pages.

## Run it

**Option 1 – just open it.** Double-click `index.html` (or `frontend/dashboard.html`). It works from `file://`.

**Option 2 – any static file server** (optional, closest to GitHub Pages):
```bash
python -m http.server 8000      # then open http://localhost:8000/
```

## Pages
| Page | File |
|---|---|
| Dashboard | `frontend/dashboard.html` |
| Traffic Light Simulation (four-way intersection, adaptive timing, emergency priority) | `frontend/simulation.html` |
| Traffic Analytics (monitoring, history chart, per-direction breakdown) | `frontend/analytics.html` |
| Emergency Vehicle Management (event history, search, filter) | `frontend/emergency.html` |
| System Settings (vehicle generation rate) | `frontend/settings.html` |
| Admin Dashboard & Logs/Reports | `frontend/admin.html` |

The simulation saves a traffic snapshot every 10 seconds while it is running, and an emergency event each time an
ambulance / fire truck enters. The dashboard, analytics, emergency and admin pages refresh automatically when new data is saved
(including when the simulation runs in a different tab).

**Admin → Reports:** *Export CSV report*, *Backup JSON*, and *Clear data* replace what used to require a database tool.

## Project structure
```
Smart_Traffic_Management_System/
├── index.html                  redirects to frontend/dashboard.html (so a GitHub Pages root URL works)
├── .nojekyll                   tells GitHub Pages to serve files as-is
├── frontend/
│   ├── index.html  dashboard.html  simulation.html  analytics.html  emergency.html  settings.html  admin.html
│   ├── css/    site.css (layout)   style.css (simulation)
│   └── js/
│       ├── storage.js          centralized storage manager  -> window.TrafficStorage  (ALL data access goes through this)
│       ├── utils.js            formatting / escaping helpers
│       ├── layout.js           sidebar, top bar, footer, storage status, clock
│       ├── simulation.js       the traffic simulation
│       ├── hardware.js         ESP32 / ESP32-CAM integration seam (not connected - see below)
│       └── pages/              dashboard.js analytics.js emergency.js settings.js admin.js
└── tests/run-tests.js          optional developer checks (needs Node 18+, no npm install)
```
All paths are relative; nothing refers to `localhost`, `/api`, or any server.

## How data is stored
`frontend/js/storage.js` exposes `window.TrafficStorage`. Keys in LocalStorage (prefix `smartTraffic.v1.`):

| Key | Contents |
|---|---|
| `traffic` | traffic snapshots (system state, mode, waiting, passed, emergency flag, time, and 4 per-direction rows) |
| `emergency` | emergency vehicle events (vehicle type, direction, movement, status, time) |
| `settings` | `{ vehicle_rate }` (0 – 2 vehicles/second) |
| `meta` | running counters (id sequence, total snapshots, peak waiting, totals) so statistics stay correct when old history is trimmed |

API: `saveTraffic`, `getTraffic(limit)`, `saveEmergency`, `getEmergency(limit)`, `saveSettings`, `getSettings`,
`getStatistics`, `exportAll`, `clearAll`, `health`, `onChange(callback)`.
Validation rules from the old backend (4 directions required, valid vehicle types/directions, rate between 0 and 2) are kept.

Things to know about browser storage:
- Data is **per browser, per device, per site address**. `http://localhost:8000` and `https://you.github.io/...` are different sites and do not share data.
- Clearing the browser's site data deletes the records. Use **Admin → Backup JSON / Export CSV** to keep a copy.
- The newest 1,000 traffic snapshots and 500 emergency events are kept (LocalStorage is limited to roughly 5 MB). Older entries are dropped; the totals on the dashboard still count them.
- If the browser blocks LocalStorage (some private modes), the app keeps working with in-memory storage, and the top bar / settings page say **"memory only"**.
- The admin page has no login. It is a static demonstration page, not access control.

## Deploy on GitHub Pages
1. Create a new repository on GitHub (e.g. `smart-traffic-system`).
2. Upload **the contents of this folder** so that `index.html`, `.nojekyll` and the `frontend/` folder are at the **root** of the repository
   (drag-and-drop in the GitHub web UI works, or `git add . && git commit -m "Initial commit" && git push`).
   Make sure the hidden `.nojekyll` file is included.
3. In the repository go to **Settings → Pages**.
4. Under **Build and deployment → Source**, choose **Deploy from a branch**, select branch **main** and folder **/ (root)**, then **Save**.
5. Wait a minute or two. The site appears at `https://<your-username>.github.io/<repository-name>/`.

The root `index.html` redirects to `frontend/dashboard.html`, so that URL opens the dashboard.
Use the **Live Simulation** page first to create some data. The other pages fill in from it.

## Hardware integration (ESP32 / ESP32-CAM) – not connected yet
The application currently runs entirely on **simulated vehicle data**. LocalStorage cannot communicate with ESP32 hardware;
it is only storage inside the browser. Connecting real devices needs a transport between the device and the page, which is **not** included:

| Option | Notes |
|---|---|
| **Web Serial** (ESP32 over USB) | Works on HTTPS pages (GitHub Pages) in desktop Chrome/Edge. No server needed. |
| **MQTT over secure WebSocket (`wss://`)** | The ESP32 publishes to a broker; the page subscribes. Needs a broker you run or rent. |
| **Gateway / bridge service** | A small separate service (on a PC, Raspberry Pi or cloud) that the page calls over HTTPS. Needed for ESP32-CAM image/vehicle-detection processing. |

Important: a page served from GitHub Pages (`https://`) **cannot** call an ESP32 at a plain `http://` address or `ws://` socket
(browsers block this as mixed content). Plan on one of the options above.

The code is already structured for it: `frontend/js/hardware.js` defines `window.HardwareBridge` with
`ingestSnapshot(payload)` and `ingestEmergency(event)`. These write to the same storage the simulation uses, so any readings
you feed in appear on the dashboard, analytics, emergency and admin pages without further changes. Today `HardwareBridge.status()`
reports "not connected".

## Tests (optional)
```bash
node tests/run-tests.js
```
Runs 14 checks: storage behaviour (save/retrieve, statistics, limits, trimming, corrupt data, quota, export/clear, blocked LocalStorage),
no leftover backend/PHP/`localhost` references, every link and script path exists and is relative, and every element id used by
the page scripts exists. Only developers need this; the application itself does not use Node.js.

## What changed from the Node.js / MySQL version
Removed: `backend/` (Express server, routes, controllers, models, middleware, scripts, tests), `database/database.sql`,
`package.json`, `package-lock.json`, `.env.example`, `node_modules`, and `frontend/js/api.js` (all `fetch('/api/...')` calls).
Added: `storage.js`, `utils.js`, `hardware.js`, the Admin export/clear buttons, the root `index.html` + `.nojekyll`, and `tests/`.
Pages, navigation, colours, charts, tables, simulation logic and responsive layout are unchanged apart from wording that mentioned MySQL / Node.js.
