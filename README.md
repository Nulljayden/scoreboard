# 🏆 Scoreboard

A self-hosted web app (installable on your phone like a real app) for couples or friends to **track things together, compete on the stats, and celebrate achievements**.

- **Phone first.** Big buttons, a bottom tab bar and a one-tap ➕ log sheet for quick check-ins.
- **Computer.** A sidebar layout, wide multi-column stats, and an advanced **Search & export** page (filters, sorting, CSV download).
- **Simple setup.** A single container with no external database. Everything lives in one SQLite file in `./data`.

## Features

| Area | What you get |
|---|---|
| **Profiles** | Username + PIN only (no email). Emoji avatar, color, bio. |
| **Connections** | Search people by username, send/accept requests, name your connection ("Team Us 💕"). You can have several. |
| **Topics** | Templates: **Exercise, Language learning, Research, Reading, Study/skill, Mindfulness, Daily habit, Custom** (your own up to 4 metrics). Each one has an optional **goal** (each person, or a combined team total), a **start date** and a **deadline**. |
| **Home** | Head-to-head score (topics led this week), quick-log buttons, today's check-in, scoreboard bars, a 14-day activity chart, a minutes "race", streaks, goals with pace, steps rings, recent achievements. **Every widget can be toggled and reordered** (Settings → Home widgets). |
| **Stats** | Per topic: today/week/30 days/all-time per metric, averages, best day, trend vs the previous 30 days, current & longest streak, active days, a calendar heatmap, daily and running-total charts (7d/30d/90d/1y), and a 👑 on whoever leads each stat. There's also an overall "who's ahead" tally. |
| **Achievements board** | Auto badges (first log, 3/7/14/30/50/100/200/365-day streaks, totals milestones, 10k-step days, goals hit, roadmap stages). You can also post your own wins. Add **emoji reactions**, **comments** and **GIFs**. |
| **Exercise** | Exercise time, calories, steps, distance, activity type, a built-in timer, streak calendar. **Step/workout sync** from iPhone/Apple Watch (Shortcuts) or Android (automation app). |
| **Language learning** | Pick from 29 spoken languages, or **ASL/BSL**. The server **downloads a learning plan**: the 5,000 most-used words, ordered by frequency, from the open [FrequencyWords](https://github.com/hermitdave/FrequencyWords) project. You then follow a **6-stage roadmap** (A1→C1) of vocabulary blocks plus skill tasks with resource links, and do **spaced-repetition flashcards** that log minutes and words learned automatically. The daily new-word pace increases on its own if you set a words goal with a deadline. |
| **Themes** | Light/dark/auto plus an accent color. Chart colors stay fixed (you = blue, partner = orange) so they're always easy to tell apart. |

## Deploy

GitHub Actions builds a ready-made image on every push: `ghcr.io/nulljayden/scoreboard:latest` (amd64 + arm64). You never have to build it yourself.

### TrueNAS SCALE (Install via YAML)

1. Create a dataset for the data, e.g. `/mnt/tank/apps/scoreboard`.
2. **Apps → Discover Apps → ⋮ (top right) → Install via YAML**.
3. Paste [`truenas-app.yaml`](truenas-app.yaml), change the volume path and timezone, then save.
4. Open `http://<truenas-ip>:47823`.

To update: in Apps, stop and start the app (it pulls `:latest` each start), or use **Update** if offered.

### Any Docker host (Compose)

```bash
curl -O https://raw.githubusercontent.com/nulljayden/scoreboard/main/docker-compose.yml
```

```bash
docker compose up -d
```

Then open `http://<server-ip>:47823`.

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `47823` | Listen port inside the container |
| `DATA_DIR` | `/data` | SQLite DB + downloaded language plans |
| `TZ` | UTC | Fallback timezone. Browsers send their own local date, so streaks follow each phone's day. |
| `ALLOW_SIGNUP` | `true` | Set `false` once everyone has a profile |
| `GIPHY_API_KEY` | – | Optional. Enables GIF **search** on the Board (free key at developers.giphy.com). Without it, people can still paste GIF links. |

### HTTPS (recommended)

Put it behind your usual reverse proxy (Nginx Proxy Manager, Traefik, Caddy…) with a certificate. Phones only enable the full "installed app" experience (offline shell, service worker) over **HTTPS**. Over plain HTTP the app still works and can still be added to the home screen. Session cookies are marked `Secure` automatically when the proxy sends `X-Forwarded-Proto: https`.

**Backups:** stop the container, then copy `./data` (or snapshot the dataset).

## Installing on phones

- **iPhone:** Safari → Share → *Add to Home Screen*
- **Android:** Chrome → ⋮ → *Install app*

## Phone home-screen widgets

Put scores, streaks, steps, goals and **fun stats** (couple streak, marathons walked, "farther than London → Paris", pizza slices burned, biggest day ever…) on your home screen. Setup lives in **Settings → Home-screen widgets**, which also has a live preview.

- **iPhone (home + lock screen):** install the free **Scriptable** app, tap *Copy iPhone widget script* in Settings, paste it into a new Scriptable script, then add a Scriptable widget. The widget's *Parameter* picks the view: `score`, `streaks`, `steps`, `goals`, `fun`, `topics`, `couple`, `dashboard` (blank = automatic).
- **Android:** use any "website widget" app with your widget link (`/widget.html?token=…&view=…`), or build a native-looking widget in **KWGT** with `$wg("<data URL>", json, ".flat.me_score_week")$`.
- Widgets use a separate **read-only** token, which you can reset anytime.

## Step & workout sync

Browsers can't read Apple Health or Android Health Connect, so the phone pushes the numbers. Each user has a private sync URL in **Settings → Step & workout sync**:

```
POST /api/ingest/health?token=<your token>
{"steps": 8432, "calories": 410, "minutes": 35, "distance": 6.2, "date": "2026-12-04"}
```

All fields are optional, and `date` defaults to today. Each sync **replaces** that day's previous sync, so running it hourly never double-counts. Step-by-step iOS Shortcut and Android instructions are on the settings page.

## Development

Requires Node 22.13+. There are no `npm install` steps and no dependencies.

```bash
npm run dev
```

```
server/            API (plain Node http + built-in node:sqlite)
  index.js         routes
  stats.js         streaks, totals, leaders, goals
  achievements.js  badge rules
  languages.js     language catalog, plan download, roadmap
  templates.js     topic templates
public/            PWA (vanilla JS modules, no build step)
```
