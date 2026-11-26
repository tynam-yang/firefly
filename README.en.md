# Firefly · 景天

> English · [中文](README.md)

> A little leisure, a few words — a workplace chat corner that opens with the workday and closes after hours 🍃
>
> Current version **v0.2.0**

A lightweight, minimal team chat application with a "Night Forest Firefly" dark theme and a switchable daylight theme, featuring group chats, direct messages, guest identities, message replies, image sharing, drift bottles and a wishing wall, user feedback and abuse reports, with a fully built-in admin dashboard.

## ✨ Features

- 🕯️ **Limited Availability** — Open on weekdays 8:30 – 17:30, automatically disabled after hours to keep you focused
- 🎲 **Guest Mode** — Jump in instantly with a random generated identity, no registration required
- 💬 **Groups + DMs** — Create public / private groups with join approvals; private chats auto-created with unique pair constraints
- 🖼️ **Rich Messages** — Image sharing (PNG / JPG / GIF / WEBP, ≤ 5MB), threaded message replies
- 📢 **Unread / Pin** — Conversation list shows unread count, supports pinning and hiding (auto-restore when the other side sends a new message)
- 🍾 **Drift Bottles** — Drop one line into the sea; whoever fishes it out makes it vanish from the pool, and replies arrive asynchronously. You never fish out your own bottle, unclaimed bottles sink after 7 days, and the pool size is never shown
- 🌠 **Wishing Wall** — Leave one small wish anonymously (a song, some encouragement, a bit of advice); passers-by answer voluntarily and the author can mark it fulfilled. Wishes sink after 14 days without a reply, and the wall size is never shown
- 🎚️ **Optional Entries** — "Settings" in the avatar menu hides random speed chat, drift bottles or the wishing wall; the choice follows the account, and hidden entries disappear from both the sidebar and the toolbar
- 📝 **Feedback & Reports** — Logged-in users can submit feedback or report abusive content; admins review and reply
- 🤖 **In-Group Bot** — Firefly Assistant: send check-in, heist, points, idiom-chain and riddle commands directly without @-mentioning it; mention it for small talk, time reporting, feature guide, issue collection and daily tips
- 🪙 **Points System** — Earn points from check-ins and word/riddle games, gift points, daily heist, personal rank & leaderboard
- 🛡️ **Content Moderation** — Built-in plus admin-managed blocked words, auto-masked on match; severe violations trigger backend alerts
- ↩️ **Message Recall** — Users can recall their own messages within 2 minutes; the super admin can recall any message
- 👑 **Super Admin** — Recall any message and ban any user (with IP ban) right from the chat page; numeric user IDs in the admin dashboard
- 📱 **Mobile Ready** — Fully responsive layout with iOS safe-area support and guest badges on avatars
- 🔒 **Admin Dashboard** — Numeric user IDs, user management, bans/unbans, group moderation, message monitoring, login logs (with city), bot settings, blocked-word management, and an analytics board (funnel / retention / blocked speed-chat attempts)
- 🌗 **Dark / Light Themes** — Default "Night Forest Firefly" dark green night, plus a paper-white daylight theme; one-click switch in the header, preference remembered
- 🎨 **Interaction Details** — Unified easing curves, button press feedback, popovers expanding from their trigger, hover-only scrollbars, and reduced-motion support

## 🧱 Tech Stack

| Category | Technology |
|---|---|
| Frontend | Next.js 16 (App Router) + React 19 |
| Styling | Tailwind CSS 4 |
| Icons | Lucide React |
| Database | SQLite (via Prisma ORM) |
| Auth | bcryptjs password hashing + jose JWT |
| Runtime | Node.js 20+ |

## 📁 Project Structure

