// 相亲区：注册用户发布交友资料，大厅只展示脱敏信息，联系方式隐匿，
// 需主人同意后才能查看；支持公开留言、申请在线聊天（同意后建一对一会话）。
//
// 与漂流瓶/许愿墙同级的准入：注册用户 + 未封禁 + 上班时间。
// 监管同一套：简介/留言走 moderateText，涉政/敏感链接/脏话/留联系方式按聊天规则处理。
// 联系方式（微信/QQ/电话/邮箱）是本人主动填写的资料，只在「申请查看」同意后下发，
// 大厅与列表一律打码为「**」。

import { prisma } from './prisma';
import { checkBareSensitive, checkPolitical, checkSensitiveLink, moderateText } from './moderation';
import { featureRejected, featureUser, todayStart, type FeatureGuard } from './feature-access';

export const DATING = {
  /** 简介长度 */
  introMin: 5,
  introMax: 300,
  /** 展示昵称长度 */
  nameMin: 1,
  nameMax: 16,
  /** 联系方式长度 */
  contactMax: 50,
  /** 照片数量上限 */
  maxPhotos: 5,
  /** 每人同时最多保留几份资料（旧的可下架） */
  maxProfiles: 3,
  /** 每日留言上限 */
  dailyComments: 20,
  /** 每日举报上限 */
  dailyReports: 5,
  /** 大厅最多展示的资料数 */
  listLimit: 50,
  /** 举报达阈值自动隐藏 */
  autoHideReports: 3,
} as const;

export type DatingGender = 'male' | 'female' | 'unknown';

export type DatingContact = {
  wechat?: string;
  qq?: string;
  phone?: string;
  email?: string;
};

export type DatingGuard = FeatureGuard;

/** 显式守卫 */
export function datingRejected(
  guard: DatingGuard,
): guard is { ok: false; error: string; status: number; reason: 'banned' | 'guest' | 'closed' } {
  return !guard.ok;
}

export async function datingUser(): Promise<DatingGuard> {
  return featureUser();
}

export type DatingInspect =
  | { ok: true; content: string; riskLevel: 'normal' | 'masked' }
  | { ok: false; error: string; strike?: 'link' | 'political' };

export function datingTextRejected(
  result: DatingInspect,
): result is { ok: false; error: string; strike?: 'link' | 'political' } {
  return !result.ok;
}

/** 检查一段可公开的文本（简介、留言）：长度 + 联系方式 + 敏感链接 + 涉政 + 脏话 */
export function inspectDatingText(raw: string, customWords: string[] = []): DatingInspect {
  const text = raw.trim();
  if (text.length < DATING.introMin) {
    return { ok: false, error: `至少写 ${DATING.introMin} 个字吧` };
  }
  if (text.length > DATING.introMax) {
    return { ok: false, error: `最多 ${DATING.introMax} 个字` };
  }

  const sensitive = checkBareSensitive(text);
  if (sensitive) return { ok: false, error: '这段内容含有联系方式或敏感信息，请删掉后再发' };

  const link = checkSensitiveLink(text);
  if (link.hit) return { ok: false, error: '请勿发布外部链接', strike: 'link' };

  const political = checkPolitical(text);
  if (political.hit) return { ok: false, error: '内容涉及敏感话题，请修改后再发', strike: 'political' };

  const moderated = moderateText(text, customWords);
  return { ok: true, content: moderated.text, riskLevel: moderated.hit ? 'masked' : 'normal' };
}

/** 校验性别 */
export function isDatingGender(value: unknown): value is DatingGender {
  return value === 'male' || value === 'female' || value === 'unknown';
}

/** 校验联系方式对象：只允许这几个键，值为短字符串 */
export function sanitizeContacts(input: unknown): DatingContact {
  const out: DatingContact = {};
  if (typeof input !== 'object' || input === null) return out;
  const src = input as Record<string, unknown>;
  for (const key of ['wechat', 'qq', 'phone', 'email'] as const) {
    const v = src[key];
    if (typeof v === 'string') {
      const trimmed = v.trim().slice(0, DATING.contactMax);
      if (trimmed) out[key] = trimmed;
    }
  }
  return out;
}

