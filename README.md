# Stardust — Discord Infrastructure Platform

> Powerful tools for better Discord communities.

Stardust is a multi-purpose Discord bot with a full web dashboard. Moderation, AutoMod, tickets, per-server economy and levels, a Discord-native shop, giveaways, partnerships, reaction roles, birthdays, reward ranks and 80+ slash commands — all configurable from one place.

---

## 🌐 Live

- **Website:** https://zishutron.github.io/Stardust-discord-bot/
- **Backend API:** https://stardust-bot.onrender.com
- **Support server:** https://discord.gg/Xhh5r2UM5C

---

## ✨ Features

### Moderation & safety
- **Moderation** — kick, ban, timeout, warn, purge, role management. Every action is stored as a numbered **case** (dashboard → *Mod Actions* lets you warn / timeout / kick / ban and browse cases).
- **AutoMod** — blocked words, invite/link filter, spam. Per-word **punishments**: delete, warn, timeout, kick or ban, with an optional DM warning to the member.
- **Logs** — message edits/deletes, joins/leaves, role & channel changes to a log channel of your choice.
- **Level-gated media** — only let members who reached a level post images/links.

### Community
- **Welcome & Leave** — rich image cards, custom messages, optional DM.
- **Auto-Role** — roles given automatically on join (separate roles for humans and bots).
- **Reaction Roles** — role panels on any message; post a panel from the dashboard.
- **Birthdays** — based on the member's Discord account-creation anniversary; announcement channel, message and birthday role.
- **Tickets** — deployable panel, staff claim, transcripts.
- **Confessions**, **Bump reminders**, **Giveaways** (multi-winner, the result pings the winners *and* the host).
- **Partnerships** — see below.

### Levels, ranks & economy (all per server)
- **Levels** — XP per message, level-up card, rank card showing the member's position and **reward tier**. Cards show the *server's* name.
- **Level Roles** — roles awarded automatically at chosen levels.
- **Reward Ranks** — a 16-tier ladder (Bronze → Legend and beyond) with an optional **announcement channel** (`/rank-channel`) for promotions.
- **Economy** — daily reward, chat wages, `/gift-coins`, leaderboard. Balances are separate for every server.
- **Shop** (`/shop`) — an interactive panel inside Discord: category select, item select, pagination and Buy → Confirm. 39 default rare items (300,000 – 25,000,000 coins, Rare → Divine). Bought badges are appended to the member's nickname.
- **Inventory** (`/inventory`) — Wear / Remove / Remove all; the maximum number of worn badges is configurable (default 3). `/buy` supports autocomplete. Role-type items are supported.
- Fully editable from the dashboard **Shop** page (add / edit / delete items, prices, rarity, emoji, role).

### Fun
- **Anime GIF commands** — `/hug /kiss /slap /pat /cuddle /poke /bite /tickle /wave /dance /cry /highfive` (nekos.best / waifu.pics).
- `/serve` food GIFs, `$m` / `$w` anime & character lookup (AniList), RPS, Tic-Tac-Toe, Slap Fight, polls, reminders, AFK, quotes, embed builder.

### Partnership auto-mode
Set a **partnership channel** (dashboard → *Partnerships*) and switch **Auto mode** on. When a member with *Manage Server*, *Administrator* or the partner role posts a Discord invite in that channel, Stardust verifies the invite, posts a clean partner embed, adds points and logs it. Invite codes are case-sensitive and are verified exactly as posted. If another partnership bot is active in the same channel, both will reply — disable one of them.

### Command control
Dashboard → *Commands* lets you turn any command on/off per server (also enforced for slash commands). The public command browser lists **84 commands**.

---

## 📁 Project Structure

### Public site (GitHub Pages)

```
/
├── index.html              # Homepage
├── features.html           # Detailed features page
├── commands.html           # Public command browser (search + filters)
├── docs.html               # Documentation (sidebar + FAQ)
├── status.html             # Live system status
├── support.html            # Support / contact
├── terms.html              # Terms of Service
├── privacy.html            # Privacy Policy
├── 404.html                # Custom 404 page
├── dashboard.html          # "Your Servers" selector
├── server.html             # Per-server dashboard
│
├── style.css               # Core design system (dark + light)
├── pages.css               # Inner pages styles
├── dashboard.css           # Server selector styles
├── server.css              # Server dashboard styles
│
├── app.js                  # Landing page behavior (theme, drawer, toasts)
├── api.js                  # Centralized API client
├── dashboard.js            # Server selector logic
├── server.js               # Server dashboard core
├── modules.js              # Dashboard module pages (AutoMod, Levels, Shop, ...)
│
├── robots.txt
├── sitemap.xml
└── README.md
```

### Backend (Render)

```
main.py                     # Discord bot + Flask API (single file)
requirements.txt
```

---

## 🖥️ Dashboard