```
firefly/
├── prisma/
│   └── schema.prisma          # Database schema
├── public/
│   ├── icon.svg               # Firefly mascot logo
│   └── screenshots/           # README screenshots
├── scripts/
│   └── server.sh              # start / restart / stop / status helper
├── ssl/                       # HTTPS certificates (server.pem / server.key)
├── uploads/                   # Runtime image uploads (not in git)
├── server.js                  # Custom HTTP + HTTPS server entry
├── src/
│   ├── app/
│   │   ├── page.tsx           # Landing page (brand intro + guest enter)
│   │   ├── chat/page.tsx      # Chat page (core functionality)
│   │   ├── login/page.tsx     # Sign in
│   │   ├── register/page.tsx  # Sign up (phone + real name)
│   │   ├── forgot/page.tsx    # Forgot password
│   │   ├── change-password/   # Change password
│   │   ├── admin/
│   │   │   ├── login/page.tsx # Admin login
│   │   │   └── page.tsx       # Admin dashboard
│   │   └── api/               # All backend endpoints (Next.js Route Handlers)
│   │       ├── auth/          # Sign-in / Register / Guest / Reset password
│   │       ├── conversations/ # Conversation CRUD, messages, members, announcements
│   │       ├── groups/        # Join approvals
│   │       ├── private/       # DM creation
│   │       ├── feedback/      # Feedback & report submission, image upload
│   │       ├── upload/        # General image upload
│   │       ├── work-status/   # Work-hours status query
│   │       └── admin/         # Admin-only endpoints
│   ├── components/            # Reusable components (UserAvatar, PasswordInput, ThemeToggle, etc.)
│   └── lib/                   # Utilities + Prisma Client
├── .env                        # Env vars (DATABASE_URL, AUTH_SECRET, WORK_*, etc.)
├── package.json
└── next.config.ts
```

## 🚀 Getting Started

### Prerequisites

- Node.js ≥ 20
- npm / pnpm
- Modern browser (Chrome / Edge / Safari)

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy the `.env` file and fill in the values:

```env
# Database connection (SQLite; path is relative to the prisma/ directory)
DATABASE_URL="file:./dev.db"

# Session JWT secret (required, use a random string of 32+ characters)
AUTH_SECRET="replace-with-a-random-string"

# Public site URL (used for share links, etc.)
NEXT_PUBLIC_APP_URL="http://localhost:3000"

# Admin password (used at /admin/login; if unset, a one-time random password is printed on startup)
ADMIN_PASSWORD="firefly-admin"

# Work hours (decimals supported, 8.5 means 8:30)
WORK_START_HOUR=8.5
WORK_END_HOUR=17.5
WORK_DAYS=1,2,3,4,5

# ICP filing number (optional, hidden if not configured)
NEXT_PUBLIC_ICP="陕ICP备xxxxx号"
```

### 3. Initialize the database

```bash
npx prisma db push
npx prisma generate
```

> This project syncs the schema with `prisma db push` (no migrations folder). The startup script runs both commands automatically before every start / restart, so you normally never run them by hand.

### 4. Start the dev server

```bash
npm run dev        # HTTPS 80 / 443 (needs root)
npm run dev:http   # HTTP 3000
npm run dev:alt    # HTTPS 3000 / 3443 (no sudo)
```

Access URLs (example: `dev:http`):

- User app: http://localhost:3000
- Admin dashboard: http://localhost:3000/admin/login

### 5. Production

Foreground (stops when the terminal closes):

```bash
npm run build
npm run start        # HTTPS 80 / 443 (needs root)
npm run start:http   # HTTP 80
npm run start:alt    # HTTPS 3000 / 3443 (no sudo)
```

Background daemon (keeps running after the terminal closes):

```bash
npm run start:daemon   # production HTTPS 3000 / 3443
npm run restart        # restart, defaults to production HTTPS 80 / 443 (needs root)
npm run stop           # stop
npm run status         # show status and log path
```

If the service runs on 3000 / 3443, pass the same port combo when restarting, otherwise it falls back to 80 / 443:

```bash
bash scripts/server.sh restart prod alt
```

Before every start / restart, [scripts/server.sh](scripts/server.sh) runs:

1. `npx prisma db push --skip-generate` — sync the database schema
2. `npx prisma generate` — regenerate Prisma Client
3. `npm run build` — rebuild for production (prod mode only)

You can also pass the mode and port combo explicitly:

```bash
bash scripts/server.sh start prod https   # default: HTTPS 80 / 443
bash scripts/server.sh start prod alt     # HTTPS 3000 / 3443
bash scripts/server.sh start prod http    # HTTP 80
bash scripts/server.sh start dev alt      # dev HTTPS 3000 / 3443
```

Binds to `0.0.0.0` by default, accessible from the local network.

### 6. Updating a deployment

```bash
git pull
npm install      # only when dependencies change
npm run restart
```

No manual migration or rebuild needed — the script handles both. If a change is destructive (dropping a column, altering a type), `db push` fails safely and aborts the start instead of wiping data.

## 🖼️ Screenshots

> Screenshots live under `public/screenshots/`. Replace them with your own builds.

### 🏠 Landing Page

