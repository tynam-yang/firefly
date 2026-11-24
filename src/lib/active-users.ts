// 「当天活跃的注册用户」：随机匿名速聊的匹配池
//
// 为什么不能只看登录日志：
//   会话 JWT 有效期很长，很多人第二天、第三天仍然用着同一个 Cookie，
//   这一天根本不会产生新的 LoginLog。结果是「明明有人正在发言，却匹配不到人」。
// 因此活跃按「今天真的动过」来判断，取以下信号的并集：
//   1. 今天打开过聊天页（visit 埋点，按人/天去重）
//   2. 今天登录过（LoginLog success）
//   3. 今天发过群消息 / 私聊消息（跨零点一直没刷新页面，也能算到）
// 再统一过滤掉游客、机器人、封禁与注销账号，以及拉黑关系。

import { prisma } from './prisma';
import { dayKey } from './analytics';

/** 本地时区的今天 00:00 */
export function todayStart(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

type ActiveQuery = {
  /** 排除自己：匹配池里不该出现当前用户 */
  excludeUserId?: number;
};

/**
 * 当天活跃的注册用户 ID 列表（去重、随机序由调用方决定）。
 *
 * 实现上先把四个信号各自的候选 ID 汇总，再用一次 User 查询统一套用户状态与拉黑过滤，
 * 避免在每个信号上重复写一遍过滤条件。
 */
export async function todayActiveRegisteredIds(query: ActiveQuery = {}): Promise<number[]> {
  const { excludeUserId } = query;
  const start = todayStart();
  const day = dayKey();

  const [visits, logins, groupSenders, dmSenders] = await Promise.all([
    prisma.analyticsEvent.findMany({
      where: { name: 'visit', day, guest: false, userId: { not: null } },
      select: { userId: true },
    }),
    prisma.loginLog.findMany({
      where: { createdAt: { gte: start }, success: true },
      select: { userId: true },
    }),
    prisma.message.findMany({
      where: { createdAt: { gte: start } },
      select: { senderId: true },
    }),
    prisma.privateMessage.findMany({
      where: { createdAt: { gte: start } },
      select: { senderId: true },
    }),
  ]);

  const ids = new Set<number>();
  for (const v of visits) if (v.userId != null) ids.add(v.userId);
  for (const l of logins) ids.add(l.userId);
  for (const m of groupSenders) ids.add(m.senderId);
  for (const m of dmSenders) ids.add(m.senderId);
  if (excludeUserId != null) ids.delete(excludeUserId);
  if (ids.size === 0) return [];

  const users = await prisma.user.findMany({
    where: {
      id: { in: [...ids] },
      isGuest: false,
      isBot: false,
      banned: false,
      deletedAt: null,
      ...(excludeUserId != null
        ? {
            // 拉黑关系双向排除：不能匹配到拉黑我的人，也不能匹配到我拉黑的人
            blocksSent: { none: { blockedId: excludeUserId } },
            blocksReceived: { none: { blockerId: excludeUserId } },
          }
        : {}),
    },
    select: { id: true },
  });

  return users.map((u) => u.id);
}

/** 当天活跃的注册用户数（游客引导卡片用，不含任何身份信息） */
export async function countActiveRegisteredToday(): Promise<number> {
  return (await todayActiveRegisteredIds()).length;
}