/** 校验照片数组：只接受站内 /uploads/ 地址，去重、裁到上限 */
export function sanitizePhotos(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    if (!item.startsWith('/uploads/')) continue;
    if (/[\u0000-\u001f\\]/.test(item) || item.includes('..') || item.includes('//')) continue;
    if (item.length > 300) continue;
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
    if (out.length >= DATING.maxPhotos) break;
  }
  return out;
}

/** 联系方式打码：大厅只展示隐匿形态 */
export function maskContact(value: string | undefined | null): string {
  if (!value) return '';
  if (value.length <= 2) return '**';
  return value.slice(0, 1) + '**' + value.slice(-1);
}

export async function countTodayComments(userId: number): Promise<number> {
  return prisma.datingComment.count({
    where: { authorId: userId, createdAt: { gte: todayStart() } },
  });
}

export async function countTodayReports(userId: number): Promise<number> {
  return prisma.datingReport.count({
    where: { reporterId: userId, createdAt: { gte: todayStart() } },
  });
}

/** 是否有未处理的申请（查看联系方式 / 在线聊天），用于入口红点 */
export async function pendingRequestCount(userId: number): Promise<number> {
  const myProfileIds = await prisma.datingProfile.findMany({
    where: { authorId: userId, status: 'open' },
    select: { id: true },
  });
  const ids = myProfileIds.map((p) => p.id);
  if (!ids.length) return 0;
  const [contact, chat] = await Promise.all([
    prisma.datingContactRequest.count({
      where: { profileId: { in: ids }, status: 'pending' },
    }),
    prisma.datingChatRequest.count({
      where: { profileId: { in: ids }, status: 'pending' },
    }),
  ]);
  return contact + chat;
}

/** 大厅列表：展示中的资料，不含联系方式，排除拉黑关系与封禁/注销作者 */
export async function datingList(userId: number) {
  const rows = await prisma.$queryRawUnsafe<{ id: string }[]>(
    `SELECT p.id FROM "DatingProfile" p
      WHERE p.status = 'open'
        AND p.hiddenAt IS NULL
        AND p.removedAt IS NULL
        AND p.authorId <> ?
        AND p.authorId NOT IN (SELECT "blockedId" FROM "UserBlock" WHERE "blockerId" = ?)
        AND p.authorId NOT IN (SELECT "blockerId" FROM "UserBlock" WHERE "blockedId" = ?)
        AND NOT EXISTS (
          SELECT 1 FROM "User" u WHERE u.id = p.authorId AND (u.banned = 1 OR u."deletedAt" IS NOT NULL)
        )
      ORDER BY p.createdAt DESC LIMIT ${DATING.listLimit}`,
    userId,
    userId,
    userId,
  );

  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];

  const [profiles, comments] = await Promise.all([
    prisma.datingProfile.findMany({ where: { id: { in: ids } } }),
    prisma.datingComment.findMany({
      where: { profileId: { in: ids } },
      orderBy: { createdAt: 'asc' },
      select: { profileId: true },
    }),
  ]);

  const commentCount = new Map<string, number>();
  for (const c of comments) commentCount.set(c.profileId, (commentCount.get(c.profileId) ?? 0) + 1);

  return profiles.map((p) => ({
    id: p.id,
    name: p.name,
    gender: p.gender,
    age: p.age,
    intro: p.intro,
    photos: parsePhotos(p.photos),
    commentCount: commentCount.get(p.id) ?? 0,
    createdAt: p.createdAt,
    // 大厅不下发联系方式，只给「有联系方式」的标记
    hasContact: Boolean(p.wechat || p.qq || p.phone || p.email),
  }));
}

