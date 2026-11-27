# Firefly 项目长期笔记

## 工作流：代码目录 vs 运行服务目录（重要）

- **实际运行服务、也是当前唯一可信的代码目录**：`/Users/ydj/Desktop/tynam/firefly`（worktree，分支 `workbuddy/main-e90007ea`）。
- `/Users/ydj/WorkBuddy/Worktrees/firefly/main-e90007ea`（会话工作区）自 2026-11-23 起是一份**过期快照**：HEAD 与 Desktop 相同，但工作树文件更旧，且索引长期半 staged（大量文件显示 D/A，行数比 Desktop 少几百行）。**不要在这里改代码再同步**，否则会把 Desktop 的新功能覆盖回旧版。
- 正确做法：直接在 Desktop 目录改，改完重启服务核对；提交也在 Desktop 提交。
- 面板预览 `http://localhost:3000/chat` 跑的是 Desktop 那份。
- 服务启动方式：在 Desktop 目录执行 `npm run dev:http`（`next dev -H 0.0.0.0 -p 3000`），必须用后台任务（`run_in_background`）启动，不能用 `(cmd &)`，否则工具调用结束进程会被回收。
- 重启坑：直接 `kill` PID 后，Next dev 的 `.next/dev/lock` 仍指向旧 PID → 需 `kill -9 旧PID` + `rm -f .next/dev/lock`。
- 另一个重启坑：`.next/dev` 已存在时启动，Next 会 rmdir `.next/dev/logs`，被沙箱 safe-delete 拒绝（`[safe-delete] broker denied delete`）导致进程秒退，端口可能残留旧进程。解法：先 `rm -rf .next/dev` 再启动（该 rm 需沙箱放行），启动后务必用 `curl localhost:3000/chat` 或接口确认是新进程。
- 验证都要求上班时段：非上班时间接口一律回「下班了」。临时测试可用 `WORK_START_HOUR=0 WORK_END_HOUR=24 npm run dev:http` 起服务，**测完必须按正常参数重启**，否则面板整晚对用户开放。
- 项目自带管理脚本 `scripts/server.sh`（start/restart/stop/status，PID 文件 `.server.pid`，日志 `.next/server.log`），但它管理的是 80/443 或 3000+3443 的 `server.js` 模式；面板当前用的是纯 `next dev` 3000 模式，不由该脚本管理（`status` 会显示未运行）。

## 数据库新增列的坑（重要）

- 改 `prisma/schema.prisma` 加字段后：**两处都要 `prisma generate`**，且**运行中的 dev 进程必须重启**才会加载新 client（旧 client 读不到新列、类型化 `update` 直接 500）。
- 想「不重启也生效」，就用 `$queryRawUnsafe` / `$executeRawUnsafe` 走原生 SQL（不依赖生成的 datamodel），如群公告已读 `GroupMember.announcementSeenAt`。
- 运行库 `prisma/dev.db` 是 gitignore 的，只存在于 Desktop 目录；加列用 `ALTER TABLE ... ADD COLUMN ...`（先 `cp` 备份），线上部署同样需要加列（`npx prisma db push`）。

## 内容举报处理（重要）

- 三张举报表 `DriftBottleReport` / `WishReport` / `DatingReport` 各有 `status`（`pending` / `removed` / `dismissed`）与 `handledAt`；「待处理」以举报行状态为准，不再只看内容的 `reportCount`。
- 统一后台标签「举报处理」+ 接口 `GET/PATCH /api/admin/reports`，按内容聚合三处举报；`remove` 下架并结案、`dismiss` 忽略并清 `hiddenAt/reportCount`、`restore` 恢复展示并清零。
- 老的三处后台下架接口也会把 pending 举报标成 `removed`，所以任何入口下架都能让举报台结案。
- 举报原始行永不删除，`dismissed` 只是状态；同一举报人对同一内容仍受唯一索引限制，不能重复举报。

## Next 16 Cache Components 的坑（重要）

- `next.config.ts` 开了 `cacheComponents`，路由里写 `export const dynamic = 'force-dynamic'` 会直接编译失败（"not compatible with nextConfig.cacheComponents"）。
- 需要动态的 GET 路由（如 `api/night-card`）在函数开头 `await connection()`（`next/server`）即可，构建产物显示 `ƒ`。

## 埋点表 AnalyticsEvent（重要）

- 新增表用 raw SQL 建（`CREATE TABLE "AnalyticsEvent"` + 索引），再用 `npx prisma migrate diff --from-url file:./prisma/dev.db --to-schema-datamodel prisma/schema.prisma --script` 校验为空 diff，比 `db push` 安全。
- 事件去重靠 `dedupeKey` 唯一索引 + 捕获 P2002；「次数」类事件不要设 dedupeKey。
- 漏斗必须逐层取交集，否则独立去重会出现转化率 >100%。
- 看板 `GET /api/admin/analytics` 存 `day` 字符串（本地时区 YYYY-MM-DD），留存用 SQLite `date(cohort,'+N day')` 算，避免时区换算。

## 用户界面偏好（重要）

- 入口开关存在 `User.uiPrefs`（JSON `{speedChat,drift,wish}`），只有显式 `false` 才隐藏，空值/坏 JSON 一律回落全开；`src/lib/ui-prefs.ts` 同时给客户端与接口用，不引 prisma。
- 偏好接口 `GET/PATCH /api/auth/prefs` 局部更新（只处理请求里出现的键），`/api/auth/me` 直接下发原始 `uiPrefs`，前端 `parseUiPrefs` 解析。

## 随机密聊匹配池（重要）

- 匹配池 = 当天活跃的注册用户，见 `src/lib/active-users.ts`：visit 埋点 / LoginLog / 今日群消息 / 今日私聊 四路并集，再过滤游客、机器人、封禁、注销与双向拉黑。
- 不要退回「只看 LoginLog」：JWT 长期有效，用户不重新登录就没有当天登录日志，会出现「有人发言却匹配不到」。
- 游客卡片的人数来自 `countActiveRegisteredToday()`，文案是「今天已有 N 位同事来过」，不是「参与速聊人数」。
