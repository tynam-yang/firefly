// 短句漂流瓶：注册用户写一句话丢进池子，别人捞起即从池中消失，回信异步送达。
//
// 监管分三层，缺一不可：
//   1) 写入前：长度、联系方式、敏感链接、涉政、脏话、重复内容、每日次数与冷却，
//      违规直接拒绝，不落库；涉政与色情链接按聊天里的同一套规则封号。
//   2) 落库后：捞到的人可举报，同一瓶累计 3 人举报自动隐藏，后台可下架并封禁作者。
//   3) 读取时：过期、隐藏、下架、拉黑关系、自己的瓶子一律不进池子。
//
// 之所以把规则集中在这里：投放、捞取、回复三条路径必须用同一套判定，
// 否则改一处漏一处，很快就会出现「投放拦得住、回复拦不住」的口子。

import { prisma } from './prisma';
import {
  checkBareSensitive,
  checkPolitical,
  checkSensitiveLink,
  moderateText,
} from './moderation';
import { featureRejected, featureUser, type FeatureGuard } from './feature-access';

export const DRIFT = {
  /** 正文长度（按字符数，不是字节）：一个字也能投，只要不是空的 */
  minLength: 1,
  maxLength: 205,
  /** 每日次数上限 */
  dailyThrows: 5,
  dailyFishes: 5,
  dailyReports: 5,
  /** 两次投放之间的冷却 */
  throwCooldownMs: 60_000,
  /** 一瓶的寿命：到点自动离池 */
  expireDays: 7,
  /** 举报人数达到该值自动隐藏，等后台处理 */
  autoHideReports: 3,
} as const;

export type DriftRisk = 'normal' | 'masked';

export type DriftInspect =
  | { ok: true; content: string; riskLevel: DriftRisk }
  | { ok: false; error: string; strike?: 'link' | 'political' };

/** 同 driftRejected：显式守卫，避免 strictNullChecks 关闭时收窄失效 */
export function driftTextRejected(
  result: DriftInspect,
): result is { ok: false; error: string; strike?: 'link' | 'political' } {
  return !result.ok;
}

/** 本地时区的今天零点 */
export function driftDayStart(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export type DriftGuard = FeatureGuard;

/** 项目未开启 strictNullChecks，联合类型靠 ok 收窄不生效，这里用显式守卫 */
export function driftRejected(
  guard: DriftGuard,
): guard is { ok: false; error: string; status: number; reason: 'banned' | 'guest' | 'closed' } {
  return !guard.ok;
}

/**
 * 漂流瓶的使用资格：注册用户 + 未被封禁 + 上班时间。
 * 游客身份是一次性的，出了问题无从追溯，所以写与捞都只对注册用户开放。
 */
export async function driftUser(): Promise<DriftGuard> {
  const guard = await featureUser();
  // 访客提示换成漂流瓶自己的说法，比通用文案更具体
  if (featureRejected(guard) && guard.reason === 'guest') {
    return { ...guard, error: '漂流瓶仅对注册用户开放，注册后即可投瓶与捞瓶' };
  }
  return guard;
}

// 裸站名 / 明显的色情引流词：没有点号时聊天不算链接，但公开池子里不该出现
// （名单与许愿墙共用，放在 moderation 里）

/** 手机号 / 微信号等联系方式：漂流瓶里一律不许留，避免被当成引流工具 */
const CONTACT_PATTERN =
  /(?:1[3-9]\d{9})|(?:(?:微信|weixin|wechat|vx|wx|qq|扣扣)\s*(?:号|id)?\s*[:：]?\s*[a-zA-Z0-9_-]{5,})/i;

/**
 * 正文检查：所有写入路径（投放、回复）都走这里。
 * 返回修正后的文本（脏话按 * 屏蔽），或拒绝原因。
 */
export function inspectDriftText(input: string, customWords: string[] = []): DriftInspect {
  // 漂流瓶是一句话，换行与连续空白统一压成单个空格
  const text = input.replace(/\s+/g, ' ').trim();
  const length = Array.from(text).length;

  if (length < DRIFT.minLength) {
    return { ok: false, error: `至少写 ${DRIFT.minLength} 个字，一句话也算数` };
  }
  if (length > DRIFT.maxLength) {
    return { ok: false, error: `最多 ${DRIFT.maxLength} 个字，短一点更容易被捞起来` };
  }
  if (CONTACT_PATTERN.test(text)) {
    return { ok: false, error: '漂流瓶里不能留手机号、微信或 QQ' };
  }

  // 色情 / 引流网站与聊天里的处置一致：拒绝并永久封禁
  const link = checkSensitiveLink(text);
  if (link.hit) {
    return { ok: false, error: '内容包含敏感网站，已被拦截', strike: 'link' };
  }

  // 裸站名（没有点号，聊天里不算链接）在公开池子里同样不该出现：
  // 这里只拒绝、不封号，避免「随口提到」被误判成引流
  if (checkBareSensitive(text)) {
    return { ok: false, error: '内容包含不适信息，已被拦截' };
  }

  // 涉政言论：拒绝，并按聊天里的规则累计违规次数
  const political = checkPolitical(text);
  if (political.hit) {
    return { ok: false, error: '该内容涉及敏感话题，已被拦截', strike: 'political' };
  }

  const moderated = moderateText(text, customWords);
  // 辱骂与违法词直接拒绝：漂流瓶没有上下文，屏蔽成 ** 只会变成一句废话
  if (moderated.severity === 'danger' || moderated.severity === 'extreme') {
    return { ok: false, error: '这句话里有不文明用语，换个说法再试一次' };
  }

  return {
    ok: true,
    content: moderated.text,
    riskLevel: moderated.hit ? 'masked' : 'normal',
  };
}

export async function countTodayThrows(userId: number): Promise<number> {
  return prisma.driftBottle.count({
    where: { authorId: userId, createdAt: { gte: driftDayStart() } },
  });
}

export async function countTodayFishes(userId: number): Promise<number> {
  return prisma.driftBottle.count({
    where: { fishedById: userId, fishedAt: { gte: driftDayStart() } },
  });
}

export async function countTodayReports(userId: number): Promise<number> {
  return prisma.driftBottleReport.count({
    where: { reporterId: userId, createdAt: { gte: driftDayStart() } },
  });
}

/**
 * 投放前的额度检查：次数、冷却、重复内容、池子上限。
 * 返回 null 表示可以投，否则返回拒绝原因。
 */
export async function checkThrowAllowed(
  userId: number,
  content: string,
): Promise<string | null> {
  const [thrown, latest] = await Promise.all([
    countTodayThrows(userId),
    prisma.driftBottle.findFirst({
      where: { authorId: userId },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true, content: true },
    }),
  ]);

  if (thrown >= DRIFT.dailyThrows) {
    return `一天最多投 ${DRIFT.dailyThrows} 瓶，明天再来吧`;
  }

  if (latest && Date.now() - latest.createdAt.getTime() < DRIFT.throwCooldownMs) {
    const wait = Math.ceil(
      (DRIFT.throwCooldownMs - (Date.now() - latest.createdAt.getTime())) / 1000,
    );
    return `慢一点，${wait} 秒后再投下一瓶`;
  }

  // 同一句话 7 天内只允许投一次，避免刷屏与自我复制
  const duplicate = await prisma.driftBottle.findFirst({
    where: {
      authorId: userId,
      content,
      createdAt: { gte: new Date(Date.now() - DRIFT.expireDays * 24 * 3600_000) },
    },
    select: { id: true },
  });
  if (duplicate) return '这句话你已经投过了，换一句新的吧';

  return null;
}

