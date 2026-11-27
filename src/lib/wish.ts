// 许愿墙：注册用户匿名留下一句小愿望，路过的人自愿回应。
//
// 和漂流瓶的区别（也是产品定位上的取舍）：
//   - 瓶子是「一对一、捞完即走」，愿望是「挂在墙上、可以有很多人回应」；
//   - 所以愿望不消耗、不抢占，作者可以自己标记「已实现」把愿望收下来；
//   - 回应只是一句善意，不做私聊、不做关注、不展示任何身份，避免社交压力。
//
// 监管与漂流瓶同一套：写入前过滤（长度 / 联系方式 / 敏感链接 / 涉政 / 脏话），
// 落库后可举报、达阈值自动隐藏，后台可下架并封禁作者。

import { prisma } from './prisma';
import { checkBareSensitive, checkPolitical, checkSensitiveLink, moderateText } from './moderation';
import {
  featureRejected,
  featureUser,
  todayStart,
  type FeatureGuard,
  type FeatureReason,
} from './feature-access';

export const WISH = {
  /** 正文长度（按字符数，不是字节）：不限下限，写一个字也能发 */
  minLength: 1,
  maxLength: 200,
  /** 回应上限与愿望一致，都是 200 */
  replyMaxLength: 200,
  /** 每日次数上限 */
  dailyWishes: 3,
  dailyHelps: 10,
  dailyReports: 5,
  /** 两次许愿之间的冷却 */
  cooldownMs: 60_000,
  /** 墙上同时挂着的愿望上限，超出后最旧的先沉底 */
  wallLimit: 200,
  /** 一个愿望的寿命：14 天，比瓶子长，因为愿望需要被路过的人看到 */
  expireDays: 14,
  /** 举报人数达到该值自动隐藏，等后台处理 */
  autoHideReports: 3,
  /** 单个愿望最多展示的回应数，超出后只显示计数 */
  maxReplies: 20,
} as const;

/** 愿望分类：只做粗略分组，不追求齐全，避免选择成本 */
export const WISH_CATEGORIES = [
  { value: 'song', label: '求首歌', hint: '推荐一首最近单曲循环的歌' },
  { value: 'cheer', label: '求鼓励', hint: '说一句能让人撑过今天的话' },
  { value: 'advice', label: '求建议', hint: '给一点你自己的经验就好' },
  { value: 'other', label: '随便聊聊', hint: '想到什么写什么' },
] as const;

export type WishCategory = (typeof WISH_CATEGORIES)[number]['value'];

export function isWishCategory(value: unknown): value is WishCategory {
  return WISH_CATEGORIES.some((c) => c.value === value);
}

export function wishCategoryLabel(value: string): string {
  return WISH_CATEGORIES.find((c) => c.value === value)?.label ?? '随便聊聊';
}

/** 作者自己下架时写进 removedReason 的值；老数据里是「作者撤回」，两种都算自己下架的 */
export const SELF_REMOVED_REASON = '作者下架';
const LEGACY_SELF_REMOVED_REASON = '作者撤回';

/** 这条是不是作者自己下架的（只有这种才能再上架） */
export function isSelfRemoved(reason: string | null | undefined): boolean {
  return reason === SELF_REMOVED_REASON || reason === LEGACY_SELF_REMOVED_REASON;
}

export type WishInspect =
  | { ok: true; content: string; riskLevel: 'normal' | 'masked' }
  | { ok: false; error: string; strike?: 'link' | 'political' };

/** 显式守卫，避免 strictNullChecks 关闭时收窄失效 */
export function wishTextRejected(
  result: WishInspect,
): result is { ok: false; error: string; strike?: 'link' | 'political' } {
  return !result.ok;
}

export type WishGuard = FeatureGuard;

/** 显式守卫，避免 strictNullChecks 关闭时收窄失效 */
export function wishRejected(
  guard: WishGuard,
): guard is { ok: false; error: string; status: number; reason: FeatureReason } {
  return !guard.ok;
}

/** 许愿墙的使用资格：与漂流瓶完全一致（注册 + 未封禁 + 上班时间） */
export async function wishUser(): Promise<WishGuard> {
  const guard = await featureUser('wish');
  if (featureRejected(guard) && guard.reason === 'guest') {
    return { ...guard, error: '许愿墙仅对注册用户开放，注册后即可许愿与回应' };
  }
  return guard;
}

/** 手机号 / 微信号等联系方式：许愿墙是公开的，不允许留 */
const CONTACT_PATTERN =
  /(?:1[3-9]\d{9})|(?:(?:微信|weixin|wechat|vx|wx|qq|扣扣)\s*(?:号|id)?\s*[:：]?\s*[a-zA-Z0-9_-]{5,})/i;