A "Night Forest Firefly" brand page: deep forest-green night with drifting fireflies, serif headings paired with sans-serif body text, a lantern card on the right, and three feature notes — work-hours only, random guest identity, auto-close after hours. The theme toggle sits in the top-right corner.

![Home (dark)](public/screenshots/01-home.png)

Mobile:

![Home (mobile)](public/screenshots/01-home-mobile.png)

### 🌗 Dark / Light Themes

Ships with the "Night Forest Firefly" dark theme by default; one click switches to a paper-white daylight theme. The preference is stored in localStorage and restored on reload, across the landing page, auth pages, chat and admin, with no flash on first paint.

![Home (light)](public/screenshots/01-home-light.png) ![Chat (light)](public/screenshots/05-chat-light.png)

### 🔐 Sign In / Sign Up / Forgot Password

Consistent two-column layout (brand panel on the left, form on the right), collapsing to a single column on narrow screens. Inputs, buttons and error messages follow the active theme.

![Login](public/screenshots/02-login.png) ![Register](public/screenshots/03-register.png) ![Forgot](public/screenshots/04-forgot.png)

### 💬 Chat (Core Page)

Left sidebar: avatar (hover to open the settings menu) / nickname, conversation list (unread counts, member counts, pinning, hover-only actions and scrollbar).
Main area: conversation header (group name / description / today's speakers), message list with day dividers, high-contrast quote blocks, hover-reveal timestamp plus copy / quote buttons, and a composer supporting @-mentions, emoji picker, image upload and paste-to-send.

**Desktop**

![Chat (desktop)](public/screenshots/05-chat.png)

**Mobile**

Fully responsive on mobile: sidebar collapses, conversation list fills the screen, composer sits above the safe-area inset.

![Chat (mobile)](public/screenshots/05-chat-mobile.png)

### 🌙 Closed for the Night (No Chatting)

Once the workday ends, the whole chat page is covered by a "fireflies have gone back to the forest" overlay: the composer, sending and image upload are all disabled. It is not just a visual layer: the message, speed-chat and upload APIs also return 403 on the server, so calling them directly gets you nowhere. Sign-in is gated the same way — outside working hours the login API is rejected with the next opening time.

At the center sits a shareable "today's lanterns" card: how many people showed up, how many messages were sent, a daily one-liner that rotates by date, and when the lights come back on ("see you tomorrow at 8:00", "see you Monday at 8:00" after a Friday, or the day the holiday ends). The card saves as a 1200×1600 PNG in one click, ready for the group chat. The save button stays out of the way: it rises from the bottom center only while the pointer is over the card (it stays below the card on touch screens), and it never ends up in the exported image.

Open hours come from `WORK_START_HOUR` / `WORK_END_HOUR` / `WORK_DAYS`, and both the overlay and its copy follow the configuration. Statutory holidays and make-up workdays live in `src/lib/work-hours.ts` (`HOLIDAY_RANGES` / `MAKEUP_WORKDAYS`, 2026-2027 covered): holidays are closed all day, make-up weekend workdays stay open, and holidays never break a check-in streak — the next working day continues it.

![Closed for the night — no chatting](public/screenshots/07-closed.png)

### 📊 Admin Dashboard

The dark dashboard also supports light mode: user management (filters, ban/unban), group moderation, feedback & reports, risk alerts, login logs, blocked words and bot settings.

The analytics board breaks the funnel apart: daily active users, new guests, guests who spoke, completed registrations, day-1 / day-7 retention and today's check-in rate — plus a dedicated count of blocked speed-chat attempts. Every one of those is a guest who wanted a random chat and hit the sign-up wall, i.e. registration volume you are losing. The numbers come from a lightweight `AnalyticsEvent` table that stores actions and sources only, never message content.

![Admin](public/screenshots/06-admin.png)

![Analytics board](public/screenshots/08-admin-analytics.png)

## 🧩 Feature Overview

### User App

| Feature | Description |
|---|---|
| Guest enter | No registration, random "adjective + 的 + noun" nickname, one-click join |
| Sign in / up | Phone + real name sign-up, bcryptjs-hashed passwords. Guests can tick whether to keep their current identity; unticking creates a brand-new account |
| Forgot password | Reset by matching phone + real name |
| Group chats | Create public (visible to everyone) or private groups with join approvals; owners can edit name, description, visibility and approval, and publish announcements |
| Direct messages | Click an avatar to start a DM; each user pair maps to exactly one conversation |
| Messages | Text / image / reply-to; quote blocks stay legible in both themes; hover a message to see the full timestamp plus copy / quote buttons |
| Message recall | Recall your own messages within 2 minutes; the super admin can recall any message |
| Mentions | Highlighted @-mentions; typing @ suggests the assistant first |
| Group bot | Check-in, heist, points, leaderboard, idiom chain, riddles and time reporting work without @-mentioning it; mention the assistant for small talk, feature guide and issue collection |
| Points | Registered users start with 100 points; earn via check-ins/games/gifts, 5 heists per day; guests excluded |
| Themes | One-click switch between "Night Forest Firefly" dark and daylight light; preference persisted with no first-paint flash |
| Emoji & mentions | 88 built-in emojis; @-mention with member autocomplete |
| Drift bottles | Registered users drop a one-liner into the sea; whoever fishes it out removes it from the pool and can reply asynchronously. You never fish your own bottle; uncaught bottles sink after 7 days. Neither the entry nor the panel reveals how many bottles are in the pool — only unread replies are badged |
| Wishing wall | Registered users anonymously post a small wish (a song, encouragement, advice); anyone passing by may answer, once per wish per person. Authors can mark a wish fulfilled; unfulfilled wishes sink after 14 days. Neither the entry nor the panel reveals the total on the wall — only unread replies are badged |
| Feedback & reports | Submit text + screenshots, view processing status in "My Records" |
| Status indicator | Small dot next to the avatar shows work status; hover reveals countdown |
| Profile | Edit nickname, avatar and gender (male / female / unknown, defaults to unknown) |
| Settings | Hide the random speed-chat, drift-bottle and wishing-wall entries from the avatar menu; the preference is stored per account, and hidden entries disappear from the sidebar and toolbar |

### Admin

| Feature | Description |
|---|---|
| User management | Numeric user IDs in the first column, filters (guest / registered, normal / banned), ban / unban / delete (also bans the IP) |
| Group moderation | Ban groups, inspect members, delete conversations, publish announcements |
| Message monitoring | Only "extreme" content raises alerts; mild profanity is auto-filtered |
| Drift moderation | Pool / today's drops, catches, replies and pending counts; filter by status or text; take down or restore a bottle, ban its author; three reports auto-hide a bottle |
| Wishing-wall moderation | On-wall / today's wishes, replies, fulfilled and pending counts; filter by status or text; read anonymous replies; take down or restore a wish, ban its author; three reports auto-hide it |
| Feedback & reports | List view, image thumbnails, admin replies |
| Login logs | Multi-dimensional capture — browser, IP, device, screen resolution, **login city** |
| Bot settings | Master switch plus per-feature toggles: chat, games, points, feature guide, time report, issue collection, daily hint |
| Blocked words | System words are read-only; custom words can be added, edited and removed |
| Security | Admin password from env, image captcha on login, rate limiting, 12-hour JWT sessions |

## 🕒 Work-Hours Configuration

Open by default on weekdays (Mon–Fri) 8:30 – 17:30. Adjust via environment variables and restart the service:

```env
WORK_START_HOUR=8.5   # Start hour, decimals supported (8.5 = 8:30)
WORK_END_HOUR=17.5    # End hour
WORK_DAYS=1,2,3,4,5   # Weekdays, 0 = Sunday
```

Outside work hours the message API rejects sends and the UI shows "The fireflies have gone home"; the login API is closed outside work hours too. Work status (including the end-of-day countdown) is served by `/api/work-status`.

Statutory holidays and make-up workdays are listed in `HOLIDAY_RANGES` / `MAKEUP_WORKDAYS` inside `src/lib/work-hours.ts` (2026-2027 covered). The State Council publishes next year's schedule each November — add one entry then. Years not covered fall back to weekday checks from `WORK_DAYS` only.

## 📝 Database Models

Core tables: `User` (numeric auto-increment ID, gender / points / super-admin flag / UI preferences), `Conversation`, `GroupMember`, `Message`, `PrivateMessage`, `PointLog`, `UserBlock`, `BlockedWord`, `BotConfig`, `Feedback`, `LoginLog`, `IpBan`, `ModerationAlert`, `AnalyticsEvent`, `DriftBottle` / `DriftBottleReport`, `Wish` / `WishReply` / `WishReport`.

> User IDs were upgraded from cuid strings to numeric auto-increment (ID 1 is the super admin). For production migration see `scripts/migrate-user-id.mjs`; always back up `dev.db` before running it.

## 📜 License

MIT
