# 萤火虫 · Firefly

> [English](README.en.md) · 中文

> 打工人专属在线聊天工具，限时提灯，入夜归林 🕯️

一个轻量、简洁的团队内部聊天应用，支持群聊、私聊、游客身份、消息回复、图片发送、问题反馈与举报，并内置一套完整的管理后台。

## ✨ 特性

- 🕯️ **限时可用** — 工作日早 8:30 至晚 17:30 开放，下班后自动禁用，强制大家好好工作
- 🎲 **游客模式** — 无需注册即可随机获得一个身份，一键进入聊天
- 💬 **群聊 + 私聊** — 支持创建公开/私有群、申请加入、成员审批；私聊基于唯一约束自动创建
- 🖼️ **富媒体消息** — 支持图片发送（PNG / JPG / GIF / WEBP，≤ 5MB）、消息回复引用
- 📢 **未读 / 置顶** — 会话列表展示未读数、支持置顶与删除（删除后对方发消息会自动恢复）
- 📝 **反馈与举报** — 登录用户可提交问题反馈或举报违规内容，管理员可查看并回复
- 🛡️ **内容审核** — 关键词自动屏蔽敏感内容，极度危险内容触发后台告警
- 📱 **移动端适配** — 完整响应式布局，支持 iOS 安全区域
- 🔒 **管理后台** — 用户管理、封禁解封、群聊管理、消息监控、登录日志
- 🌙 **可爱扁平风** — 萤火虫 Logo + 柔和淡黄配色，界面简洁年轻

## 🧱 技术栈

| 类别 | 技术 |
|---|---|
| 前端框架 | Next.js 16 (App Router) + React 19 |
| 样式 | Tailwind CSS 4 |
| 图标 | Lucide React |
| 数据库 | SQLite（Prisma ORM） |
| 认证 | bcryptjs 密码哈希 + jose JWT |
| 运行环境 | Node.js 20+ |

## 📁 项目结构