/**
 * 正文检查：许愿与回应都走这里。
 * 返回修正后的文本（脏话按 * 屏蔽），或拒绝原因。
 */
export function inspectWishText(
  input: string,
  customWords: string[] = [],
  maxLength: number = WISH.maxLength,
): WishInspect {
  // 愿望允许多短句，换行压成单个空格，保持墙上排版整齐
  const text = input.replace(/\s+/g, ' ').trim();
  const length = Array.from(text).length;

  if (length < WISH.minLength) {
    return { ok: false, error: '写一句再发吧' };
  }
  if (length > maxLength) {
    return { ok: false, error: `最多 ${maxLength} 个字，短一点更容易被回应` };
  }
  if (CONTACT_PATTERN.test(text)) {
    return { ok: false, error: '这里不能留手机号、微信或 QQ，免得被当成引流' };
  }

  const link = checkSensitiveLink(text);
  if (link.hit) {
    return { ok: false, error: '内容包含敏感网站，已被拦截', strike: 'link' };
  }

  if (checkBareSensitive(text)) {
    return { ok: false, error: '内容包含不适信息，已被拦截' };
  }

  const political = checkPolitical(text);
  if (political.hit) {
    return { ok: false, error: '该内容涉及敏感话题，已被拦截', strike: 'political' };
  }

  const moderated = moderateText(text, customWords);
  if (moderated.severity === 'danger' || moderated.severity === 'extreme') {
    return { ok: false, error: '这句话里有不文明用语，换个说法再试一次' };
  }

  return {
    ok: true,
    content: moderated.text,
    riskLevel: moderated.hit ? 'masked' : 'normal',
  };
}

export async function countTodayWishes(userId: number): Promise<number> {
  return prisma.wish.count({
    where: { authorId: userId, createdAt: { gte: todayStart() } },
  });
}

export async function countTodayHelps(userId: number): Promise<number> {
  return prisma.wishReply.count({
    where: { authorId: userId, createdAt: { gte: todayStart() } },
  });
}

export async function countTodayReports(userId: number): Promise<number> {
  return prisma.wishReport.count({
    where: { reporterId: userId, createdAt: { gte: todayStart() } },
  });
}

