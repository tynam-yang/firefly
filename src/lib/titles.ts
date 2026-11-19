// 头衔与成长值（EXP）系统
// 成长值来源：每日签到、群内互动、游戏得分；头衔按成长值分级
import { prisma } from './prisma';
import { EXP_RULES, getTitle } from './title-ladder';

// 等级表与计算逻辑放在纯模块 title-ladder，方便客户端复用；这里转发导出保持原有引用
export { EXP_RULES, TITLE_LEVELS, getTitle } from './title-ladder';
export type { TitleInfo, TitleLevel } from './title-ladder';

/** 增加成长值，返回最新成长值 */
export async function addExp(userId: number, amount: number) {
  if (amount <= 0) return 0;
  const user = await prisma.user.update({
    where: { id: userId },
    data: { exp: { increment: amount } },
    select: { exp: true },
  });
  return user.exp;
}

/**
 * 群内互动成长值：注册用户每天前 N 条群消息每条 +2
 * 用当日已发消息数作为计数依据，不需要额外的流水表
 */
export async function awardInteractionExp(userId: number) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isGuest: true, isBot: true, deletedAt: true },
  });
  if (!user || user.isGuest || user.isBot || user.deletedAt) return 0;

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayCount = await prisma.message.count({
    where: { senderId: userId, createdAt: { gte: todayStart } },
  });
  // 刚发出的这条也计入，超过上限后不再给成长值
  if (todayCount > EXP_RULES.interactionDailyLimit) return 0;
  return addExp(userId, EXP_RULES.interaction);
}

/** 我的头衔 + 全站排名 */
export async function getTitleProfile(userId: number) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { exp: true, isGuest: true, isBot: true },
  });
  if (!user) {
    return { title: getTitle(0), rank: 0, total: 0 };
  }
  const [higher, total] = await Promise.all([
    prisma.user.count({
      where: { isGuest: false, isBot: false, deletedAt: null, exp: { gt: user.exp } },
    }),
    prisma.user.count({ where: { isGuest: false, isBot: false, deletedAt: null } }),
  ]);
  return { title: getTitle(user.exp), rank: higher + 1, total };
}

/** 头衔排行榜：按成长值排序 */
export async function getTitleLeaderboard(limit = 10) {
  const users = await prisma.user.findMany({
    where: { isGuest: false, isBot: false, deletedAt: null },
    orderBy: [{ exp: 'desc' }, { id: 'asc' }],
    take: limit,
    select: { id: true, name: true, exp: true },
  });
  return users.map((u) => ({ ...u, title: getTitle(u.exp) }));
}
