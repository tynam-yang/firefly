# 景天 · Firefly

> [English](README.en.md) · 中文

> 打工人专属的在线闲聊角：偷一点空闲，聊几句闲话 🍃
>
> 当前版本 **v0.3.0**

[![License](https://img.shields.io/badge/license-MIT-2ea44f)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-149eca)](https://react.dev)
[![Node](https://img.shields.io/badge/Node.js-20%2B-339933)](https://nodejs.org)
[![在线体验](https://img.shields.io/badge/在线体验-testauto.cn-ffcc00)](https://testauto.cn)

一个轻量、简洁的团队内部聊天应用：**群聊 / 私聊 / 漂流瓶 / 许愿墙 / 同频 / 默契测验**，配一套完整的管理后台，以及可自由配置的开放时间。默认「夜林萤火」深色视觉，支持白昼主题切换。

## 🌐 在线体验

| | 地址 | 说明 |
|---|---|---|
| 前台 | <https://testauto.cn> | 可直接点「随便逛逛」以游客身份进入，也可注册体验完整功能 |
| 管理后台 | <https://testauto.cn/admin/login> | 密码 `firefly-admin` |

> 演示站里是测试数据，随便点、随便试，不会影响任何人。
> 后台密码是公开的演示密码，方便大家看功能；**自己部署时请务必换掉 `ADMIN_PASSWORD`**，公开的密码等于把后台交给所有人。

## ✨ 特性

- 🕯️ **开放时间自由配** — 不关闭 / 每天固定时间 / 按周几 / 七天分别设，支持跨夜时段（22:00–02:00）与法定节假日；后台改完即时生效，无需重启
- 🎲 **游客模式** — 无需注册即可随机获得一个身份，一键进入聊天
- 💬 **群聊 + 私聊** — 创建公开/私有群、申请加入、成员审批；私聊基于唯一约束自动创建
- 🖼️ **富媒体消息** — 图片发送（PNG / JPG / GIF / WEBP，≤ 5MB）、消息回复引用；点开图片就地放大，滚轮或双指缩放 1–5 倍，放大后可拖动
- 📢 **未读 / 置顶** — 会话列表展示未读数、支持置顶与删除（删除后对方发消息会自动恢复）
- 🍾 **短句漂流瓶** — 写一句话丢进海里，别人捞起即从池中消失，回信异步送达；自己不捞自己的瓶子，7 天无人问津自动沉底，全程不显示池中数量
- 🌠 **许愿墙** — 匿名留一句小愿望（求歌 / 求鼓励 / 求建议），路过的人自愿回应，作者可标记已实现；14 天无人回应自动沉底
- ❤️ **同频** — 贴一张交友资料（昵称、性别、城市、身高、学历、职业、一句话介绍），联系方式默认打码，对方申请、你同意后才交换
- 🧩 **默契测验** — 选关系类型（朋友 / 兄弟 / 姐妹 / 情侣 / 网友），生成 8 道题，把链接发给对方，各答各的，交卷后看逐题对比与默契百分比
- 🎚️ **入口自选** — 头像菜单的「设置」里可按需隐藏随机密聊、漂流瓶、许愿墙、同频、默契测验，偏好跟随账号
- 📝 **反馈与举报** — 登录用户可提交问题反馈或举报违规内容，管理员统一处理并回复
- 🤖 **群内机器人** — 景天小助手：签到、打劫、查积分、成语接龙等指令直接发送即可，无需 @；@ 它可闲聊、报时、收集问题并每日推送提示
- 🪙 **积分系统** — 签到、成语接龙、脑筋急转弯可得积分，支持赠送与每日打劫，可查询个人积分与排行榜
- 🛡️ **内容审核** — 系统屏蔽词 + 后台自定义屏蔽词，命中自动打码；极度危险内容触发后台告警
- ↩️ **消息撤回** — 普通用户可撤回自己 2 分钟内的消息，最高管理员可撤回任意消息
- 👑 **最高管理员** — 聊天页直接撤回任意消息、封禁任意用户（含 IP 封禁）
- 📊 **运营后台** — 今日概览、用户、群消息、反馈、举报、漂流瓶、许愿墙、同频、默契测验、屏蔽词、机器人、开放时间、协议、运营看板；图表 hover 可看具体数值
- 🔒 **隐私友好** — 管理后台的手机号与真实姓名默认脱敏（如 `13****9001`、`杨**`），只在你需要核对时才看得到局部信息
- 🌗 **明暗双主题** — 默认「夜林萤火」深绿夜色，另提供纸白白昼主题，右上角一键切换并记住偏好
- 📱 **移动端适配** — 完整响应式布局，支持 iOS 安全区域，游客头像带身份角标

## 📸 页面预览

### 🏠 首页

墨绿夜色与漂浮光点，衬线标题配无衬线正文，右侧「提灯」卡片，三张功能说明（仅上班可用 / 游客身份随机刷新 / 下班后自动打烊）。

![首页（深色）](public/screenshots/01-home.png)

| 移动端 | 白昼主题 |
|---|---|
| ![首页（移动端）](public/screenshots/01-home-mobile.png) | ![首页（白昼）](public/screenshots/01-home-light.png) |

### 🔐 登录 / 注册 / 找回密码

统一的「左侧品牌区 + 右侧表单区」两列布局，窄屏回退单列；注册需要手机号 + 真实姓名，用于找回密码。

| 登录 | 注册 |
|---|---|
| ![登录](public/screenshots/02-login.png) | ![注册](public/screenshots/03-register.png) |

| 找回密码 | 聊天（白昼） |
|---|---|
| ![找回密码](public/screenshots/04-forgot.png) | ![聊天（白昼）](public/screenshots/05-chat-light.png) |

### 💬 聊天主界面

左侧栏：头像（悬停展开设置菜单）、昵称、会话列表（未读数、人数、置顶、悬停才出现的操作按钮），下方是四条玩法入口。
主区：会话信息条（群名 / 简介 / 今日发言人数）、消息列表（日期分隔线、引用条、hover 显示时间与「复制 / 引用」）、底部输入框（@ 提及、表情、图片上传、粘贴发送）。

![聊天主界面](public/screenshots/05-chat.png)

| 移动端 | 设置（入口自选） |
|---|---|
| ![聊天（移动端）](public/screenshots/05-chat-mobile.png) | ![设置面板](public/screenshots/15-settings.png) |

图片消息点开就地放大，不新开窗口；滚轮 / 双指缩放 1–5 倍，放大后可拖动，双击在 1 倍与 2 倍之间切换，Esc 关闭。

![图片放大预览](public/screenshots/16-image-preview.png)

### 🍾 漂流瓶 · 🌠 许愿墙 · ❤️ 同频

| 漂流瓶 | 许愿墙 |
|---|---|
| ![漂流瓶](public/screenshots/09-bottle.png) | ![许愿墙](public/screenshots/10-wish.png) |

同频：资料卡片列表，联系方式默认打码，对方申请、你同意后才交换。

![同频](public/screenshots/11-dating.png)

### 🧩 默契测验

选关系类型 → 生成 8 道题 → 把链接发给对方 → 各答各的 → 交卷后看对比。
大厅是深靛夜空，答题页沿同一条视觉线；结果页给出默契百分比与逐题对比，一致的题目会标出来。

| 大厅 | 答题 |
|---|---|
| ![默契测验大厅](public/screenshots/12-tacit.png) | ![答题页](public/screenshots/13-tacit-quiz.png) |

![测验结果](public/screenshots/14-tacit-result.png)

### 🌙 下班打烊

到了关闭时间，聊天页会被一层「下班打烊」遮罩盖住，输入、发送、传图都不可用——这不只是界面遮挡：消息、速聊、上传接口在服务端同样返回 403，绕开页面直接调接口也发不出去。

遮罩中央是一张可分享的「今日提灯」卡片：今天来过多少人、发了多少条消息、一句按日期轮换的今日热梗，以及下次开灯时间（工作日显示「明早 8:00 见」，周五自动变成「周一 8:00 见」）。卡片可一键保存为 1200×1600 的 PNG。

![下班打烊](public/screenshots/07-closed.png)

### 📊 管理后台

独立的后台配色，支持明暗切换。左侧导航按「总览 / 用户与社群 / 内容审核 / 运营 / 系统设置」分组。

| 后台登录 | 今日概览 |
|---|---|
| ![后台登录](public/screenshots/06-admin-login.png) | ![今日概览](public/screenshots/06-admin.png) |

今日概览把「今日一览」（新增用户、群消息、投放瓶子、投稿、回应、默契测验、审核预警）和「内容生态」（漂流瓶 / 许愿墙 / 同频 / 默契测验四栏）摊在一屏里。

| 用户管理 | 群消息 |
|---|---|
| ![用户管理](public/screenshots/17-admin-users.png) | ![群消息](public/screenshots/18-admin-messages.png) |

用户管理里的手机号与真实姓名都是脱敏的（`13****9001`、`杨**`），但搜索仍可按完整手机号或姓名命中。

| 举报处理 | 漂流瓶监管 |
|---|---|
| ![举报处理](public/screenshots/19-admin-reports.png) | ![漂流瓶](public/screenshots/20-admin-drift.png) |

| 许愿墙监管 | 同频审核 |
|---|---|
| ![许愿墙](public/screenshots/21-admin-wish.png) | ![同频](public/screenshots/22-admin-dating.png) |

| 默契测验 | 运营看板 |
|---|---|
| ![默契测验](public/screenshots/23-admin-tacit.png) | ![运营看板](public/screenshots/24-admin-analytics.png) |

| 开放时间 | 景天小助手 |
|---|---|
| ![开放时间](public/screenshots/25-admin-schedule.png) | ![机器人](public/screenshots/26-admin-bot.png) |

开放时间支持四种模式，右侧是未来 7 天预览；保存后只影响下一次判断，不用重启服务。

| 屏蔽词 | 反馈建议 |
|---|---|
| ![屏蔽词](public/screenshots/27-admin-words.png) | ![反馈建议](public/screenshots/28-admin-feedback.png) |

| 群聊陪聊 | 协议管理 |
|---|---|
| ![群聊陪聊](public/screenshots/29-admin-ambient.png) | ![协议管理](public/screenshots/30-admin-agreement.png) |

## 🧱 技术栈

| 类别 | 技术 |
|---|---|
| 前端框架 | Next.js 16 (App Router) + React 19 |
| 样式 | Tailwind CSS 4 |
| 图标 | Lucide React |
| 数据库 | SQLite（Prisma ORM） |
| 认证 | bcryptjs 密码哈希 + jose JWT |
| 实时 | 原生 WebSocket（`/ws`），只广播事件标识，消息体仍走 REST |
| 运行环境 | Node.js 20+ |

## 📁 项目结构

```
firefly/
├── prisma/
│   └── schema.prisma          # 数据库模型
├── public/
│   ├── icon.svg               # 景天 Logo
│   └── screenshots/           # README 页面截图
├── scripts/
│   └── server.sh              # 启动 / 重启 / 停止 / 状态守护脚本
├── ssl/                       # HTTPS 证书（server.pem / server.key）
├── uploads/                   # 运行时上传的图片（不入库）
├── server.js                  # 自定义 HTTP + HTTPS + WebSocket 服务入口
├── src/
│   ├── app/
│   │   ├── page.tsx           # 首页（品牌介绍 + 游客进入）
│   │   ├── chat/page.tsx      # 聊天主页面（群聊、私聊与四条玩法入口）
│   │   ├── login / register / forgot / change-password
│   │   ├── tacit/[token]/     # 默契测验分享页
│   │   ├── admin/
│   │   │   ├── login/page.tsx # 管理员登录（密码 + 图形验证码）
│   │   │   └── page.tsx       # 管理后台主页
│   │   └── api/               # 所有后端接口（Route Handlers）
│   │       ├── auth/          # 登录 / 注册 / 游客 / 重置密码
│   │       ├── conversations/ # 会话 CRUD、消息、成员、群公告
│   │       ├── drift / wish / dating / tacit   # 四条玩法
│   │       ├── upload/        # 图片上传
│   │       ├── work-status/   # 开放状态与下次切换时间
│   │       └── admin/         # 管理员接口（含 stats / schedule）
│   ├── components/            # 可复用组件（UserAvatar, ImageViewer, ScheduleSettings …）
│   └── lib/                   # 工具函数、Prisma Client、开放时间与默契测验逻辑
├── .env                       # 环境变量（DATABASE_URL, AUTH_SECRET, WORK_* 等）
├── package.json
└── next.config.ts
```

## 🚀 快速开始

### 环境要求

- Node.js ≥ 20
- npm / pnpm
- 现代浏览器（Chrome / Edge / Safari）

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

复制 `.env` 文件，填入以下内容：

```env
# 数据库连接（SQLite；路径相对于 prisma/ 目录）
DATABASE_URL="file:./dev.db"

# 会话 JWT 密钥（必填，建议 32 位以上随机字符串）
AUTH_SECRET="请替换为随机字符串"

# 站点地址（用于生成分享链接等）
NEXT_PUBLIC_APP_URL="http://localhost:3000"

# 管理员密码（用于 /admin/login；未配置时启动会生成一次性随机密码并打印）
ADMIN_PASSWORD="firefly-admin"

# 开放时间初值（仅首次使用，之后以后台「系统设置 → 开放时间」为准）
WORK_START_HOUR=8.5
WORK_END_HOUR=17.5
WORK_DAYS=1,2,3,4,5

# 备案号（可选，未配置时不显示）
NEXT_PUBLIC_ICP="陕ICP备xxxxx号"
```

### 3. 初始化数据库

```bash
npx prisma db push
npx prisma generate
```

> 本项目使用 `prisma db push` 同步表结构（未使用 migrations 目录）。启动脚本会在每次 start / restart 前自动执行这两条命令，日常无需手动运行。

### 4. 启动开发服务器

```bash
npm run dev        # HTTPS 80 / 443（需 root）
npm run dev:http   # HTTP 3000
npm run dev:alt    # HTTPS 3000 / 3443（免 sudo）
```

### 5. 生产启动

```bash
npm run build
npm start          # 80 / 443
# 或
npm run start:alt  # 3000 / 3443
```

也可以交给守护脚本（后台运行、异常自动重启、日志落盘）：

```bash
bash scripts/server.sh start prod     # 启动
bash scripts/server.sh status         # 查看状态
bash scripts/server.sh restart        # 重启
bash scripts/server.sh stop           # 停止
```

### 6. 线上更新

```bash
git pull
npm install
npm run build
npm run restart
```

无需手动迁移数据库或重新构建，脚本会自动完成。若改动了删列 / 改类型等破坏性结构，`db push` 会安全报错并中止启动，需人工确认。

## 🕒 开放时间

初值来自 `.env` 的 `WORK_START_HOUR` / `WORK_END_HOUR` / `WORK_DAYS`，首次启动写进数据库；之后一律以管理后台「系统设置 → 开放时间」为准，改 `.env` 不再影响已经在跑的平台。

四种模式：

| 模式 | 说明 |
|---|---|
| 不关闭 | 7×24 全天开放，不再打烊 |
| 固定时间 | 每天同一时段开放，周末与节假日照常 |
| 每周 | 选星期几 + 统一时段，可勾选「跟随法定节假日与调休」 |
| 每天 | 一周七天分别设置开关与时段，适合周末作息不一样 |

- **跨夜**：结束时间早于开始时间即视为顺延到第二天，例如 `22:00–02:00`
- **节假日**：仅在「每周」模式生效，法定节假日休息、调休上班日照常；2026–2027 的安排内置在 `src/lib/schedule-shared.ts`，未覆盖的年份退化为只按星期判断
- **即时生效**：保存后下一次判断就按新规则走；已打开的页面在 60 秒内跟上，不用刷新

非开放时间：聊天、速聊、上传接口直接返回 403，登录接口同样拒绝并提示下次开灯时间，前端展示「下班打烊」卡片。

## 🧩 功能一览

### 用户端

| 功能 | 说明 |
|---|---|
| 游客进入 | 无需注册，随机分配「形容词 + 的 + 名词」昵称，一键进入 |
| 注册登录 | 手机号 + 真实姓名注册，密码 bcrypt 加密；游客注册时可选择保留当前身份 |
| 找回密码 | 手机号 + 真实姓名匹配后重置 |
| 群聊 | 创建公开/私有群，公开群所有人可见，私有群需审批；群主可改群名、简介、公开状态与入群审批，并发布群公告 |
| 私聊 | 点对方头像即可发起，同一对用户只有一条会话 |
| 消息 | 文本 / 图片 / 引用回复；hover 可看时间与「复制 / 引用」 |
| 图片查看 | 就地全屏放大，滚轮或双指缩放 1–5 倍，放大后可拖动，Esc 关闭，锁页面滚动 |
| 输入法友好 | 中文输入法选词时的回车只确认候选词，不会误发送 |
| 消息撤回 | 自己 2 分钟内可撤回；最高管理员可撤回任意消息 |
| @ 提及 | 群成员高亮，输入 @ 时优先联想小助手 |
| 群机器人 | 签到、打劫、查积分、排行榜、成语接龙、脑筋急转弯、报时等，直接发送即可 |
| 积分 | 注册用户初始 100 分，签到 / 游戏 / 被赠予可增加，每日 5 次打劫随机加减 |
| 漂流瓶 | 写一句话丢进海里，别人捞起即消失，回信异步送达；7 天无人捞自动沉底 |
| 许愿墙 | 匿名许愿，路过的人自愿回应，作者可标记已实现；14 天无人回应自动沉底 |
| 同频 | 发布交友资料，联系方式打码，对方申请 + 你同意后才交换 |
| 默契测验 | 五种关系、每份 8 题，链接分享，两人各答各的，出结果后逐题对比 |
| 反馈举报 | 文字 + 截图提交，可查看处理状态 |
| 个人资料 | 编辑昵称、头像、性别 |
| 设置 | 按需隐藏随机密聊、漂流瓶、许愿墙、同频、默契测验，偏好跟随账号 |
| 明暗主题 | 一键切换并持久化，首屏不闪烁 |

### 管理端

| 功能 | 说明 |
|---|---|
| 今日概览 | 用户 / 群 / 消息总量、今日一览、内容生态四栏、用户结构、审核与安全、待处理事项 |
| 用户管理 | 数字用户 ID、按类型 / 状态筛选、封禁解封删除（封禁同时限制 IP）；手机号与真实姓名脱敏展示，搜索仍按完整值命中 |
| 群消息 | 会话检索、成员、删除会话、发布群公告、风险预警 |
| 反馈 / 举报 | 统一处理台，图片缩略图预览、回复、违规下架与封禁作者 |
| 漂流瓶 / 许愿墙 | 投放与捞取记录、愿望与回应、状态筛选、下架恢复 |
| 同频 | 资料审核、联系方式申请处理、下架 |
| 默契测验 | 每份题量、分类开关、参与与完成数据 |
| 运营看板 | 今日活跃、新增游客、游客开口、注册完成、转化漏斗、次日 / 7 日留存、签到率、速聊拦截 |
| 图表交互 | 折线图与柱状图 hover 显示具体数值，浮层跟随指针且不会超出视口 |
| 开放时间 | 四种模式 + 未来 7 天预览，保存即生效 |
| 机器人 / 群聊陪聊 | 总开关与各自动回复项分别控制 |
| 屏蔽词 | 系统词库只读，自定义词可增删改 |
| 协议管理 | 隐私政策与服务条款的版本与正文 |
| 登录安全 | 管理密码走环境变量、图形验证码、连续失败限流、会话 12 小时过期 |

## 📝 数据库模型

核心表：`User`（数字自增 ID、性别、积分、最高管理员标记、界面偏好）、`Conversation` / `GroupMember` / `Message`（群聊）、`PrivateMessage`（私聊）、`PointLog`（积分流水）、`UserBlock`（拉黑）、`BlockedWord`（屏蔽词）、`BotConfig`（机器人）、`Feedback`（反馈举报）、`LoginLog`（登录日志）、`IpBan`（IP 封禁）、`ModerationAlert`（审核告警）、`AnalyticsEvent`（埋点）、`DriftBottle` / `DriftBottleReport`（漂流瓶）、`Wish` / `WishReply` / `WishReport`（许愿墙）、`DatingProfile` / `DatingContactRequest`（同频）、`TacitQuiz`（默契测验）、`TacitConfig`（测验设置）、`SystemConfig`（开放时间等运行时配置）、`Agreement`（协议版本）。

> 用户 ID 已从字符串 cuid 升级为数字自增（1 号为最高管理员）。若需在生产环境迁移，可参考 `scripts/migrate-user-id.mjs`；运行前请先备份 `dev.db`。

## 📜 License

MIT