function parsePhotos(json: string): string[] {
  try {
    const arr = JSON.parse(json);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** 单个资料详情：作者可见全部，申请人按同意状态看联系方式 */
export async function datingDetail(profileId: string, viewerId: number) {
  const p = await prisma.datingProfile.findUnique({ where: { id: profileId } });
  if (!p) return null;

  const isOwner = p.authorId === viewerId;

  // 主人或已同意的申请人才看得到真实联系方式
  let contact: DatingContact | null = null;
  if (isOwner) {
    contact = { wechat: p.wechat ?? undefined, qq: p.qq ?? undefined, phone: p.phone ?? undefined, email: p.email ?? undefined };
  } else {
    const req = await prisma.datingContactRequest.findUnique({
      where: { profileId_requesterId: { profileId, requesterId: viewerId } },
    });
    if (req?.status === 'approved') {
      contact = { wechat: p.wechat ?? undefined, qq: p.qq ?? undefined, phone: p.phone ?? undefined, email: p.email ?? undefined };
    }
  }

  const comments = await prisma.datingComment.findMany({
    where: { profileId },
    orderBy: { createdAt: 'asc' },
    select: { id: true, authorId: true, content: true, createdAt: true },
  });

  return {
    id: p.id,
    name: p.name,
    gender: p.gender,
    age: p.age,
    intro: p.intro,
    photos: parsePhotos(p.photos),
    status: p.status,
    hiddenAt: p.hiddenAt,
    removedAt: p.removedAt,
    removedReason: p.removedReason,
    createdAt: p.createdAt,
    isOwner,
    contact,
    hasContact: Boolean(p.wechat || p.qq || p.phone || p.email),
    commentCount: comments.length,
    comments: comments.map((c) => ({
      id: c.id,
      authorId: c.authorId,
      content: c.content,
      createdAt: c.createdAt,
    })),
  };
}

/** 我发布的资料（含已下架的），作者管理用 */
export async function myDatingProfiles(userId: number) {
  const profiles = await prisma.datingProfile.findMany({
    where: { authorId: userId },
    orderBy: { createdAt: 'desc' },
  });
  return profiles.map((p) => ({
    id: p.id,
    name: p.name,
    gender: p.gender,
    age: p.age,
    intro: p.intro,
    photos: parsePhotos(p.photos),
    status: p.status,
    hiddenAt: p.hiddenAt,
    removedAt: p.removedAt,
    removedReason: p.removedReason,
    createdAt: p.createdAt,
    commentCount: 0,
  }));
}

/** 我收到的申请（查看联系方式 + 在线聊天），带申请人昵称 */
export async function myDatingRequests(userId: number) {
  const myProfileIds = await prisma.datingProfile.findMany({
    where: { authorId: userId },
    select: { id: true, name: true },
  });
  const profileNameMap = new Map(myProfileIds.map((p) => [p.id, p.name]));
  const ids = myProfileIds.map((p) => p.id);
  if (!ids.length) return { contact: [], chat: [] };

  const [contact, chat] = await Promise.all([
    prisma.datingContactRequest.findMany({
      where: { profileId: { in: ids }, status: 'pending' },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.datingChatRequest.findMany({
      where: { profileId: { in: ids }, status: 'pending' },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  // 批量取申请人昵称
  const requesterIds = new Set<number>([
    ...contact.map((c) => c.requesterId),
    ...chat.map((c) => c.requesterId),
  ]);
  const users = await prisma.user.findMany({
    where: { id: { in: [...requesterIds] } },
    select: { id: true, name: true },
  });
  const nameMap = new Map(users.map((u) => [u.id, u.name]));

  return {
    contact: contact.map((c) => ({
      id: c.id,
      profileId: c.profileId,
      profileName: profileNameMap.get(c.profileId) ?? '资料',
      requesterId: c.requesterId,
      requesterName: nameMap.get(c.requesterId) ?? '匿名',
      createdAt: c.createdAt,
    })),
    chat: chat.map((c) => ({
      id: c.id,
      profileId: c.profileId,
      profileName: profileNameMap.get(c.profileId) ?? '资料',
      requesterId: c.requesterId,
      requesterName: nameMap.get(c.requesterId) ?? '匿名',
      createdAt: c.createdAt,
    })),
  };
}

/** 我的申请状态（对某资料是否已申请过联系方式 / 聊天） */
export async function myRequestStatus(userId: number, profileId: string) {
  const [contact, chat] = await Promise.all([
    prisma.datingContactRequest.findUnique({
      where: { profileId_requesterId: { profileId, requesterId: userId } },
    }),
    prisma.datingChatRequest.findUnique({
      where: { profileId_requesterId: { profileId, requesterId: userId } },
    }),
  ]);
  return { contact: contact?.status ?? null, chat: chat?.status ?? null };
}
