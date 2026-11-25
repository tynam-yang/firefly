import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';
import { dayKey, dayOffset } from '@/lib/analytics';

// 今日运营快照：把「今天」拆成 人气 / 对话 / 玩法 / 风控 四个维度，
// 每个数字都带昨日与近 7 天两条参照线，避免单看一个 0 以为系统坏了。
//
// 实现说明：
//   - 时间边界统一在服务端按本地时区算，埋点表按 day 字符串过滤，
//     业务表按 createdAt（Sqlite 下 Prisma 存的是毫秒整数）过滤。
//   - 一次 SELECT 里用 75 个子查询把三档口径全部取回，只走一次数据库往返。
//   - 除「今日增量」外还给了 stock（池中 / 墙上 / 在架 / 待处理），
//     这类存量数字让人看得出站点是活的。

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

type RangeKey = 't' | 'y' | 'w'; // 今日 / 昨日 / 近 7 天
const RANGE_KEYS: RangeKey[] = ['t', 'y', 'w'];

type MetricDef = {
  key: string;
  label: string;
  unit?: string;
  /** 归属维度：people / talk / play / risk */
  group: 'people' | 'talk' | 'play' | 'risk';
  /** 玩法维度里的三区小标题 */
  cluster?: string;
  /** 返回一条完整子查询，r 决定取哪一档时间 */
  sql: (r: RangeKey) => string;
};

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const now = new Date();
  const today = dayKey(now);
  const yesterday = dayOffset(-1);
  const weekStartDay = dayOffset(-6);

  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const yesterdayMs = todayMs - 86400000;
  const weekStartMs = todayMs - 6 * 86400000;

  // 埋点表：按 day（YYYY-MM-DD）过滤，近 7 天含今天
  const dayRange = (r: RangeKey) =>
    r === 'w' ? `"day" >= '${weekStartDay}'` : `"day" = '${r === 't' ? today : yesterday}'`;

  // 业务表：createdAt 等时间列在 Sqlite 里是毫秒整数
  const msRange = (r: RangeKey, col: string) => {
    if (r === 't') return `${col} >= ${todayMs}`;
    if (r === 'y') return `${col} >= ${yesterdayMs} AND ${col} < ${todayMs}`;
    return `${col} >= ${weekStartMs}`;
  };

  const metrics: MetricDef[] = [
    // ── 人气：今天来了谁 ───────────────────────────────────────────
    {
      key: 'active',
      group: 'people',
      label: '活跃人数',
      unit: '人',
      sql: (r) =>
        `SELECT COUNT(DISTINCT "userId") FROM "AnalyticsEvent" WHERE ${dayRange(r)} AND "name" = 'visit'`,
    },
    {
      key: 'registeredActive',
      group: 'people',
      label: '注册活跃',
      unit: '人',
      sql: (r) =>
        `SELECT COUNT(DISTINCT "userId") FROM "AnalyticsEvent" WHERE ${dayRange(r)} AND "name" = 'visit' AND "guest" = 0`,
    },
    {
      key: 'guestActive',
      group: 'people',
      label: '游客活跃',
      unit: '人',
      sql: (r) =>
        `SELECT COUNT(DISTINCT "userId") FROM "AnalyticsEvent" WHERE ${dayRange(r)} AND "name" = 'visit' AND "guest" = 1`,
    },
    {
      key: 'newGuest',
      group: 'people',
      label: '新游客',
      unit: '人',
      sql: (r) =>
        `SELECT COUNT(*) FROM "AnalyticsEvent" WHERE ${dayRange(r)} AND "name" = 'guest_enter'`,
    },
    {
      key: 'newRegister',
      group: 'people',
      label: '注册完成',
      unit: '人',
      sql: (r) =>
        `SELECT COUNT(*) FROM "AnalyticsEvent" WHERE ${dayRange(r)} AND "name" = 'register_complete'`,
    },
    {
      key: 'checkin',
      group: 'people',
      label: '今日签到',
      unit: '人',
      sql: (r) =>
        `SELECT COUNT(*) FROM "User" WHERE ${msRange(r, '"lastCheckInAt"')} AND "isGuest" = 0 AND "deletedAt" IS NULL`,
    },

    // ── 对话：说了多少话 ──────────────────────────────────────────
    {
      key: 'groupMsg',
      group: 'talk',
      label: '群消息',
      unit: '条',
      sql: (r) => `SELECT COUNT(*) FROM "Message" WHERE ${msRange(r, '"createdAt"')}`,
    },
    {
      key: 'privateMsg',
      group: 'talk',
      label: '私聊消息',
      unit: '条',
      sql: (r) => `SELECT COUNT(*) FROM "PrivateMessage" WHERE ${msRange(r, '"createdAt"')}`,
    },
    {
      key: 'speakers',
      group: 'talk',
      label: '发言人数',
      unit: '人',
      sql: (r) =>
        `SELECT COUNT(*) FROM (
           SELECT "senderId" AS uid FROM "Message" WHERE ${msRange(r, '"createdAt"')}
           UNION
           SELECT "senderId" AS uid FROM "PrivateMessage" WHERE ${msRange(r, '"createdAt"')}
         )`,
    },
    {
      key: 'activeGroups',
      group: 'talk',
      label: '活跃群聊',
      unit: '个',
      sql: (r) =>
        `SELECT COUNT(DISTINCT "conversationId") FROM "Message" WHERE ${msRange(r, '"createdAt"')}`,
    },
    {
      key: 'speedchat',
      group: 'talk',
      label: '速聊开场',
      unit: '场',
      sql: (r) =>
        `SELECT COUNT(*) FROM "Conversation" WHERE ${msRange(r, '"createdAt"')} AND "anonymous" = 1`,
    },

    // ── 玩法：三区互动 ───────────────────────────────────────────
    {
      key: 'driftThrow',
      group: 'play',
      label: '投放',
      unit: '个',
      cluster: '漂流瓶',
      sql: (r) => `SELECT COUNT(*) FROM "DriftBottle" WHERE ${msRange(r, '"createdAt"')}`,
    },
    {
      key: 'driftFish',
      group: 'play',
      label: '捞取',
      unit: '个',
      cluster: '漂流瓶',
      sql: (r) => `SELECT COUNT(*) FROM "DriftBottle" WHERE ${msRange(r, '"fishedAt"')}`,
    },
    {
      key: 'driftReply',
      group: 'play',
      label: '回信',
      unit: '封',
      cluster: '漂流瓶',
      sql: (r) => `SELECT COUNT(*) FROM "DriftBottle" WHERE ${msRange(r, '"repliedAt"')}`,
    },
    {
      key: 'wishPost',
      group: 'play',
      label: '许愿',
      unit: '条',
      cluster: '许愿墙',
      sql: (r) => `SELECT COUNT(*) FROM "Wish" WHERE ${msRange(r, '"createdAt"')}`,
    },
    {
      key: 'wishReply',
      group: 'play',
      label: '回应',
      unit: '条',
      cluster: '许愿墙',
      sql: (r) => `SELECT COUNT(*) FROM "WishReply" WHERE ${msRange(r, '"createdAt"')}`,
    },
    {
      key: 'datingCreate',
      group: 'play',
      label: '新资料',
      unit: '份',
      cluster: '相亲区',
      sql: (r) => `SELECT COUNT(*) FROM "DatingProfile" WHERE ${msRange(r, '"createdAt"')}`,
    },
    {
      key: 'datingComment',
      group: 'play',
      label: '留言',
      unit: '条',
      cluster: '相亲区',
      sql: (r) => `SELECT COUNT(*) FROM "DatingComment" WHERE ${msRange(r, '"createdAt"')}`,
    },
    {
      key: 'datingContact',
      group: 'play',
      label: '联系方式申请',
      unit: '次',
      cluster: '相亲区',
      sql: (r) => `SELECT COUNT(*) FROM "DatingContactRequest" WHERE ${msRange(r, '"createdAt"')}`,
    },

    // ── 风控：需不需要人管 ───────────────────────────────────────
    {
      key: 'newReports',
      group: 'risk',
      label: '新增举报',
      unit: '条',
      sql: (r) =>
        `SELECT (SELECT COUNT(*) FROM "DriftBottleReport" WHERE ${msRange(r, '"createdAt"')})
              + (SELECT COUNT(*) FROM "WishReport" WHERE ${msRange(r, '"createdAt"')})
              + (SELECT COUNT(*) FROM "DatingReport" WHERE ${msRange(r, '"createdAt"')})`,
    },
    {
      key: 'handledReports',
      group: 'risk',
      label: '举报已处理',
      unit: '条',
      sql: (r) =>
        `SELECT (SELECT COUNT(*) FROM "DriftBottleReport" WHERE ${msRange(r, '"handledAt"')})
              + (SELECT COUNT(*) FROM "WishReport" WHERE ${msRange(r, '"handledAt"')})
              + (SELECT COUNT(*) FROM "DatingReport" WHERE ${msRange(r, '"handledAt"')})`,
    },
    {
      key: 'riskAlerts',
      group: 'risk',
      label: '风险言论',
      unit: '条',
      sql: (r) => `SELECT COUNT(*) FROM "ModerationAlert" WHERE ${msRange(r, '"createdAt"')}`,
    },
    {
      key: 'masked',
      group: 'risk',
      label: '屏蔽词命中',
      unit: '条',
      sql: (r) =>
        `SELECT (SELECT COUNT(*) FROM "DriftBottle" WHERE ${msRange(r, '"createdAt"')} AND "riskLevel" = 'masked')
              + (SELECT COUNT(*) FROM "Wish" WHERE ${msRange(r, '"createdAt"')} AND "riskLevel" = 'masked')
              + (SELECT COUNT(*) FROM "DatingComment" WHERE ${msRange(r, '"createdAt"')} AND "riskLevel" = 'masked')`,
    },
    {
      key: 'speedGate',
      group: 'risk',
      label: '速聊被拦',
      unit: '次',
      sql: (r) =>
        `SELECT COUNT(*) FROM "AnalyticsEvent" WHERE ${dayRange(r)} AND "name" = 'gate_speedchat'`,
    },
  ];

  const selects = metrics.flatMap((m) =>
    RANGE_KEYS.map((r) => `(${m.sql(r)}) AS "${m.key}_${r}"`),
  );

  const stockSql = `SELECT
    (SELECT COUNT(*) FROM "DriftBottle" WHERE "status" = 'pool' AND "expiresAt" > ${todayMs}) AS "driftPool",
    (SELECT COUNT(*) FROM "Wish" WHERE "status" = 'open') AS "wishOpen",
    (SELECT COUNT(*) FROM "DatingProfile" WHERE "status" = 'open') AS "datingOpen",
    (SELECT COUNT(*) FROM "DriftBottleReport" WHERE "status" = 'pending') AS "driftPending",
    (SELECT COUNT(*) FROM "WishReport" WHERE "status" = 'pending') AS "wishPending",
    (SELECT COUNT(*) FROM "DatingReport" WHERE "status" = 'pending') AS "datingPending",
    (SELECT COUNT(*) FROM "Conversation" WHERE "type" = 'group' AND "deletedAt" IS NULL) AS "groups",
    (SELECT COUNT(*) FROM "User" WHERE "isGuest" = 0 AND "deletedAt" IS NULL) AS "registered"`;

  let row: Record<string, unknown> = {};
  let stock: Record<string, unknown> = {};
  try {
    [row, stock] = await Promise.all([
      prisma.$queryRawUnsafe<Record<string, unknown>[]>(`SELECT ${selects.join(', ')}`).then(
        (rows) => rows[0] ?? {},
      ),
      prisma.$queryRawUnsafe<Record<string, unknown>[]>(stockSql).then((rows) => rows[0] ?? {}),
    ]);
  } catch {
    // 空库或表结构未同步时不让概览整页崩，前端会显示「暂无数据」
    return NextResponse.json({
      date: today,
      weekday: WEEKDAYS[now.getDay()],
      generatedAt: new Date().toISOString(),
      empty: true,
      stock: {},
      groups: [],
    });
  }

  const num = (obj: Record<string, unknown>, key: string) => Number(obj[key] ?? 0) || 0;

  const groups = [
    { key: 'people', label: '人气', caption: '来了多少人' },
    { key: 'talk', label: '对话', caption: '说了多少话' },
    { key: 'play', label: '玩法', caption: '三区互动' },
    { key: 'risk', label: '风控', caption: '要不要人管' },
  ].map((g) => ({
    ...g,
    metrics: metrics
      .filter((m) => m.group === g.key)
      .map((m) => ({
        key: m.key,
        label: m.label,
        unit: m.unit ?? '',
        cluster: m.cluster ?? '',
        today: num(row, `${m.key}_t`),
        prev: num(row, `${m.key}_y`),
        week: num(row, `${m.key}_w`),
      })),
  }));

  return NextResponse.json({
    date: today,
    weekday: WEEKDAYS[now.getDay()],
    generatedAt: new Date().toISOString(),
    empty: false,
    stock: {
      driftPool: num(stock, 'driftPool'),
      wishOpen: num(stock, 'wishOpen'),
      datingOpen: num(stock, 'datingOpen'),
      pendingReports:
        num(stock, 'driftPending') + num(stock, 'wishPending') + num(stock, 'datingPending'),
      groups: num(stock, 'groups'),
      registered: num(stock, 'registered'),
    },
    groups,
  });
}
