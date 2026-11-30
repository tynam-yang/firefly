// 相亲区：注册用户发布交友资料，大厅只展示脱敏信息，联系方式隐匿，
// 需主人同意后才能查看；支持公开留言、申请在线聊天（同意后建一对一会话）。
//
// 与漂流瓶/许愿墙同级的准入：注册用户 + 未封禁 + 上班时间。
// 监管同一套：简介/留言走 moderateText，涉政/敏感链接/脏话/留联系方式按聊天规则处理。
// 联系方式（微信/QQ/电话/邮箱）是本人主动填写的资料，只在「申请查看」同意后下发，
// 大厅与列表一律打码为「**」。

import { prisma } from './prisma';
import { checkBareSensitive, checkPolitical, checkSensitiveLink, moderateText } from './moderation';
import { featureUser, todayStart, type FeatureGuard, type FeatureReason } from './feature-access';

export const DATING = {
  /** 自我描述长度 */
  introMin: 5,
  introMax: 300,
  /** 择偶标准长度 */
  criteriaMin: 2,
  criteriaMax: 200,
  /** 展示昵称长度 */
  nameMin: 1,
  nameMax: 16,
  /** 籍贯 / 居住 / 职业 等短字段长度 */
  shortMax: 20,
  /** 房车 / 家庭情况 这类稍长的选填字段 */
  longMax: 60,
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
  /** 年龄范围（按出生年月推算） */
  ageMin: 18,
  ageMax: 80,
  /** 身高 cm */
  heightMin: 130,
  heightMax: 220,
  /** 体重 kg */
  weightMin: 30,
  weightMax: 200,
} as const;

/** 学历选项：只做常见分档，选不到就选「其他」 */
export const DATING_EDUCATIONS = ['高中及以下', '中专', '大专', '本科', '硕士', '博士', '其他'] as const;

/** 婚姻状态选项 */
export const DATING_MARITAL = ['未婚', '离异', '丧偶'] as const;

export type DatingGender = 'male' | 'female';

/** 联系方式可见性：公开 / 同意后可见 / 保密（不填联系方式也等同保密） */
export type ContactVisibility = 'public' | 'request' | 'secret';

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
): guard is { ok: false; error: string; status: number; reason: FeatureReason } {
  return !guard.ok;
}

export async function datingUser(): Promise<DatingGuard> {
  return featureUser('dating');
}

export type DatingInspect =
  | { ok: true; content: string; riskLevel: 'normal' | 'masked' }
  | { ok: false; error: string; strike?: 'link' | 'political' };

export function datingTextRejected(
  result: DatingInspect,
): result is { ok: false; error: string; strike?: 'link' | 'political' } {
  return !result.ok;
}

