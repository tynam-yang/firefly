# Firefly · 萤火虫

> English · [中文](README.md)

> An online chat tool for the workplace — light up at sunrise, rest at sundown 🕯️

A lightweight, minimal team chat application featuring group chats, direct messages, guest identities, message replies, image sharing, user feedback and abuse reports, with a fully built-in admin dashboard.

## ✨ Features

- 🕯️ **Limited Availability** — Open on weekdays 8:30 – 17:30, automatically disabled after hours to keep you focused
- 🎲 **Guest Mode** — Jump in instantly with a random generated identity, no registration required
- 💬 **Groups + DMs** — Create public / private groups with join approvals; private chats auto-created with unique pair constraints
- 🖼️ **Rich Messages** — Image sharing (PNG / JPG / GIF / WEBP, ≤ 5MB), threaded message replies
- 📢 **Unread / Pin** — Conversation list shows unread count, supports pinning and hiding (auto-restore when the other side sends a new message)
- 📝 **Feedback & Reports** — Logged-in users can submit feedback or report abusive content; admins review and reply
- 🤖 **In-Group Bot** — Firefly Assistant: small talk, time reporting, feature guide, issue collection, daily tips
- 🪙 **Points System** — Earn points from check-ins and word/riddle games, gift points, daily heist, personal rank & leaderboard
- 🛡️ **Content Moderation** — Built-in plus admin-managed blocked words, auto-masked on match; severe violations trigger backend alerts
- ↩️ **Message Recall** — Users can recall their own messages within 2 minutes; the super admin can recall any message
- 👑 **Super Admin** — Recall any message and ban any user (with IP ban) right from the chat page; numeric user IDs in the admin dashboard
- 📱 **Mobile Ready** — Fully responsive layout with iOS safe-area support and guest badges on avatars
- 🔒 **Admin Dashboard** — Numeric user IDs, user management, bans/unbans, group moderation, message monitoring, login logs (with city), bot settings, blocked-word management
- 🌙 **Flat & Friendly UI** — Firefly mascot logo, soft warm-yellow palette, clean and youthful interface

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
irefly/
├── prisma/
│   └── schema.prisma          # Database schema
├── public/
│   └── icon.svg               # Firefly mascot logo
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
│   ├── components/            # Reusable components (UserAvatar, PasswordInput, etc.)
│   └── lib/                   # Utilities + Prisma Client
├── .env                        # Env vars (DATABASE_URL, ADMIN_PASSWORD, NEXT_PUBLIC_ICP)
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
# Database connection (SQLite by default, no extra setup needed)
DATABASE_URL="file:./prisma/dev.db"

# Admin password (used at /admin/login, defaults to firefly-admin; please change it)
ADMIN_PASSWORD="firefly-admin"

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

Brand intro featuring the firefly mascot, the app slogan "light up at sunrise, rest at sundown", and three feature cards — limited work-hours availability, random guest identity, auto-disable after hours.

![Home](public/screenshots/01-home.png)

### 🔐 Sign In / Sign Up / Forgot Password

Consistent two-column layout (brand panel on the left, form on the right), collapses to a single column on narrow screens.

![Login](public/screenshots/02-login.png) ![Register](public/screenshots/03-register.png) ![Forgot](public/screenshots/04-forgot.png)

### 💬 Chat (Core Page)

Left sidebar: avatar / nickname + settings menu (top), conversation list (unread counts, pinning, hover actions), create-group / discover-group / DM buttons (icons only) at the bottom.
Main area: conversation header, message list with day dividers and hover-reveal time + copy button, composer supporting @-mentions, emoji picker, image upload, and paste-to-send.

**Desktop**

![Chat (desktop)](public/screenshots/05-chat.png)

**Mobile**

Fully responsive on mobile: sidebar collapses, conversation list fills the screen, composer sits above the safe-area inset.

![Chat (mobile)](public/screenshots/05-chat-mobile.png)

### 📊 Admin Dashboard

User management (filter by guest/registered, normal/banned, ban/unban), group moderation, feedback & report list, risk alerts, login-log modal.

![Admin](public/screenshots/06-admin.png)

## 🧩 Feature Overview

### User App

| Feature | Description |
|---|---|
| Guest enter | No registration, random "adjective + 的 + noun" nickname, one-click join |
| Sign in / up | Phone + real name sign-up, bcryptjs-hashed passwords |
| Forgot password | Reset by matching phone + real name |
| Group chats | Create public (visible to everyone) or private groups with join approvals |
| Direct messages | Click an avatar to start a DM; each user pair maps to exactly one conversation |
| Messages | Text / image / reply-to; hover a message to see the full timestamp and a copy button |
| Message recall | Recall your own messages within 2 minutes; the super admin can recall any message |
| Mentions | Highlighted @-mentions; typing @ suggests the assistant first |
| Group bot | @assistant for small talk, check-ins, idiom chains, riddles, time reporting, points, leaderboard, heists, gifting and issue collection |
| Points | Registered users start with 100 points; earn via check-ins/games/gifts, 5 heists per day; guests excluded |
| Emoji & mentions | 88 built-in emojis; @-mention with member autocomplete |
| Feedback & reports | Submit text + screenshots, view processing status in "My Records" |
| Status indicator | Small dot next to the avatar shows work status; hover reveals countdown |
| Profile | Edit nickname, avatar and gender (male / female / unknown, defaults to unknown) |

### Admin

| Feature | Description |
|---|---|
| User management | Numeric user IDs in the first column, filters (guest / registered, normal / banned), ban / unban / delete (also bans the IP) |
| Group moderation | Ban groups, inspect members, delete conversations, publish announcements |
| Message monitoring | Only "extreme" content raises alerts; mild profanity is auto-filtered |
| Feedback & reports | List view, image thumbnails, admin replies |
| Login logs | Multi-dimensional capture — browser, IP, device, screen resolution, **login city** |
| Bot settings | Master switch plus per-feature toggles: chat, games, points, feature guide, time report, issue collection, daily hint |
| Blocked words | System words are read-only; custom words can be added, edited and removed |
| Security | Admin password from env, image captcha on login, rate limiting, 12-hour JWT sessions |

## 🕒 Work-Hours Configuration

Open by default on weekdays (Mon–Fri) 8:30 – 17:30. Adjust in the `SystemConfig` table:

```prisma
model SystemConfig {
  id        String   @id @default("work-hours")
  workStart Int      @default(9)   // Start hour
  workEnd   Int      @default(18)  // End hour
  workDays  String   @default("1,2,3,4,5") // Weekdays, 0 = Sunday
}
```

## 📝 Database Models

Core tables: `User` (numeric auto-increment ID, gender / points / super-admin flag), `Conversation`, `GroupMember`, `Message`, `PrivateMessage`, `PointLog`, `BlockedWord`, `BotConfig`, `Feedback`, `LoginLog`, `IpBan`, `ModerationAlert`.

> User IDs were upgraded from cuid strings to numeric auto-increment (ID 1 is the super admin). For production migration see `scripts/migrate-user-id.mjs`; always back up `dev.db` before running it.

## 📜 License

MIT
