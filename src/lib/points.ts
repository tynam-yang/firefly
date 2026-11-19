// 积分系统：注册用户参与，游客不参与
import { prisma } from './prisma';
import { EXP_RULES, addExp } from './titles';

export const INITIAL_POINTS = 100;
export const CHECK_IN_POINTS = 5;
// 连续签到每满 7 天额外奖励
export const STREAK_BONUS_CYCLE = 7;
export const STREAK_BONUS_POINTS = 20;
export const CHAIN_POINTS = 2;
export const RIDDLE_POINTS = 2;
// 每日通过游戏最多获得的积分
export const DAILY_CHAIN_LIMIT = 10;
export const DAILY_RIDDLE_LIMIT = 6;
// 每天可打劫次数
export const DAILY_ROB_LIMIT = 5;

export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export type PointUser = {
  id: number;
  name: string;
  points: number;
  isGuest: boolean;
  isBot: boolean;
};

export async function getPointUser(userId: number) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, points: true, isGuest: true, isBot: true },
  });
}

export async function getBalance(userId: number) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { points: true },
  });
  return user?.points ?? 0;
}

async function addPoints(userId: number, amount: number, reason: string) {
  const [user] = await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { points: { increment: amount } },
    }),
    prisma.pointLog.create({ data: { userId, amount, reason } }),
  ]);
  return user.points;
}

// 签到统计（用于成就徽章判断）
export type CheckInStats = { streak: number; total: number };

// 成就徽章：满足条件即点亮，纯派生无需单独存表
export type CheckInBadge = {
  key: string;
  name: string;
  icon: string;
  desc: string;
  earned: (s: CheckInStats) => boolean;
};

export const CHECK_IN_BADGES: CheckInBadge[] = [
  { key: 'first', name: '初来乍到', icon: '🐣', desc: '首次签到', earned: (s) => s.total >= 1 },
  { key: 'week', name: '打卡一周', icon: '🗓️', desc: '累计签到 7 天', earned: (s) => s.total >= 7 },
  { key: 'month', name: '月度全勤', icon: '🏅', desc: '累计签到 30 天', earned: (s) => s.total >= 30 },
  { key: 'hundred', name: '百日老铁', icon: '💯', desc: '累计签到 100 天', earned: (s) => s.total >= 100 },
  { key: 'streak3', name: '三日不断', icon: '🔥', desc: '连续签到 3 天', earned: (s) => s.streak >= 3 },
  { key: 'streak7', name: '一周坚持', icon: '⭐', desc: '连续签到 7 天', earned: (s) => s.streak >= 7 },
  { key: 'streak15', name: '半月毅力', icon: '🌟', desc: '连续签到 15 天', earned: (s) => s.streak >= 15 },
  { key: 'streak30', name: '全勤之王', icon: '👑', desc: '连续签到 30 天', earned: (s) => s.streak >= 30 },
];

// 断签后连续天数应显示为 0（存量的 checkInStreak 只在下次签到时才重置）
function displayStreak(streak: number, lastCheckInAt: Date | null) {
  if (!lastCheckInAt) return 0;
  const yesterday = startOfToday();
  yesterday.setDate(yesterday.getDate() - 1);
  return lastCheckInAt >= yesterday ? streak : 0;
}

export type CheckInResult = {
  ok: boolean;
  reason: 'nouser' | 'done' | null; // 成功时为 null
  points: number;
  streak: number;
  total: number;
  exp: number;
  expGain: number;
  bonus: number;
  unlocked: CheckInBadge[];
};