/** 检查一段可公开的文本（自我描述、择偶标准、留言）：长度 + 联系方式 + 敏感链接 + 涉政 + 脏话 */
export function inspectDatingText(
  raw: string,
  customWords: string[] = [],
  range: { min: number; max: number } = { min: DATING.introMin, max: DATING.introMax },
): DatingInspect {
  const text = raw.trim();
  if (text.length < range.min) {
    return { ok: false, error: `至少写 ${range.min} 个字吧` };
  }
  if (text.length > range.max) {
    return { ok: false, error: `最多 ${range.max} 个字` };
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

/** 校验性别：相亲资料必填，只接受男 / 女 */
export function isDatingGender(value: unknown): value is DatingGender {
  return value === 'male' || value === 'female';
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

/** 头像：必须是站内上传的图片地址（与照片同一套校验），空值返回空串 */
export function sanitizeAvatarUrl(input: unknown): string {
  if (typeof input !== 'string') return '';
  const value = input.trim();
  if (!value.startsWith('/uploads/')) return '';
  if (/[\u0000-\u001f\\]/.test(value) || value.includes('..') || value.includes('//')) return '';
  if (value.length > 300) return '';
  return value;
}

/** 联系方式打码：大厅只展示隐匿形态 */
export function maskContact(value: string | undefined | null): string {
  if (!value) return '';
  if (value.length <= 2) return '**';
  return value.slice(0, 1) + '**' + value.slice(-1);
}

/** 短字段清洗：去掉控制字符、压掉连续空白、裁到上限 */
export function sanitizeField(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** 数字字段：接受 '175' / 175 / '175cm'，越界返回 null */
export function sanitizeNumber(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(String(value).replace(/[^\d.]/g, ''));
  if (!Number.isFinite(n)) return null;
  const int = Math.round(n);
  return int >= min && int <= max ? int : null;
}

/**
 * 出生年月：接受 1981.3 / 1981-03 / 1981/3 / 1981年3月 / 198103 等写法，
 * 一律归一成 YYYY-MM；超出 18–80 岁的直接拒绝。
 */
export function parseBirthMonth(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim().replace(/[年月/／.]/g, '-').replace(/\s+/g, '');
  const m = /^(\d{4})-?(\d{1,2})(?:-\d{1,2})?$/.exec(text);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return null;

  const now = new Date();
  const age = yearAge(year, month, now);
  if (age < DATING.ageMin || age > DATING.ageMax) return null;

  return `${year}-${String(month).padStart(2, '0')}`;
}

function yearAge(year: number, month: number, now: Date): number {
  let age = now.getFullYear() - year;
  if (now.getMonth() + 1 < month) age -= 1;
  return age;
}

/** 由出生年月推算年龄，用于列表上的「· 35岁」和后台审核 */
export function ageFromBirthMonth(birthMonth: string | null | undefined): number | null {
  if (!birthMonth) return null;
  const m = /^(\d{4})-(\d{2})$/.exec(birthMonth);
  if (!m) return null;
  const age = yearAge(Number(m[1]), Number(m[2]), new Date());
  return age >= 0 && age < 130 ? age : null;
}

/** 出生年月展示：1981-03 → 1981.3（与用户填写的习惯一致） */
export function birthMonthLabel(birthMonth: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})$/.exec(birthMonth ?? '');
  return m ? `${m[1]}.${Number(m[2])}` : '保密';
}

export function isContactVisibility(value: unknown): value is ContactVisibility {
  return value === 'public' || value === 'request' || value === 'secret';
}

export type DatingProfileInput = {
  name: string;
  avatarUrl: string;
  gender: DatingGender;
  birthMonth: string;
  hometown: string;
  residence: string;
  education: string;
  height: number;
  weight: number;
  occupation: string;
  houseCar: string;
  income: string;
  maritalStatus: string;
  family: string;
  intro: string;
  criteria: string;
  contactVisibility: ContactVisibility;
  contacts: DatingContact;
  photos: string[];
};

/**
 * 解析发布/编辑表单的字段。必填项缺失或越界直接返回中文错误，
 * 选填项为空就存空字符串，展示层统一渲染成「保密」。
 */
export function readDatingProfile(
  body: Record<string, unknown>,
): { ok: true; data: DatingProfileInput } | { ok: false; error: string } {  const name = sanitizeField(body.name, DATING.nameMax);
  if (name.length < DATING.nameMin) return { ok: false, error: '请填写昵称（1–16 个字）' };

  // 头像是必填项：大厅和详情页都用它做封面，没有头像的卡片很难认人
  const avatarUrl = sanitizeAvatarUrl(body.avatarUrl);
  if (!avatarUrl) return { ok: false, error: '请上传一张头像' };

  if (!isDatingGender(body.gender)) return { ok: false, error: '请选择性别' };

  const birthMonth = parseBirthMonth(body.birthMonth);
  if (!birthMonth) {
    return { ok: false, error: `请按「1981.3」的格式填写出生年月（${DATING.ageMin}–${DATING.ageMax} 岁）` };
  }

  const hometown = sanitizeField(body.hometown, DATING.shortMax);
  if (!hometown) return { ok: false, error: '请填写籍贯' };

  const residence = sanitizeField(body.residence, DATING.shortMax);
  if (!residence) return { ok: false, error: '请填写现居地' };

  const education = sanitizeField(body.education, DATING.shortMax);
  if (!(DATING_EDUCATIONS as readonly string[]).includes(education)) {
    return { ok: false, error: '请选择学历' };
  }

  const height = sanitizeNumber(body.height, DATING.heightMin, DATING.heightMax);
  if (height === null) {
    return { ok: false, error: `身高请填 ${DATING.heightMin}–${DATING.heightMax} 之间的数字（cm）` };
  }

  const weight = sanitizeNumber(body.weight, DATING.weightMin, DATING.weightMax);
  if (weight === null) {
    return { ok: false, error: `体重请填 ${DATING.weightMin}–${DATING.weightMax} 之间的数字（kg）` };
  }

  const occupation = sanitizeField(body.occupation, DATING.shortMax);
  if (!occupation) return { ok: false, error: '请填写职业' };

  const maritalStatus = sanitizeField(body.maritalStatus, DATING.shortMax);
  if (!(DATING_MARITAL as readonly string[]).includes(maritalStatus)) {
    return { ok: false, error: '请选择婚姻状态' };
  }

  const intro = typeof body.intro === 'string' ? body.intro.trim() : '';
  if (intro.length < DATING.introMin) {
    return { ok: false, error: `自我描述至少 ${DATING.introMin} 个字` };
  }
  if (intro.length > DATING.introMax) {
    return { ok: false, error: `自我描述最多 ${DATING.introMax} 个字` };
  }

  const criteria = typeof body.criteria === 'string' ? body.criteria.trim() : '';
  if (criteria.length < DATING.criteriaMin) {
    return { ok: false, error: `择偶标准至少 ${DATING.criteriaMin} 个字` };
  }
  if (criteria.length > DATING.criteriaMax) {
    return { ok: false, error: `择偶标准最多 ${DATING.criteriaMax} 个字` };
  }

  const contacts = sanitizeContacts(body.contacts);
  const hasContact = Boolean(contacts.wechat || contacts.qq || contacts.phone || contacts.email);
  // 没填联系方式时，无论选了什么可见性都按保密处理
  const visibility: ContactVisibility =
    hasContact && isContactVisibility(body.contactVisibility) ? body.contactVisibility : 'secret';

  return {
    ok: true,
    data: {
      name,
      avatarUrl,
      gender: body.gender,
      birthMonth,
      hometown,
      residence,
      education,
      height,
      weight,
      occupation,
      houseCar: sanitizeField(body.houseCar, DATING.longMax),
      income: sanitizeField(body.income, DATING.shortMax),
      maritalStatus,
      family: sanitizeField(body.family, DATING.longMax),
      intro,
      criteria,
      contactVisibility: visibility,
      contacts,
      photos: sanitizePhotos(body.photos),
    },
  };
}

/** 显式守卫：strictNullChecks 关闭时 `!parsed.ok` 收窄不生效，统一走这里 */
export function datingInputRejected(
  result: ReturnType<typeof readDatingProfile>,
): result is { ok: false; error: string } {
  return !result.ok;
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
/** 未读申请数（入口角标）：只数「上次打开收到的申请之后」来的申请。
    打开列表就算看过，数字清零，但申请仍在列表里等处理。 */
export async function pendingRequestCount(userId: number): Promise<number> {
  const profiles = await prisma.datingProfile.findMany({
    where: { authorId: userId, status: 'open' },
    select: { id: true, requestsSeenAt: true },
  });
  if (!profiles.length) return 0;

  const counts = await Promise.all(
    profiles.map(async (p) => {
      // 从没打开过列表的资料：所有待处理申请都算未读
      const since = p.requestsSeenAt ?? new Date(0);
      const [contact, chat] = await Promise.all([
        prisma.datingContactRequest.count({
          where: { profileId: p.id, status: 'pending', createdAt: { gt: since } },
        }),
        prisma.datingChatRequest.count({
          where: { profileId: p.id, status: 'pending', createdAt: { gt: since } },
        }),
      ]);
      return contact + chat;
    }),
  );
  return counts.reduce((sum, n) => sum + n, 0);
}

/** 打开「收到的申请」时调用：把自己的资料都标成已看过申请 */
export async function markMyRequestsSeen(userId: number): Promise<void> {
  await prisma.datingProfile.updateMany({
    where: { authorId: userId },
    data: { requestsSeenAt: new Date() },
  });
}

/**
 * 大厅列表：展示中的资料，不含联系方式，排除拉黑关系与封禁/注销作者。
 * 自己的资料也一并返回（带 isMine 标记）：发布后回到大厅能立刻看到自己那份，
 * 否则用户会以为「发了但没上墙」。自己的卡片在详情里走「我的资料」分支。
 */
export async function datingList(userId: number) {
  const rows = await prisma.$queryRawUnsafe<{ id: string }[]>(
    `SELECT p.id FROM "DatingProfile" p
      WHERE p.status = 'open'
        AND p.hiddenAt IS NULL
        AND p.removedAt IS NULL
        AND p.authorId NOT IN (SELECT "blockedId" FROM "UserBlock" WHERE "blockerId" = ?)
        AND p.authorId NOT IN (SELECT "blockerId" FROM "UserBlock" WHERE "blockedId" = ?)
        AND NOT EXISTS (
          SELECT 1 FROM "User" u WHERE u.id = p.authorId AND (u.banned = 1 OR u."deletedAt" IS NOT NULL)
        )
      ORDER BY p.createdAt DESC LIMIT ${DATING.listLimit}`,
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

  // findMany 的 in 查询不保证顺序，按上面 SQL 的 createdAt DESC 重新排一遍，
  // 否则新发布的资料会被挤到列表末尾，看起来像「没展示」。
  const byId = new Map(profiles.map((p) => [p.id, p]));
  const ordered = ids.flatMap((id) => {
    const p = byId.get(id);
    return p ? [p] : [];
  });

  return ordered.map((p) => ({
    id: p.id,
    name: p.name,
    avatarUrl: p.avatarUrl,
    gender: p.gender,
    birthMonth: p.birthMonth,
    age: ageFromBirthMonth(p.birthMonth),
    hometown: p.hometown,
    residence: p.residence,
    education: p.education,
    height: p.height,
    weight: p.weight,
    occupation: p.occupation,
    maritalStatus: p.maritalStatus,
    intro: p.intro,
    criteria: p.criteria,
    photos: parsePhotos(p.photos),
    commentCount: commentCount.get(p.id) ?? 0,
    createdAt: p.createdAt,
    // 大厅不下发联系方式，只给可见性标记（公开 / 申请可见 / 保密）
    contactVisibility: effectiveVisibility(p.contactVisibility, p.wechat, p.qq, p.phone, p.email),
    hasContact: Boolean(p.wechat || p.qq || p.phone || p.email),
    // 自己发布的那份：卡片上标「我的」，点开走「我的资料」
    isMine: p.authorId === userId,
  }));
}

/** 没填任何联系方式时，一律视作保密 */
function effectiveVisibility(
  visibility: string,
  ...contacts: (string | null)[]
): ContactVisibility {
  const has = contacts.some((c) => Boolean(c));
  if (!has) return 'secret';
  return isContactVisibility(visibility) ? visibility : 'secret';
}

function parsePhotos(json: string): string[] {
  try {
    const arr = JSON.parse(json);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** 单个资料详情：作者可见全部，公开的直接给联系方式，申请可见的按同意状态下发 */
export async function datingDetail(profileId: string, viewerId: number) {
  const p = await prisma.datingProfile.findUnique({ where: { id: profileId } });
  if (!p) return null;

  const isOwner = p.authorId === viewerId;
  const visibility = effectiveVisibility(p.contactVisibility, p.wechat, p.qq, p.phone, p.email);

  const full: DatingContact = {
    wechat: p.wechat ?? undefined,
    qq: p.qq ?? undefined,
    phone: p.phone ?? undefined,
    email: p.email ?? undefined,
  };
  const hasContact = Boolean(p.wechat || p.qq || p.phone || p.email);

  let contact: DatingContact | null = null;
  if (hasContact) {
    if (isOwner || visibility === 'public') {
      contact = full;
    } else if (visibility === 'request') {
      const req = await prisma.datingContactRequest.findUnique({
        where: { profileId_requesterId: { profileId, requesterId: viewerId } },
      });
      if (req?.status === 'approved') contact = full;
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
    avatarUrl: p.avatarUrl,
    gender: p.gender,
    birthMonth: p.birthMonth,
    age: ageFromBirthMonth(p.birthMonth),
    hometown: p.hometown,
    residence: p.residence,
    education: p.education,
    height: p.height,
    weight: p.weight,
    occupation: p.occupation,
    houseCar: p.houseCar,
    income: p.income,
    maritalStatus: p.maritalStatus,
    family: p.family,
    intro: p.intro,
    criteria: p.criteria,
    photos: parsePhotos(p.photos),
    status: p.status,
    hiddenAt: p.hiddenAt,
    removedAt: p.removedAt,
    removedReason: p.removedReason,
    createdAt: p.createdAt,
    isOwner,
    contactVisibility: visibility,
    contact,
    hasContact,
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
  if (!profiles.length) return [];

  // 留言数一次聚合取回，避免每份资料一次 count
  const grouped = await prisma.datingComment.groupBy({
    by: ['profileId'],
    where: { profileId: { in: profiles.map((p) => p.id) } },
    _count: { _all: true },
  });
  const commentCount = new Map(grouped.map((g) => [g.profileId, g._count._all]));

  return profiles.map((p) => ({
    id: p.id,
    name: p.name,
    avatarUrl: p.avatarUrl,
    gender: p.gender,
    birthMonth: p.birthMonth,
    age: ageFromBirthMonth(p.birthMonth),
    hometown: p.hometown,
    residence: p.residence,
    education: p.education,
    height: p.height,
    weight: p.weight,
    occupation: p.occupation,
    houseCar: p.houseCar,
    income: p.income,
    maritalStatus: p.maritalStatus,
    family: p.family,
    intro: p.intro,
    criteria: p.criteria,
    photos: parsePhotos(p.photos),
    // 自己的联系方式原样返回，编辑时才能带出来（不然一保存就丢了）
    contacts: {
      wechat: p.wechat ?? '',
      qq: p.qq ?? '',
      phone: p.phone ?? '',
      email: p.email ?? '',
    },
    contactVisibility: effectiveVisibility(p.contactVisibility, p.wechat, p.qq, p.phone, p.email),
    status: p.status,
    hiddenAt: p.hiddenAt,
    removedAt: p.removedAt,
    removedReason: p.removedReason,
    createdAt: p.createdAt,
    commentCount: commentCount.get(p.id) ?? 0,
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
