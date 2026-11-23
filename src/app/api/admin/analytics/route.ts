import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';
import { dayKey, dayOffset } from '@/lib/analytics';

// 运营看板：转化漏斗、次日 / 7 日留存、签到率，以及最关键的「速聊被拦」次数。
// 全部基于 AnalyticsEvent 的轻量聚合，不查消息正文。

type EventRow = {
  name: string;
  userId: number | null;
  guest: boolean;
  source: string | null;
  day: string;
};

// 唯一人数：同一用户多天多次只算一次
function uniqueUsers(rows: EventRow[], names: string[]) {
  const set = new Set<number>();
  for (const r of rows) {
    if (r.userId && names.includes(r.name)) set.add(r.userId);
  }
  return set.size;
}

function countBy(rows: EventRow[], name: string) {
  return rows.filter((r) => r.name === name).length;
}

export async function GET(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const raw = parseInt(searchParams.get('days') ?? '14', 10) || 14;
  const days = Math.min(90, Math.max(1, raw));
  const today = dayKey();
  const from = dayOffset(-(days - 1));
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const [rows, retentionRows, checkedIn] = await Promise.all([
    prisma.analyticsEvent.findMany({
      where: { day: { gte: from } },
      select: { name: true, userId: true, guest: true, source: true, day: true },
    }) as Promise<EventRow[]>,
    // 首次活跃日（cohort）可能早于统计窗口，所以不在子查询里过滤窗口
    prisma.$queryRawUnsafe<
      { cohort: string; size: number; d1: number; d7: number }[]
    >(
      `WITH firsts AS (
         SELECT "userId" AS uid, MIN(day) AS cohort
         FROM "AnalyticsEvent"
         WHERE name = 'visit' AND "userId" IS NOT NULL
         GROUP BY "userId"
       )
       SELECT f.cohort AS cohort,
              COUNT(*) AS size,
              SUM(CASE WHEN EXISTS (
                    SELECT 1 FROM "AnalyticsEvent" e
                    WHERE e."userId" = f.uid AND e.name = 'visit'
                      AND e.day = date(f.cohort, '+1 day')
                  ) THEN 1 ELSE 0 END) AS d1,
              SUM(CASE WHEN EXISTS (
                    SELECT 1 FROM "AnalyticsEvent" e
                    WHERE e."userId" = f.uid AND e.name = 'visit'
                      AND e.day = date(f.cohort, '+7 day')
                  ) THEN 1 ELSE 0 END) AS d7
       FROM firsts f
       WHERE f.cohort >= ?
       GROUP BY f.cohort
       ORDER BY f.cohort DESC`,
      from,
    ),
    prisma.user.count({
      where: { isGuest: false, deletedAt: null, lastCheckInAt: { gte: todayStart } },
    }),
  ]);

  const todayRows = rows.filter((r) => r.day === today);

  const activeToday = uniqueUsers(todayRows, ['visit']);
  const registeredActiveToday = new Set(
    todayRows.filter((r) => r.userId && !r.guest).map((r) => r.userId as number),
  ).size;
  const guestActiveToday = new Set(
    todayRows.filter((r) => r.userId && r.guest).map((r) => r.userId as number),
  ).size;

  // 速聊被拦：这是最直接的「损失注册量」，按次数统计，同时给出去重人数
  const speedGateToday = todayRows.filter((r) => r.name === 'gate_speedchat');
  const speedGateRange = rows.filter((r) => r.name === 'gate_speedchat');

  // 每日序列：visit 已按人/天去重，条数即活跃人数
  const series = Array.from({ length: days }, (_, i) => {
    const day = dayOffset(-(days - 1 - i));
    const dayRows = rows.filter((r) => r.day === day);
    return {
      day,
      label: day.slice(5),
      active: uniqueUsers(dayRows, ['visit']),
      guestEnter: countBy(dayRows, 'guest_enter'),
      guestMessage: uniqueUsers(dayRows, ['guest_message']),
      gateSpeedchat: countBy(dayRows, 'gate_speedchat'),
      registerComplete: countBy(dayRows, 'register_complete'),
    };
  });

  // 漏斗用「新游客」口径，并且逐层取交集，保证人数单调不增：
  // 游客进入 → 其中开口 → 其中触达注册墙 → 其中注册完成。
  // 不走游客身份的直接手机号注册不计入这条漏斗（那是另一条路径）。
  const setOf = (names: string[]) => {
    const set = new Set<number>();
    for (const r of rows) if (r.userId && names.includes(r.name)) set.add(r.userId);
    return set;
  };
  const intersect = (a: Set<number>, b: Set<number>) =>
    new Set([...a].filter((id) => b.has(id)));

  const enterSet = setOf(['guest_enter']);
  const messageSet = intersect(enterSet, setOf(['guest_message']));
  const gateSet = intersect(messageSet, setOf(['gate_speedchat', 'gate_register']));
  const doneSet = intersect(gateSet, setOf(['register_complete']));

  const funnel = [
    { key: 'guest_enter', label: '游客进入', value: enterSet.size },
    { key: 'guest_message', label: '游客开口', value: messageSet.size },
    { key: 'gate', label: '触达注册墙', value: gateSet.size },
    { key: 'register_complete', label: '注册完成', value: doneSet.size },
  ];

  // 留存：只统计已经「到期」的 cohort，避免把今天的人算成次日流失
  const yesterday = dayOffset(-1);
  const weekAgo = dayOffset(-7);
  const mature1 = retentionRows.filter((r) => r.cohort <= yesterday);
  const mature7 = retentionRows.filter((r) => r.cohort <= weekAgo);
  const rate = (part: number, total: number) =>
    total > 0 ? Math.round((part / total) * 1000) / 10 : null;

  return NextResponse.json({
    days,
    today: {
      active: activeToday,
      registeredActive: registeredActiveToday,
      guestActive: guestActiveToday,
      guestEnter: countBy(todayRows, 'guest_enter'),
      guestMessage: uniqueUsers(todayRows, ['guest_message']),
      registerView: uniqueUsers(todayRows, ['register_view']),
      gateSpeedchat: speedGateToday.length,
      gateSpeedchatUsers: uniqueUsers(todayRows, ['gate_speedchat']),
      gateRegister: countBy(todayRows, 'gate_register'),
      registerComplete: countBy(todayRows, 'register_complete'),
    },
    range: {
      active: uniqueUsers(rows, ['visit']),
      guestEnter: uniqueUsers(rows, ['guest_enter']),
      guestMessage: uniqueUsers(rows, ['guest_message']),
      registerView: uniqueUsers(rows, ['register_view']),
      gateSpeedchat: speedGateRange.length,
      gateSpeedchatUsers: uniqueUsers(rows, ['gate_speedchat']),
      gateRegister: countBy(rows, 'gate_register'),
      registerComplete: countBy(rows, 'register_complete'),
      upgradeComplete: rows.filter(
        (r) => r.name === 'register_complete' && r.source === 'upgrade',
      ).length,
    },
    funnel,
    retention: {
      d1: {
        rate: rate(mature1.reduce((s, r) => s + Number(r.d1), 0), mature1.reduce((s, r) => s + Number(r.size), 0)),
        size: mature1.reduce((s, r) => s + Number(r.size), 0),
        retained: mature1.reduce((s, r) => s + Number(r.d1), 0),
      },
      d7: {
        rate: rate(mature7.reduce((s, r) => s + Number(r.d7), 0), mature7.reduce((s, r) => s + Number(r.size), 0)),
        size: mature7.reduce((s, r) => s + Number(r.size), 0),
        retained: mature7.reduce((s, r) => s + Number(r.d7), 0),
      },
      rows: retentionRows.map((r) => ({
        day: r.cohort,
        size: Number(r.size),
        d1: Number(r.d1),
        d7: Number(r.d7),
        mature1: r.cohort <= yesterday,
        mature7: r.cohort <= weekAgo,
      })),
    },
    checkin: {
      activeRegistered: registeredActiveToday,
      checkedIn,
      rate: rate(checkedIn, registeredActiveToday),
    },
    series,
  });
}