// 每日签到：每天一次，+5 积分；连续每满 7 天额外奖励；同时获得成长值
export async function checkIn(userId: number): Promise<CheckInResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      points: true,
      exp: true,
      lastCheckInAt: true,
      checkInStreak: true,
      checkInTotal: true,
    },
  });
  if (!user) {
    return {
      ok: false,
      reason: 'nouser',
      points: 0,
      streak: 0,
      total: 0,
      exp: 0,
      expGain: 0,
      bonus: 0,
      unlocked: [],
    };
  }

  // 今天已签到
  if (user.lastCheckInAt && user.lastCheckInAt >= startOfToday()) {
    return {
      ok: false,
      reason: 'done',
      points: user.points,
      streak: displayStreak(user.checkInStreak, user.lastCheckInAt),
      total: user.checkInTotal,
      exp: user.exp,
      expGain: 0,
      bonus: 0,
      unlocked: [],
    };
  }

  // 昨天签过 → 连续；否则从 1 重新开始
  const yesterday = startOfToday();
  yesterday.setDate(yesterday.getDate() - 1);
  const last = user.lastCheckInAt;
  const streak = last && last >= yesterday ? user.checkInStreak + 1 : 1;
  const total = user.checkInTotal + 1;
  const bonus = streak % STREAK_BONUS_CYCLE === 0 ? STREAK_BONUS_POINTS : 0;
  const expGain = EXP_RULES.checkIn + (bonus > 0 ? EXP_RULES.streakBonus : 0);

  // 结算前后对比，找出本次新点亮的徽章
  const before: CheckInStats = { streak: user.checkInStreak, total: user.checkInTotal };
  const after: CheckInStats = { streak, total };
  const unlocked = CHECK_IN_BADGES.filter(
    (b) => b.earned(after) && !b.earned(before),
  );

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: userId },
      data: {
        points: { increment: CHECK_IN_POINTS + bonus },
        exp: { increment: expGain },
        lastCheckInAt: new Date(),
        checkInStreak: streak,
        checkInTotal: total,
      },
      select: { points: true, exp: true },
    });
    await tx.pointLog.create({
      data: { userId, amount: CHECK_IN_POINTS, reason: '签到' },
    });
    if (bonus > 0) {
      await tx.pointLog.create({
        data: { userId, amount: bonus, reason: '连续签到奖励' },
      });
    }
    return updated;
  });

  return {
    ok: true,
    reason: null,
    points: result.points,
    exp: result.exp,
    expGain,
    streak,
    total,
    bonus,
    unlocked,
  };
}

// 签到档案：连续 / 累计天数 + 已获得的徽章
export async function getCheckInProfile(userId: number) {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { checkInStreak: true, checkInTotal: true, lastCheckInAt: true },
  });
  const stats: CheckInStats = {
    streak: displayStreak(u?.checkInStreak ?? 0, u?.lastCheckInAt ?? null),
    total: u?.checkInTotal ?? 0,
  };
  return {
    ...stats,
    badges: CHECK_IN_BADGES.filter((b) => b.earned(stats)),
  };
}

// 游戏积分：按当日该类目已获得的积分封顶，避免刷分
export async function awardGamePoints(
  userId: number,
  amount: number,
  reason: string,
  dailyLimit: number,
) {
  const earned = await prisma.pointLog.aggregate({
    _sum: { amount: true },
    where: { userId, reason, createdAt: { gte: startOfToday() } },
  });
  const used = Math.max(0, earned._sum.amount ?? 0);
  const remain = Math.max(0, dailyLimit - used);

  if (remain <= 0) {
    return { awarded: 0, capped: true, points: await getBalance(userId) };
  }

  const gain = Math.min(amount, remain);
  const points = await addPoints(userId, gain, reason);
  // 游戏得分同时获得成长值
  await addExp(userId, EXP_RULES.game);
  return { awarded: gain, capped: gain < amount, points };
}

// 按昵称找注册好友（优先最长匹配）
export async function findFriendByName(name: string) {
  if (!name) return null;
  const candidates = await prisma.user.findMany({
    where: { isGuest: false, isBot: false },
    select: { id: true, name: true },
  });
  return (
    candidates
      .filter((c) => c.name && name.startsWith(c.name))
      .sort((a, b) => b.name.length - a.name.length)[0] ?? null
  );
}

// 按昵称找任意用户（含游客），用于提示「对方还没注册」
export async function findUserByName(name: string) {
  if (!name) return null;
  const candidates = await prisma.user.findMany({
    where: { isBot: false },
    select: { id: true, name: true, isGuest: true },
  });
  return (
    candidates
      .filter((c) => c.name && name.startsWith(c.name))
      .sort((a, b) => b.name.length - a.name.length)[0] ?? null
  );
}