/** 池子里过期的瓶子顺手清理：只清「还漂着且已过期」的，已捞走的不动 */
export async function sweepExpired(): Promise<void> {
  await prisma.driftBottle
    .updateMany({
      where: { status: 'pool', expiresAt: { lt: new Date() } },
      data: { status: 'removed', removedReason: '过期未被打捞' },
    })
    .catch(() => {});
}

/**
 * 随机捞一个瓶子并原子占用。
 * 排除：自己的、已隐藏、已过期、已下架、与自己有拉黑关系（双向）的作者。
 * 用 updateMany 带状态条件做「抢占」，避免两个人同时捞到同一瓶。
 */
export async function fishDriftBottle(userId: number) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const rows = await prisma.$queryRawUnsafe<{ id: string }[]>(
      `SELECT b.id FROM "DriftBottle" b
        WHERE b.status = 'pool'
          AND b.hiddenAt IS NULL
          AND b.expiresAt > ?
          AND b.authorId <> ?
          AND b.authorId NOT IN (SELECT "blockedId" FROM "UserBlock" WHERE "blockerId" = ?)
          AND b.authorId NOT IN (SELECT "blockerId" FROM "UserBlock" WHERE "blockedId" = ?)
          AND NOT EXISTS (
            SELECT 1 FROM "User" u WHERE u.id = b.authorId AND (u.banned = 1 OR u."deletedAt" IS NOT NULL)
          )
        ORDER BY RANDOM() LIMIT 1`,
      new Date(),
      userId,
      userId,
      userId,
    );

    const id = rows[0]?.id;
    if (!id) return null;

    const claimed = await prisma.driftBottle.updateMany({
      where: { id, status: 'pool', hiddenAt: null },
      data: { status: 'fished', fishedById: userId, fishedAt: new Date() },
    });
    if (claimed.count === 1) {
      return prisma.driftBottle.findUnique({ where: { id } });
    }
    // 被人抢先了，重试
  }
  return null;
}

/** 入口红点：别人回信但我还没读的瓶数 */
export async function unseenReplyCount(userId: number): Promise<number> {
  return prisma.driftBottle.count({
    where: {
      authorId: userId,
      reply: { not: null },
      replySeenAt: null,
      removedAt: null,
    },
  });
}

/** 面板展示用的「我丢的 / 我捞的」列表（不含任何对方的身份信息） */
export async function driftLists(userId: number) {
  const [mine, fished] = await Promise.all([
    prisma.driftBottle.findMany({
      where: { authorId: userId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        content: true,
        status: true,
        createdAt: true,
        expiresAt: true,
        reply: true,
        repliedAt: true,
        replySeenAt: true,
        reportCount: true,
        hiddenAt: true,
        removedAt: true,
        removedReason: true,
      },
    }),
    prisma.driftBottle.findMany({
      // 捞取 SQL 已排除自己的瓶子，这里再挡一次：
      // 老数据或极端并发下也不该让「我捞的」里出现自己写的句子
      where: { fishedById: userId, authorId: { not: userId } },
      orderBy: { fishedAt: 'desc' },
      take: 20,
      select: {
        id: true,
        content: true,
        status: true,
        fishedAt: true,
        repliedAt: true,
        reply: true,
        hiddenAt: true,
        removedAt: true,
      },
    }),
  ]);

  return { mine, fished };
}