`dashboard.html` lists your servers with three tabs — **Add Stardust**, **Manageable**, **All**. *Add Stardust* is the default; if every server already has the bot it switches to *Manageable* automatically. On mobile, the server dashboard has a **Your Servers** button next to the menu and in the sidebar above *Documentation*.

Pages inside `server.html`: Overview, AutoMod, Welcome, Auto-Role, Reaction Roles, Birthdays, Levels, Level Roles, Reward Ranks, Economy, **Shop**, Tickets, Giveaways, Partnerships, Logs, Mod Actions, Embeds, Commands, Settings.

---

## 🔧 Frontend Architecture

- **Themes:** dark (default) + light, saved in `localStorage`
- **Fonts:** Inter, Instrument Serif, JetBrains Mono
- **Auth:** Discord OAuth2 via backend `/api/login`; session cookie is `HttpOnly` + `SameSite=None`, the frontend never holds tokens
- **API client:** everything goes through `api.js` (credentials on every request, `{ success, data } / { success, error }` shape, friendly network errors)

---

## 🚀 Local Development

```bash
git clone https://github.com/zishutron/Stardust-discord-bot.git
cd Stardust-discord-bot
python -m http.server 8080     # or: npx serve .
```

Open http://localhost:8080. The frontend talks to the deployed Render backend by default (configurable in `api.js`).

---

## 🔐 Backend Environment Variables (Render)

| Variable | Purpose |
|---|---|
| `DISCORD_TOKEN` | Bot token |
| `DISCORD_CLIENT_ID` | OAuth client ID |
| `DISCORD_CLIENT_SECRET` | OAuth client secret |
| `OAUTH_REDIRECT` | `https://stardust-bot.onrender.com/api/callback` |
| `FRONTEND_URL` | `https://zishutron.github.io` (no path, no trailing slash) |
| `SESSION_SECRET` | Long random string (32+ chars) |
| `SUPABASE_URL`, `SUPABASE_KEY` | Persistent storage (or `MONGO_URI` for MongoDB). Keep the key **only** in Render env vars — never in GitHub or the frontend |
| `GIPHY_API_KEY` / `TENOR_API_KEY` | *Optional* — better `/serve` food GIFs (falls back to nekos.best) |

---

## 🧭 Deployment Checklist

**Backend (Render):** New → Web Service → Build `pip install -r requirements.txt` → Start `python main.py` → set the env vars above. Verify `https://stardust-bot.onrender.com/api/health` returns `bot_ready: true`. (Free tier sleeps after ~15 min; first request can take 20–30 s.)

**Frontend (GitHub Pages):** push all site files to the repo root → Settings → Pages → Deploy from branch `main`, folder `/`. When updating, replace **every** changed file (HTML, CSS and JS together).

**Discord Developer Portal:**
- OAuth2 → Redirects: add `https://stardust-bot.onrender.com/api/callback`
- Bot → Privileged intents: Presence, Server Members and Message Content — all **ON**
- Invite scopes `bot` + `applications.commands`; Administrator, or at least Manage Server / Roles / Channels / Messages, Kick / Ban / Moderate Members, Send Messages, Embed Links, Attach Files, Add Reactions, Manage Nicknames (needed for shop name badges)

**Post-deploy checks:** health endpoint OK → login redirects back and dashboard lists servers → `stardust_session` cookie is `Secure`, `HttpOnly`, `SameSite=None` → server dashboard tabs load.

---

## 🛠️ Troubleshooting

| Problem | Fix |
|---|---|
| "Backend unavailable" | Render free tier asleep — wait 30 s; check `/api/health` |
| Login loops to homepage | `FRONTEND_URL` has a slash/path, or `OAUTH_REDIRECT` doesn't match Discord exactly |
| "No permission" on a server | You need *Manage Server* / *Administrator*; if the bot isn't there use **Add Stardust** |
| Bot offline | Check Render logs, `DISCORD_TOKEN`, and the three privileged intents |
| Slash commands missing | Re-invite with `applications.commands`; wait a minute after a restart |
| Partnership says "invalid or expired" | Update to the latest `main.py` (invite codes are case-sensitive); make sure the invite really is valid and not expired |
| Partnership does nothing | Partnership channel + Auto mode must be saved in the dashboard; poster needs Manage Server / partner role |
| Name badge not applied | Bot needs *Manage Nicknames* and its role above the member (the server owner's nickname can't be changed) |
| Layout looks broken after update | One of HTML/CSS/JS was not replaced — upload all changed files and hard-refresh |
| Settings reset after redeploy | Persistence isn't configured — set Supabase (or Mongo) env vars |

---

## 📞 Support

Join the support server: https://discord.gg/Xhh5r2UM5C

## 📄 License

© 2026 ZISHU TRON. All rights reserved. Stardust is a product of ZISHU TRON. The site and dashboard are original works. The bot operates under Discord's Terms of Service and Developer Policy.