// 送积分：余额不足时返回 null
export async function giftPoints(
  fromId: number,
  toId: number,
  toName: string,
  amount: number,
) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.user.updateMany({
      where: { id: fromId, points: { gte: amount } },
      data: { points: { decrement: amount } },
    });
    if (updated.count === 0) return null;

    await tx.user.update({
      where: { id: toId },
      data: { points: { increment: amount } },
    });
    await tx.pointLog.create({
      data: { userId: fromId, amount: -amount, reason: `送积分给${toName}` },
    });
    await tx.pointLog.create({
      data: { userId: toId, amount, reason: '好友赠送' },
    });

    const me = await tx.user.findUnique({
      where: { id: fromId },
      select: { points: true },
    });
    return me?.points ?? 0;
  });
}

export type RobResult =
  | { kind: 'limit'; remaining: 0 }
  | { kind: 'empty'; remaining: number }
  | { kind: 'success'; amount: number; points: number; remaining: number }
  | { kind: 'fail'; amount: number; points: number; remaining: number };

// 打劫好友：每天 5 次，成功抢到积分，失败自己扣积分
export async function robPoints(
  userId: number,
  target: { id: number; name: string },
): Promise<RobResult> {
  const used = await prisma.pointLog.count({
    where: {
      userId,
      reason: { in: ['打劫成功', '打劫失败'] },
      createdAt: { gte: startOfToday() },
    },
  });
  const remaining = Math.max(0, DAILY_ROB_LIMIT - used);
  if (remaining <= 0) return { kind: 'limit', remaining: 0 };

  const [targetUser, me] = await Promise.all([
    prisma.user.findUnique({ where: { id: target.id }, select: { points: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { points: true } }),
  ]);
  if (!targetUser || !me) return { kind: 'limit', remaining: 0 };

  const success = Math.random() < 0.5;

  if (success) {
    const steal = Math.min(1 + Math.floor(Math.random() * 10), targetUser.points);
    if (steal <= 0) {
      await prisma.pointLog.create({
        data: { userId, amount: 0, reason: '打劫失败' },
      });
      return { kind: 'empty', remaining: remaining - 1 };
    }

    const points = await prisma.$transaction(async (tx) => {
      const taken = await tx.user.updateMany({
        where: { id: target.id, points: { gte: steal } },
        data: { points: { decrement: steal } },
      });
      if (taken.count === 0) return me.points;

      const updated = await tx.user.update({
        where: { id: userId },
        data: { points: { increment: steal } },
        select: { points: true },
      });
      await tx.pointLog.create({
        data: { userId, amount: steal, reason: '打劫成功' },
      });
      await tx.pointLog.create({
        data: { userId: target.id, amount: -steal, reason: '被打劫' },
      });
      return updated.points;
    });

    return { kind: 'success', amount: steal, points, remaining: remaining - 1 };
  }

  const lose = Math.min(
    1 + Math.floor(Math.random() * 5),
    Math.max(0, me.points),
  );
  const points = await prisma.$transaction(async (tx) => {
    if (lose > 0) {
      await tx.user.update({
        where: { id: userId },
        data: { points: { decrement: lose } },
      });
    }
    await tx.pointLog.create({
      data: { userId, amount: -lose, reason: '打劫失败' },
    });
    const updated = await tx.user.findUnique({
      where: { id: userId },
      select: { points: true },
    });
    return updated?.points ?? 0;
  });

  return { kind: 'fail', amount: lose, points, remaining: remaining - 1 };
}

// 我的积分与排名（只统计注册用户，排除游客和机器人）
export async function getMyRank(userId: number) {
  const me = await prisma.user.findUnique({
    where: { id: userId },
    select: { points: true },
  });
  if (!me) return { points: 0, rank: 0, total: 0 };

  const [higher, total] = await Promise.all([
    prisma.user.count({
      where: { isGuest: false, isBot: false, deletedAt: null, points: { gt: me.points } },
    }),
    prisma.user.count({ where: { isGuest: false, isBot: false, deletedAt: null } }),
  ]);

  return { points: me.points, rank: higher + 1, total };
}

export async function getLeaderboard(limit = 10) {
  return prisma.user.findMany({
    where: { isGuest: false, isBot: false, deletedAt: null },
    orderBy: [{ points: 'desc' }, { id: 'asc' }],
    take: limit,
    select: { id: true, name: true, points: true },
  });
}