```
irefly/
├── prisma/
│   └── schema.prisma          # 数据库模型
├── public/
│   └── icon.svg               # 萤火虫 Logo
├── scripts/
│   └── server.sh              # 启动 / 重启 / 停止 / 状态守护脚本
├── ssl/                       # HTTPS 证书（server.pem / server.key）
├── uploads/                   # 运行时上传的图片（不入库）
├── server.js                  # 自定义 HTTP + HTTPS 服务入口
├── src/
│   ├── app/
│   │   ├── page.tsx           # 首页（品牌介绍 + 游客进入）
│   │   ├── chat/page.tsx      # 聊天主页面（核心功能）
│   │   ├── login/page.tsx     # 登录
│   │   ├── register/page.tsx  # 注册（手机号 + 真实姓名）
│   │   ├── forgot/page.tsx    # 找回密码
│   │   ├── change-password/   # 修改密码
│   │   ├── admin/
│   │   │   ├── login/page.tsx # 管理员登录
│   │   │   └── page.tsx       # 管理后台主页
│   │   └── api/               # 所有后端接口（Next.js Route Handlers）
│   │       ├── auth/          # 登录 / 注册 / 游客 / 重置密码
│   │       ├── conversations/ # 会话 CRUD、消息、成员、群公告
│   │       ├── groups/        # 群申请审批
│   │       ├── private/       # 私聊创建
│   │       ├── feedback/      # 反馈举报提交与图片上传
│   │       ├── upload/        # 图片上传
│   │       ├── work-status/   # 上下班状态查询
│   │       └── admin/         # 管理员接口
│   ├── components/            # 可复用组件（UserAvatar, PasswordInput 等）
│   └── lib/                   # 工具函数与 Prisma Client
├── .env                        # 环境变量（DATABASE_URL, ADMIN_PASSWORD, NEXT_PUBLIC_ICP）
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
# 数据库连接（默认 SQLite，无需额外配置）
DATABASE_URL="file:./prisma/dev.db"

# 管理员密码（用于 /admin/login）
ADMIN_PASSWORD="your-admin-password"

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

访问地址（以 `dev:http` 为例）：

- 用户端：http://localhost:3000
- 管理后台：http://localhost:3000/admin/login

### 5. 生产启动

前台运行（关闭终端即停止）：

```bash
npm run build
npm run start        # HTTPS 80 / 443（需 root）
npm run start:http   # HTTP 80
npm run start:alt    # HTTPS 3000 / 3443（免 sudo）
```

后台守护（关闭终端后服务继续运行）：

```bash
npm run start:daemon   # 生产 HTTPS 3000 / 3443
npm run restart        # 重启，默认生产 HTTPS 80 / 443（需 root）
npm run stop           # 停止
npm run status         # 查看运行状态与日志路径
```

如果服务跑在 3000 / 3443，重启时需带上端口组合，否则会回到默认的 80 / 443：

```bash
bash scripts/server.sh restart prod alt
```

启动脚本 [scripts/server.sh](scripts/server.sh) 会在每次 start / restart 前依次执行：

1. `npx prisma db push --skip-generate` 同步数据库结构
2. `npx prisma generate` 生成 Prisma Client
3. `npm run build` 重新构建生产版本（仅 prod）

也支持直接传参指定模式与端口组合：

```bash
bash scripts/server.sh start prod https   # 默认：HTTPS 80 / 443
bash scripts/server.sh start prod alt     # HTTPS 3000 / 3443
bash scripts/server.sh start prod http    # HTTP 80
bash scripts/server.sh start dev alt      # 开发 HTTPS 3000 / 3443
```

默认绑定 `0.0.0.0`，支持局域网访问。

### 6. 线上更新

```bash
git pull
npm install      # 依赖有变化时执行
npm run restart
```

无需手动迁移数据库或重新构建，脚本会自动完成。若改动了删列 / 改类型等破坏性结构，`db push` 会安全报错并中止启动，需人工确认。

## 🖼️ 页面预览

> 截图放在 `public/screenshots/` 目录，可替换为你自己的实际截图。

### 🏠 首页

品牌介绍页，展示萤火虫 Logo、应用 slogan「限时提灯，入夜归林」，以及三个功能卡片：仅上班可用、游客身份随机刷新、下班后自动归林。

![首页](public/screenshots/01-home.png)

### 🔐 登录 / 注册 / 找回密码

统一的「左侧品牌区 + 右侧表单区」两列布局，窄屏自动回退为单列。

![登录](public/screenshots/02-login.png) ![注册](public/screenshots/03-register.png) ![找回密码](public/screenshots/04-forgot.png)

### 💬 聊天主界面（核心页面）

左侧栏：用户头像 / 昵称 + 设置菜单（顶部聚合）、会话列表（含未读数、置顶、hover 显示操作按钮）、底部新建群 / 发现群 / 发起私聊按钮（仅图标）。
主区：顶部会话信息条、中间消息列表（带日期分隔线、hover 显示时间和复制按钮）、底部输入框（支持 @ 提及、表情面板、图片上传、粘贴图片）。

**桌面端**

![聊天主界面（桌面）](public/screenshots/05-chat.png)

**移动端**

聊天页完整响应式适配移动端：侧边栏收起、会话列表全屏显示、输入区底部有安全区适配。

![聊天主界面（移动端）](public/screenshots/05-chat-mobile.png)

### 📊 管理后台

用户管理（按类型/状态筛选、封禁解封）、群聊管理、反馈举报列表、风险告警、登录日志弹窗。

![管理后台](public/screenshots/06-admin.png)

## 🧩 功能一览

### 用户端

| 功能 | 说明 |
|---|---|
| 游客进入 | 无需注册，随机分配「形容词 + 的 + 名词」昵称，一键进入 |
| 注册登录 | 手机号 + 真实姓名注册，密码加密存储（bcryptjs） |
| 找回密码 | 通过手机号 + 真实姓名匹配完成重置 |
| 群聊 | 创建公开/私有群，公开群所有人可见，私有群需审批 |
| 私聊 | 点击对方头像即可发起，同一对用户仅存在唯一一条会话 |
| 消息 | 文本 / 图片 / 回复引用；hover 消息可看到时间和复制按钮 |
| 表情 | 内置 88 个 emoji，@ 提及支持群成员联想 |
| 反馈举报 | 提交文字 + 截图，我的记录查看处理状态 |
| 状态指示 | 头像旁小圆点显示上班/下班状态，hover 展示倒计时 |

### 管理端

| 功能 | 说明 |
|---|---|
| 用户管理 | 筛选（游客/注册、正常/封禁）、封禁 / 解封 / 删除 |
| 群聊管理 | 封禁群、查看成员、删除会话 |
| 消息监控 | 仅「极度危险」内容触发告警，普通脏话自动屏蔽 |
| 反馈举报 | 列表展示、图片缩略图预览、管理员回复 |
| 登录日志 | 浏览器、IP、设备、屏幕分辨率多维度采集 |

## 🕒 工作时间配置

默认工作日（周一至周五）8:30 - 17:30 开放，在 `SystemConfig` 表中可调整：

```prisma
model SystemConfig {
  id        String   @id @default("work-hours")
  workStart Int      @default(9)   // 开始小时
  workEnd   Int      @default(18)  // 结束小时
  workDays  String   @default("1,2,3,4,5") // 工作日，0=周日
}
```

## 📝 数据库模型

核心表：`User`（用户）、`Conversation`（会话）、`GroupMember`（成员）、`Message`（群聊消息）、`PrivateMessage`（私聊消息）、`Feedback`（反馈举报）、`LoginLog`（登录日志）、`ModerationAlert`（审核告警）。

## 📜 License

MIT
