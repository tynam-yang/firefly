# Jingtian · Firefly

> English · [中文](README.md)

> A little corner for people at work: steal a quiet moment, say a few words 🍃
>
> Version **v0.3.0**

[![License](https://img.shields.io/badge/license-MIT-2ea44f)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-149eca)](https://react.dev)
[![Node](https://img.shields.io/badge/Node.js-20%2B-339933)](https://nodejs.org)
[![Live demo](https://img.shields.io/badge/live-testauto.cn-ffcc00)](https://testauto.cn)

A small, quiet team chat app: **group chat / direct messages / drift bottles / wish wall / same-frequency / tacit quiz**, a full admin console, and a working-hours schedule you can configure from the UI. The default look is a deep "night forest" theme, with a paper-white light theme one click away.

## 🌐 Live demo

| | URL | Notes |
|---|---|---|
| App | <https://testauto.cn> | Jump in as a guest, or register to try everything |
| Admin | <https://testauto.cn/admin/login> | Password `firefly-admin` |

> The demo runs on test data — click around freely.
> The admin password is public on purpose so people can look around. **Change `ADMIN_PASSWORD` when you deploy your own copy** — a public password hands the console to everyone.

## ✨ Features

- 🕯️ **Configurable hours** — always open / fixed daily window / selected weekdays / per-day schedule, with overnight ranges (22:00–02:00) and statutory holidays; changes apply immediately, no restart
- 🎲 **Guest mode** — a random identity in one click, no sign-up
- 💬 **Group + direct messages** — public/private groups with join approval, member management; DMs are unique per pair
- 🖼️ **Rich messages** — images (PNG / JPG / GIF / WEBP, ≤ 5MB), quoted replies; click any image to zoom in place, 1–5×, drag when zoomed
- 📢 **Unread / pinned** — unread counts, pin and delete (a deleted conversation comes back when the other side writes again)
- 🍾 **Drift bottles** — drop one line into the sea; whoever picks it up removes it from the pool. Replies arrive asynchronously, you never fish out your own bottle, untouched bottles sink after 7 days
- 🌠 **Wish wall** — an anonymous wish (a song / encouragement / advice); passers-by reply if they want, the author marks it fulfilled; fades after 14 quiet days
- ❤️ **Same-frequency** — post a profile (nickname, gender, city, height, education, job, one line about you). Contact details stay masked until you accept a request
- 🧩 **Tacit quiz** — pick a relationship (friends / brothers / sisters / couple / online), generate 8 questions, share the link, answer separately, then compare answers and see a match percentage
- 🎚️ **Choose your entries** — hide random chat, bottles, wish wall, same-frequency or the quiz from Settings; the preference follows the account
- 📝 **Feedback & reports** — submit issues or report content; admins handle them in one place
- 🤖 **In-chat bot** — check-in, points, idioms, riddles, time reports; just type the command, no @ needed
- 🪙 **Points** — daily check-in, games, gifting and robbing; personal balance and leaderboard
- 🛡️ **Moderation** — built-in plus custom blocked words, automatic masking, alerts for dangerous content
- ↩️ **Recall** — users can recall their own messages within 2 minutes; the super admin can recall anything
- 👑 **Super admin** — recall and ban straight from the chat, including IP bans
- 📊 **Admin console** — overview, users, messages, feedback, reports, bottles, wishes, same-frequency, quiz, blocked words, bot, schedule, agreement, analytics; charts show values on hover
- 🔒 **Privacy-friendly** — phone numbers and real names are masked in the console (`13****9001`, `Yang**`), while search still matches the full value
- 🌗 **Two themes** — night forest by default, paper white on demand, remembered across visits
- 📱 **Responsive** — proper mobile layout with iOS safe-area support

## 📸 Screenshots

### 🏠 Home

Deep green night, drifting light points, a serif headline, and a "lantern" card on the right.

![Home (dark)](public/screenshots/01-home.png)

| Mobile | Light theme |
|---|---|
| ![Home (mobile)](public/screenshots/01-home-mobile.png) | ![Home (light)](public/screenshots/01-home-light.png) |

### 🔐 Sign in / Sign up / Reset password

A two-column brand + form layout that falls back to a single column on narrow screens.

| Sign in | Sign up |
|---|---|
| ![Sign in](public/screenshots/02-login.png) | ![Sign up](public/screenshots/03-register.png) |

| Reset password | Chat (light) |
|---|---|
| ![Reset password](public/screenshots/04-forgot.png) | ![Chat light](public/screenshots/05-chat-light.png) |

### 💬 Chat

Sidebar: avatar menu, conversations with unread counts and hover actions, plus four feature entries.
Main area: conversation header, message list with date dividers and quotes, composer with mentions, emoji and image upload.

![Chat](public/screenshots/05-chat.png)

| Mobile | Settings |
|---|---|
| ![Chat mobile](public/screenshots/05-chat-mobile.png) | ![Settings](public/screenshots/15-settings.png) |

Images open in place, never in a new window: scroll or pinch to zoom 1–5×, drag when zoomed, double-click toggles 1×/2×, Esc closes.

![Image preview](public/screenshots/16-image-preview.png)

### 🍾 Drift bottles · 🌠 Wish wall · ❤️ Same-frequency

| Drift bottles | Wish wall |
|---|---|
| ![Bottles](public/screenshots/09-bottle.png) | ![Wishes](public/screenshots/10-wish.png) |

Contact details are masked until you accept a request:

![Same-frequency](public/screenshots/11-dating.png)

### 🧩 Tacit quiz

Pick a relationship → 8 questions → share the link → answer separately → compare.

| Lobby | Answering |
|---|---|
| ![Quiz lobby](public/screenshots/12-tacit.png) | ![Quiz](public/screenshots/13-tacit-quiz.png) |

![Quiz result](public/screenshots/14-tacit-result.png)

### 🌙 Closed

Outside the schedule, the chat is covered by a closing card. This is enforced server-side too: messages, speed chat and uploads all return 403, so calling the API directly does not help.

![Closed](public/screenshots/07-closed.png)

### 📊 Admin console

| Admin sign in | Overview |
|---|---|
| ![Admin sign in](public/screenshots/06-admin-login.png) | ![Overview](public/screenshots/06-admin.png) |

| Users | Group messages |
|---|---|
| ![Users](public/screenshots/17-admin-users.png) | ![Messages](public/screenshots/18-admin-messages.png) |

| Reports | Bottles |
|---|---|
| ![Reports](public/screenshots/19-admin-reports.png) | ![Bottles admin](public/screenshots/20-admin-drift.png) |

| Wish wall | Same-frequency |
|---|---|
| ![Wishes admin](public/screenshots/21-admin-wish.png) | ![Dating admin](public/screenshots/22-admin-dating.png) |

| Tacit quiz | Analytics |
|---|---|
| ![Quiz admin](public/screenshots/23-admin-tacit.png) | ![Analytics](public/screenshots/24-admin-analytics.png) |

| Schedule | Bot |
|---|---|
| ![Schedule](public/screenshots/25-admin-schedule.png) | ![Bot](public/screenshots/26-admin-bot.png) |

| Blocked words | Feedback |
|---|---|
| ![Blocked words](public/screenshots/27-admin-words.png) | ![Feedback](public/screenshots/28-admin-feedback.png) |

| Ambient chat | Agreement |
|---|---|
| ![Ambient](public/screenshots/29-admin-ambient.png) | ![Agreement](public/screenshots/30-admin-agreement.png) |

## 🧱 Tech stack

| Area | Choice |
|---|---|
| Framework | Next.js 16 (App Router) + React 19 |
| Styling | Tailwind CSS 4 |
| Icons | Lucide React |
| Database | SQLite via Prisma |
| Auth | bcryptjs + jose (JWT) |
| Realtime | Native WebSocket on `/ws`; events only, message bodies stay on REST |
| Runtime | Node.js 20+ |

## 📁 Layout

```
firefly/
├── prisma/schema.prisma       # data model
├── public/screenshots/        # README screenshots
├── scripts/server.sh          # start / restart / stop / status
├── ssl/                       # HTTPS certificates
├── uploads/                   # uploaded images (not in the repo)
├── server.js                  # HTTP + HTTPS + WebSocket entry
├── src/
│   ├── app/                   # pages, admin console, route handlers
│   ├── components/            # shared UI
│   └── lib/                   # utils, prisma client, schedule & quiz logic
├── .env
└── package.json
```

## 🚀 Getting started

```bash
npm install
```

`.env`:

```env
DATABASE_URL="file:./dev.db"
AUTH_SECRET="replace-with-a-random-string"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
ADMIN_PASSWORD="firefly-admin"

# initial schedule, used only until you save one in the admin console
WORK_START_HOUR=8.5
WORK_END_HOUR=17.5
WORK_DAYS=1,2,3,4,5

NEXT_PUBLIC_ICP=""
```

```bash
npx prisma db push
npx prisma generate

npm run dev        # HTTPS 80/443 (requires root)
npm run dev:http   # HTTP 3000
npm run dev:alt    # HTTPS 3000/3443 (no sudo)
```

Production:

```bash
npm run build
npm start          # 80/443
# or: npm run start:alt
```

Or let the daemon script handle it:

```bash
bash scripts/server.sh start prod
bash scripts/server.sh status
bash scripts/server.sh restart
```

## 🕒 Working hours

Initial values come from `WORK_START_HOUR` / `WORK_END_HOUR` / `WORK_DAYS` and are written to the database on first boot. After that the admin console is the source of truth — editing `.env` no longer changes a running instance.

| Mode | Behaviour |
|---|---|
| Always open | 24/7 |
| Fixed | Same window every day, weekends included |
| Weekly | Pick weekdays + one window, optionally follow statutory holidays |
| Per day | Seven rows, each with its own toggle and window |

- **Overnight**: an end time earlier than the start rolls over to the next day (`22:00–02:00`)
- **Holidays**: only in weekly mode; holidays closed, make-up workdays open (2026–2027 built in)
- **Immediate**: saved changes apply on the next check; open pages catch up within 60 seconds

Outside the window, chat, speed chat and uploads return 403 and sign-in is refused with the next opening time.

## 🧩 Feature overview

### For users

| Feature | Notes |
|---|---|
| Guest entry | Random nickname, one click, no sign-up |
| Accounts | Phone + real name, bcrypt-hashed; guests can keep their identity when registering |
| Password reset | Phone + real name match |
| Groups | Public/private, join approval, owner editing and announcements |
| DMs | Unique conversation per pair |
| Messages | Text / image / quote, copy & quote on hover |
| Image viewer | In-place zoom 1–5×, drag, Esc to close |
| IME safe | Enter while composing Chinese never sends the message |
| Recall | 2 minutes for users, unlimited for the super admin |
| Mentions | Member highlighting, bot suggested first |
| Bot | Check-in, points, leaderboard, idioms, riddles, time |
| Points | Sign-up bonus, check-ins, games, gifting, daily robbery |
| Drift bottles | One line into the sea, asynchronous replies, 7-day sink |
| Wish wall | Anonymous wishes, voluntary replies, 14-day fade |
| Same-frequency | Masked contacts, request + accept to reveal |
| Tacit quiz | 5 categories, 8 questions, per-question comparison |
| Feedback | Text + screenshot, status visible |
| Settings | Hide any of the four feature entries |

### For admins

| Feature | Notes |
|---|---|
| Overview | Totals, today at a glance, content ecosystem, user mix, safety, pending items |
| Users | Filter, ban/unban/delete, IP bans; phone and real name masked |
| Messages | Search, members, delete, announcements, alerts |
| Feedback / reports | One inbox, thumbnails, replies, takedowns |
| Bottles / wishes | Records, status filters, hide and restore |
| Same-frequency | Profile review and contact requests |
| Tacit quiz | Question count, category toggles, participation |
| Analytics | Actives, guest funnel, sign-ups, retention, check-in rate, speed-chat blocks |
| Charts | Hover for exact values, tooltip follows the pointer |
| Schedule | Four modes with a 7-day preview |
| Bot / ambient | Master switch plus per-feature toggles |
| Blocked words | System list read-only, custom list editable |
| Agreement | Privacy policy and terms versions |
| Security | Env password, captcha, rate limiting, 12-hour sessions |

## 📝 Data model

`User`, `Conversation` / `GroupMember` / `Message`, `PrivateMessage`, `PointLog`, `UserBlock`, `BlockedWord`, `BotConfig`, `Feedback`, `LoginLog`, `IpBan`, `ModerationAlert`, `AnalyticsEvent`, `DriftBottle` / `DriftBottleReport`, `Wish` / `WishReply` / `WishReport`, `DatingProfile` / `DatingContactRequest`, `TacitQuiz` / `TacitConfig`, `SystemConfig`, `Agreement`.

## 📜 License

MIT