/** 墙上还挂着的愿望数（未隐藏、未下架、未过期） */
export async function wallCount(): Promise<number> {
  return prisma.wish.count({
    where: {
      status: 'open',
      hiddenAt: null,
      removedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
}

/**
 * 许愿前的额度检查：次数、冷却、重复内容、墙上容量。
 * 返回 null 表示可以许愿，否则返回拒绝原因。
 */
export async function checkWishAllowed(
  userId: number,
  content: string,
): Promise<string | null> {
  const [wishes, latest] = await Promise.all([
    countTodayWishes(userId),
    prisma.wish.findFirst({
      where: { authorId: userId },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    }),
  ]);

  if (wishes >= WISH.dailyWishes) {
    return `一天最多许 ${WISH.dailyWishes} 个愿望，明天再来吧`;
  }

  if (latest && Date.now() - latest.createdAt.getTime() < WISH.cooldownMs) {
    const wait = Math.ceil((WISH.cooldownMs - (Date.now() - latest.createdAt.getTime())) / 1000);
    return `慢一点，${wait} 秒后再许下一个`;
  }

  // 同一个愿望 7 天内只许一次，避免刷屏
  const duplicate = await prisma.wish.findFirst({
    where: {
      authorId: userId,
      content,
      createdAt: { gte: new Date(Date.now() - 7 * 24 * 3600_000) },
    },
    select: { id: true },
  });
  if (duplicate) return '这个愿望你已经许过了，等一等再来';

  if ((await wallCount()) >= WISH.wallLimit) {
    return '现在许愿的人有点多，稍晚一点再来吧';
  }

  return null;
}

/** 过期的愿望顺手沉底：只动「还挂着且已过期」的，已实现的不动 */
export async function sweepExpired(): Promise<void> {
  await prisma.wish
    .updateMany({
      where: { status: 'open', expiresAt: { lt: new Date() } },
      data: { status: 'removed', removedAt: new Date(), removedReason: '过期沉底' },
    })
    .catch(() => {});
}

/** 入口红点：我的愿望收到、但我还没看的回应数 */
export async function unseenReplyCount(userId: number): Promise<number> {
  const rows = await prisma.wish.aggregate({
    where: { authorId: userId, removedAt: null },
    _sum: { unseenReplies: true },
  });
  return rows._sum.unseenReplies ?? 0;
}

/** 打开「我许的」时清零，等价于已读 */
export async function markRepliesSeen(userId: number): Promise<void> {
  await prisma.wish
    .updateMany({ where: { authorId: userId, unseenReplies: { gt: 0 } }, data: { unseenReplies: 0 } })
    .catch(() => {});
}

/** 「我帮的」里有多少条在上次查看之后有了新动静（被收下 / 被下架 / 被隐藏） */
export async function unseenHelpedCount(userId: number): Promise<number> {
  const seen = await prisma.wishHelpedSeen.findUnique({ where: { userId } });
  // 从没打开过「我帮的」：不亮角标，免得第一次点开就被一串数字糊住
  if (!seen) return 0;

  const replies = await prisma.wishReply.findMany({
    where: { authorId: userId },
    select: { wishId: true },
  });
  if (!replies.length) return 0;

  const wishes = await prisma.wish.findMany({
    where: { id: { in: replies.map((r) => r.wishId) } },
    select: { doneAt: true, removedAt: true, hiddenAt: true },
  });
  return wishes.filter((w) =>
    [w.doneAt, w.removedAt, w.hiddenAt].some((t) => t && t > seen.seenAt),
  ).length;
}

/** 打开「我帮的」时调用：把新动静的角标清掉 */
export async function markHelpedSeen(userId: number): Promise<void> {
  await prisma.wishHelpedSeen
    .upsert({
      where: { userId },
      create: { userId },
      update: { seenAt: new Date() },
    })
    .catch(() => {});
}

type ReplyRow = { id: string; wishId: string; content: string; createdAt: Date };

/** 大厅一页的条数：前端「再看一些」按这个粒度追加，首屏也是这个数 */
export const WALL_PAGE_SIZE = 20;
/** 单次最多返回多少条，防止被刷 */
const WALL_MAX_PAGE = 50;

export type WallWish = {
  id: string;
  content: string;
  category: string;
  status: string;
  createdAt: Date;
  expiresAt: Date;
  /** 作者标记「已实现」的时间；非空时墙上打一个已实现的标 */
  doneAt: Date | null;
  replyCount: number;
  repliedByMe: boolean;
  /** 这条是当前用户自己许的：大厅里打个「我许的」的标，别认错 */
  isMine: boolean;
  replies: ReplyRow[];
};

export type WallPage = {
  wishes: WallWish[];
  /** 墙上还挂着的愿望总数（不受分页影响） */
  total: number;
  /** 下一页游标；null 表示已经到底 */
  nextCursor: string | null;
};

/** 按愿望分组取回应，并裁到展示上限 */
function groupReplies(rows: ReplyRow[]): Map<string, ReplyRow[]> {
  const map = new Map<string, ReplyRow[]>();
  for (const row of rows) {
    const list = map.get(row.wishId) ?? [];
    if (list.length < WISH.maxReplies) list.push(row);
    map.set(row.wishId, list);
  }
  return map;
}

/**
 * 大厅里能看到的愿望的过滤条件：
 * 显示中（open）和作者已标记实现的（done）都留在墙上——实现是被别人帮着实现的，
 * 那句「谢谢」和后来人的回应都还有意义。
 * 排除隐藏的、下架的、过期的、作者被封禁或注销的、以及与自己有拉黑关系的。
 * 单拎出来是因为分页查询和总数统计必须用同一套条件，否则「还有 N 条」会对不上。
 *
 * 时间参数统一传毫秒数（SQLite 里 DateTime 存的就是整数毫秒），
 * 避免驱动层对 Date 的绑定方式不一样导致比较失效。
 */
const WALL_FILTER = `w.status IN ('open', 'done')
        AND w.hiddenAt IS NULL
        AND w.removedAt IS NULL
        AND w.expiresAt > ?
        AND w.authorId NOT IN (SELECT "blockedId" FROM "UserBlock" WHERE "blockerId" = ?)
        AND w.authorId NOT IN (SELECT "blockerId" FROM "UserBlock" WHERE "blockedId" = ?)
        AND NOT EXISTS (
          SELECT 1 FROM "User" u WHERE u.id = w.authorId AND (u.banned = 1 OR u."deletedAt" IS NOT NULL)
        )`;

/**
 * 墙上的愿望（大厅）：按时间倒序全量可翻，一页 WALL_PAGE_SIZE 条。
 * 用游标而不是 OFFSET：翻页途中有人许了新愿，后面的页也不会重复或漏项。
 * 自己的愿望同样在大厅展示，方便确认它正被别人看到。
 */
export async function wallWishes(
  userId: number,
  opts: { cursor?: string | null; limit?: number } = {},
): Promise<WallPage> {
  const limit = Math.min(Math.max(Math.floor(opts.limit ?? WALL_PAGE_SIZE) || WALL_PAGE_SIZE, 1), WALL_MAX_PAGE);
  const params: (number | string)[] = [Date.now(), userId, userId];

  // 游标锚点：取上一条的 createdAt，用 (createdAt, id) 做稳定排序的续页条件
  let cursorSql = '';
  if (opts.cursor) {
    const anchor = await prisma.wish.findUnique({
      where: { id: opts.cursor },
      select: { createdAt: true },
    });
    if (!anchor) {
      // 游标失效（记录被彻底删了）：当作到底，让前端停下，不要重来一遍
      return { wishes: [], total: await wallCount(), nextCursor: null };
    }
    cursorSql = ' AND (w.createdAt < ? OR (w.createdAt = ? AND w.id < ?))';
    params.push(anchor.createdAt.getTime(), anchor.createdAt.getTime(), opts.cursor);
  }

  const [rows, totals] = await Promise.all([
    prisma.$queryRawUnsafe<{ id: string }[]>(
      `SELECT w.id FROM "Wish" w
        WHERE ${WALL_FILTER}${cursorSql}
        ORDER BY w.createdAt DESC, w.id DESC
        LIMIT ?`,
      ...params,
      limit + 1,
    ),
    prisma.$queryRawUnsafe<{ n: number | bigint }[]>(
      `SELECT COUNT(*) AS n FROM "Wish" w WHERE ${WALL_FILTER}`,
      Date.now(),
      userId,
      userId,
    ),
  ]);

  const total = Number(totals[0]?.n ?? 0);
  const hasMore = rows.length > limit;
  const ids = (hasMore ? rows.slice(0, limit) : rows).map((r) => r.id);
  if (!ids.length) return { wishes: [], total, nextCursor: null };

  const [wishes, replies, mine] = await Promise.all([
    prisma.wish.findMany({ where: { id: { in: ids } } }),
    prisma.wishReply.findMany({
      where: { wishId: { in: ids } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, wishId: true, content: true, createdAt: true },
    }),
    prisma.wishReply.findMany({
      where: { wishId: { in: ids }, authorId: userId },
      select: { wishId: true },
    }),
  ]);

  const replyMap = groupReplies(replies);
  const replied = new Set(mine.map((r) => r.wishId));
  const wishMap = new Map(wishes.map((w) => [w.id, w]));

  const list: WallWish[] = ids
    .map((id) => wishMap.get(id))
    .filter((w): w is NonNullable<typeof w> => Boolean(w))
    .map((w) => ({
      id: w.id,
      content: w.content,
      category: w.category,
      status: w.status,
      createdAt: w.createdAt,
      expiresAt: w.expiresAt,
      doneAt: w.doneAt,
      replyCount: w.replyCount,
      repliedByMe: replied.has(w.id),
      isMine: w.authorId === userId,
      replies: replyMap.get(w.id) ?? [],
    }));

  return {
    wishes: list,
    total,
    nextCursor: hasMore ? ids[ids.length - 1] : null,
  };
}

/** 我许的愿望（最近的 20 个），带收到的回应 */
export async function myWishes(userId: number) {
  const wishes = await prisma.wish.findMany({
    where: { authorId: userId },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  if (!wishes.length) return [];

  const replies = await prisma.wishReply.findMany({
    where: { wishId: { in: wishes.map((w) => w.id) } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, wishId: true, content: true, createdAt: true },
  });
  const replyMap = groupReplies(replies);

  return wishes.map((w) => ({
    id: w.id,
    content: w.content,
    category: w.category,
    status: w.status,
    createdAt: w.createdAt,
    expiresAt: w.expiresAt,
    doneAt: w.doneAt,
    reportCount: w.reportCount,
    hiddenAt: w.hiddenAt,
    removedAt: w.removedAt,
    removedReason: w.removedReason,
    replyCount: w.replyCount,
    replies: replyMap.get(w.id) ?? [],
    // 上下架只看「在不在墙上」，跟实现与否、过期与否都不挂钩：
    // 自己下架的都能上架（隐藏/过期的上架后大厅仍不展示，前端按 note 提示）
    canRestore: Boolean(w.removedAt) && isSelfRemoved(w.removedReason),
  }));
}

/** 我帮过的愿望（最近的 20 个），带自己写的那句回应 */
export async function helpedWishes(userId: number) {
  const replies = await prisma.wishReply.findMany({
    where: { authorId: userId },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: { wishId: true, content: true, createdAt: true },
  });
  if (!replies.length) return [];

  const wishes = await prisma.wish.findMany({
    where: { id: { in: replies.map((r) => r.wishId) } },
  });
  const wishMap = new Map(wishes.map((w) => [w.id, w]));

  return replies
    .map((r) => {
      const w = wishMap.get(r.wishId);
      if (!w) return null;
      return {
        id: w.id,
        content: w.content,
        category: w.category,
        status: w.status,
        createdAt: w.createdAt,
        doneAt: w.doneAt,
        hiddenAt: w.hiddenAt,
        removedAt: w.removedAt,
        myReply: r.content,
        helpedAt: r.createdAt,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));
}
