import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';

// 后台总览统计：把「人、内容、审核、互动」四个维度一次算完，
// 概览页只发一个请求就能铺满整屏，不用逐个接口等。
// 全部是聚合数字，不读任何消息正文。

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function daysAgoStart(n: number) {
  const d = startOfToday();
  d.setDate(d.getDate() - n);
  return d;
}

function localDayKey(d: Date) {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function ratio(part: number, total: number) {
  return total > 0 ? Math.round((part / total) * 1000) / 10 : null;
}

const TREND_DAYS = 14;

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const todayStart = startOfToday();
  const weekStart = daysAgoStart(6);
  const trendStart = daysAgoStart(TREND_DAYS - 1);
  const now = new Date();

  const [
    // —— 用户结构：一次 groupBy 拿到身份/封禁/性别三个维度 ——
    userGroups,
    userNewToday,
    userRegisteredToday,
    userNewWeek,
    checkinToday,

    // —— 消息与社群 ——
    messagesTotal,
    messagesToday,
    messagesWeek,
    messagesWithImage,
    privateTotal,
    privateToday,
    groupsTotal,
    groupsBanned,
    speakersToday,
    groupsActiveToday,

    // —— 漂流瓶 ——
    driftTotal,
    driftPool,
    driftFished,
    driftRemoved,
    driftTodayThrows,
    driftTodayFishes,
    driftTodayReplies,
    driftTodayThreads,
    driftReportPending,

    // —— 许愿墙 ——
    wishTotal,
    wishOpen,
    wishDone,
    wishRemoved,
    wishToday,
    wishTodayReplies,
    wishReportPending,

    // —— 相亲区 ——
    datingTotal,
    datingOpen,
    datingRemoved,
    datingToday,
    datingComments,
    datingTodayComments,
    datingContactPending,
    datingContactApproved,
    datingChatPending,
    datingReportPending,
    datingGenderGroups,

    // —— 默契测验 ——
    tacitTotal,
    tacitWaiting,
    tacitDone,
    tacitToday,
    tacitTodayDone,
    tacitParticipants,

    // —— 审核与安全 ——
    alertTotal,
    alertToday,
    alertPending,
    alertGroups,
    alertPendingBySeverity,
    blockedWords,
    ipBansActive,

    // —— 反馈与互动 ——
    feedbackTotal,
    feedbackPending,
    feedbackToday,
    pointsToday,
    pointsTotal,
    loginToday,
    loginFailToday,
  ] = await Promise.all([
    prisma.user.groupBy({
      by: ['isGuest', 'isBot', 'banned', 'gender'],
      where: { deletedAt: null },
      _count: { _all: true },
    }),
    prisma.user.count({ where: { deletedAt: null, createdAt: { gte: todayStart } } }),
    prisma.user.count({
      where: { deletedAt: null, isGuest: false, isBot: false, createdAt: { gte: todayStart } },
    }),
    prisma.user.count({ where: { deletedAt: null, createdAt: { gte: weekStart } } }),
    prisma.user.count({
      where: { deletedAt: null, isGuest: false, isBot: false, lastCheckInAt: { gte: todayStart } },
    }),

    prisma.message.count(),
    prisma.message.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.message.count({ where: { createdAt: { gte: weekStart } } }),
    prisma.message.count({ where: { imageUrl: { not: null } } }),
    prisma.privateMessage.count(),
    prisma.privateMessage.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.conversation.count({ where: { type: 'group', deletedAt: null } }),
    prisma.conversation.count({ where: { type: 'group', deletedAt: null, banned: true } }),
    prisma.message.groupBy({
      by: ['senderId'],
      where: { createdAt: { gte: todayStart } },
      _count: { _all: true },
    }),
    prisma.message.groupBy({
      by: ['conversationId'],
      where: { createdAt: { gte: todayStart } },
      _count: { _all: true },
    }),

    prisma.driftBottle.count(),
    prisma.driftBottle.count({ where: { status: 'pool', removedAt: null, hiddenAt: null } }),
    prisma.driftBottle.count({ where: { status: 'fished' } }),
    prisma.driftBottle.count({ where: { removedAt: { not: null } } }),
    prisma.driftBottle.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.driftBottle.count({ where: { fishedAt: { gte: todayStart } } }),
    prisma.driftBottle.count({ where: { repliedAt: { gte: todayStart } } }),
    prisma.driftBottleMessage.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.driftBottleReport.count({ where: { status: 'pending' } }),

    prisma.wish.count(),
    prisma.wish.count({ where: { status: 'open', removedAt: null, hiddenAt: null } }),
    prisma.wish.count({ where: { status: 'done' } }),
    prisma.wish.count({ where: { removedAt: { not: null } } }),
    prisma.wish.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.wishReply.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.wishReport.count({ where: { status: 'pending' } }),

    prisma.datingProfile.count(),
    prisma.datingProfile.count({ where: { status: 'open', removedAt: null, hiddenAt: null } }),
    prisma.datingProfile.count({ where: { status: 'removed' } }),
    prisma.datingProfile.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.datingComment.count(),
    prisma.datingComment.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.datingContactRequest.count({ where: { status: 'pending' } }),
    prisma.datingContactRequest.count({ where: { status: 'approved' } }),
    prisma.datingChatRequest.count({ where: { status: 'pending' } }),
    prisma.datingReport.count({ where: { status: 'pending' } }),
    prisma.datingProfile.groupBy({
      by: ['gender'],
      where: { status: 'open' },
      _count: { _all: true },
    }),

    prisma.tacitQuiz.count(),
    // 出卷人已交卷、对方还没来的，才是真的「卡在等人」
    prisma.tacitQuiz.count({
      where: { creatorDoneAt: { not: null }, completedAt: null },
    }),
    prisma.tacitQuiz.count({ where: { completedAt: { not: null } } }),
    prisma.tacitQuiz.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.tacitQuiz.count({ where: { completedAt: { gte: todayStart } } }),
    prisma.tacitQuiz.count({ where: { partnerId: { not: null } } }),

    prisma.moderationAlert.count(),
    prisma.moderationAlert.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.moderationAlert.count({ where: { handledAt: null } }),
    prisma.moderationAlert.groupBy({
      by: ['conversationId'],
      where: { handledAt: null },
      _count: { _all: true },
    }),
    prisma.moderationAlert.groupBy({
      by: ['severity'],
      where: { handledAt: null },
      _count: { _all: true },
    }),
    prisma.blockedWord.count(),
    prisma.ipBan.count({ where: { expiresAt: { gt: now } } }),

    prisma.feedback.count(),
    prisma.feedback.count({ where: { status: 'pending' } }),
    prisma.feedback.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.pointLog.aggregate({
      where: { createdAt: { gte: todayStart }, amount: { gt: 0 } },
      _sum: { amount: true },
    }),
    prisma.pointLog.aggregate({ where: { amount: { gt: 0 } }, _sum: { amount: true } }),
    prisma.loginLog.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.loginLog.count({ where: { createdAt: { gte: todayStart }, success: false } }),
  ]);

  // —— 用户结构汇总 ——
  let registered = 0;
  let guests = 0;
  let bots = 0;
  let banned = 0;
  const gender = { male: 0, female: 0, unknown: 0 };
  for (const g of userGroups) {
    const count = g._count._all;
    if (g.isBot) {
      bots += count;
      continue;
    }
    if (g.isGuest) guests += count;
    else {
      registered += count;
      if (g.gender === 'male') gender.male += count;
      else if (g.gender === 'female') gender.female += count;
      else gender.unknown += count;
    }
    if (g.banned) banned += count;
  }
  const deletedUsers = await prisma.user.count({ where: { deletedAt: { not: null } } });

  // —— 今日 24 小时消息分布 + 近 14 天趋势 + 近 30 天登录画像 ——
  const monthStart = daysAgoStart(29);
  const [
    todayMessages,
    trendMessageRows,
    trendUserRows,
    trendDriftRows,
    trendWishRows,
    trendAlertRows,
    deviceGroups,
    cityGroups,
  ] = await Promise.all([
      prisma.message.findMany({
        where: { createdAt: { gte: todayStart } },
        select: { createdAt: true },
      }),
      prisma.message.findMany({
        where: { createdAt: { gte: trendStart } },
        select: { createdAt: true },
      }),
      prisma.user.findMany({
        where: { deletedAt: null, createdAt: { gte: trendStart } },
        select: { createdAt: true, isGuest: true, isBot: true },
      }),
      prisma.driftBottle.findMany({
        where: { createdAt: { gte: trendStart } },
        select: { createdAt: true },
      }),
      prisma.wish.findMany({
        where: { createdAt: { gte: trendStart } },
        select: { createdAt: true },
      }),
      prisma.moderationAlert.findMany({
        where: { createdAt: { gte: trendStart } },
        select: { createdAt: true },
      }),
      prisma.loginLog.groupBy({
        by: ['browser'],
        where: { createdAt: { gte: monthStart }, browser: { not: null } },
        _count: { _all: true },
        orderBy: { _count: { browser: 'desc' } },
        take: 5,
      }),
      prisma.loginLog.groupBy({
        by: ['city'],
        where: { createdAt: { gte: monthStart }, city: { not: null } },
        _count: { _all: true },
        orderBy: { _count: { city: 'desc' } },
        take: 5,
      }),
    ]);

  const hours = Array.from({ length: 24 }, () => 0);
  for (const m of todayMessages) hours[new Date(m.createdAt).getHours()] += 1;

  const trendBuckets = new Map<
    string,
    { messages: number; users: number; guests: number; drift: number; wish: number; alerts: number }
  >();
  for (let i = 0; i < TREND_DAYS; i++) {
    const day = localDayKey(daysAgoStart(TREND_DAYS - 1 - i));
    trendBuckets.set(day, { messages: 0, users: 0, guests: 0, drift: 0, wish: 0, alerts: 0 });
  }
  const bump = (key: string, field: 'messages' | 'users' | 'guests' | 'drift' | 'wish' | 'alerts') => {
    const bucket = trendBuckets.get(key);
    if (bucket) bucket[field] += 1;
  };
  for (const r of trendMessageRows) bump(localDayKey(new Date(r.createdAt)), 'messages');
  for (const r of trendUserRows) {
    if (r.isBot) continue;
    const key = localDayKey(new Date(r.createdAt));
    if (r.isGuest) bump(key, 'guests');
    else bump(key, 'users');
  }
  for (const r of trendDriftRows) bump(localDayKey(new Date(r.createdAt)), 'drift');
  for (const r of trendWishRows) bump(localDayKey(new Date(r.createdAt)), 'wish');
  for (const r of trendAlertRows) bump(localDayKey(new Date(r.createdAt)), 'alerts');

  const trend = [...trendBuckets.entries()].map(([day, v]) => ({
    day,
    label: day.slice(5),
    ...v,
    newUsers: v.users + v.guests,
  }));

  const bySeverity = { normal: 0, danger: 0, extreme: 0, political: 0 };
  for (const s of alertPendingBySeverity) {
    const key = s.severity as keyof typeof bySeverity;
    if (key in bySeverity) bySeverity[key] += s._count._all;
  }

  const datingGender = { male: 0, female: 0, unknown: 0 };
  for (const g of datingGenderGroups) {
    const key = g.gender as keyof typeof datingGender;
    if (key in datingGender) datingGender[key] += g._count._all;
  }

  return NextResponse.json({
    generatedAt: now.toISOString(),
    users: {
      total: registered + guests + bots,
      registered,
      guests,
      bots,
      banned,
      deleted: deletedUsers,
      newToday: userNewToday,
      registeredToday: userRegisteredToday,
      newWeek: userNewWeek,
      checkinToday,
      gender,
    },
    messages: {
      total: messagesTotal,
      today: messagesToday,
      week: messagesWeek,
      images: messagesWithImage,
      privateTotal,
      privateToday,
      groups: groupsTotal,
      groupsBanned,
      activeGroupsToday: groupsActiveToday.length,
      speakersToday: speakersToday.length,
    },
    drift: {
      total: driftTotal,
      pool: driftPool,
      fished: driftFished,
      removed: driftRemoved,
      todayThrows: driftTodayThrows,
      todayFishes: driftTodayFishes,
      todayReplies: driftTodayReplies,
      todayThreads: driftTodayThreads,
      reportPending: driftReportPending,
      fishRate: ratio(driftFished, driftTotal),
    },
    wish: {
      total: wishTotal,
      open: wishOpen,
      done: wishDone,
      removed: wishRemoved,
      todayWishes: wishToday,
      todayReplies: wishTodayReplies,
      reportPending: wishReportPending,
      doneRate: ratio(wishDone, wishTotal),
    },
    dating: {
      total: datingTotal,
      open: datingOpen,
      removed: datingRemoved,
      todayCreated: datingToday,
      comments: datingComments,
      todayComments: datingTodayComments,
      contactPending: datingContactPending,
      contactApproved: datingContactApproved,
      chatPending: datingChatPending,
      reportPending: datingReportPending,
      gender: datingGender,
    },
    // 默契测验：只统计卷子层面，题目与答案内容不进后台
    tacit: {
      total: tacitTotal,
      waiting: tacitWaiting,
      done: tacitDone,
      today: tacitToday,
      todayDone: tacitTodayDone,
      participants: tacitParticipants,
      doneRate: ratio(tacitDone, tacitTotal),
    },
    moderation: {
      alertsTotal: alertTotal,
      alertsToday: alertToday,
      alertsPending: alertPending,
      alertGroups: alertGroups.length,
      bySeverity,
      blockedWords,
      ipBans: ipBansActive,
      reportsPending: {
        drift: driftReportPending,
        wish: wishReportPending,
        dating: datingReportPending,
        total: driftReportPending + wishReportPending + datingReportPending,
      },
    },
    feedback: {
      total: feedbackTotal,
      pending: feedbackPending,
      today: feedbackToday,
    },
    points: {
      todayGranted: pointsToday._sum.amount ?? 0,
      totalGranted: pointsTotal._sum.amount ?? 0,
    },
    login: {
      today: loginToday,
      todayFailed: loginFailToday,
    },
    // 近 30 天登录画像：只取前 5，够看清「大家用什么来、从哪来」
    devices: deviceGroups.map((d) => ({
      name: d.browser ?? '未知',
      count: d._count._all,
    })),
    cities: cityGroups.map((c) => ({
      name: c.city ?? '未知',
      count: c._count._all,
    })),
    hours,
    trend,
  });
}
