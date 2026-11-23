// 简易认证 —— Cookie 存储用户身份，JWT 签名

import { SignJWT, decodeJwt, jwtVerify } from 'jose';
import { cookies, headers } from 'next/headers';
import { prisma } from './prisma';
import { generateGuestIdentity } from './guest';
import { pickUniqueGuestName } from './guest-name';
import { findReusableGuest, recordLogin } from './login-log';
import { trackEvent } from './analytics';
import { getAuthSecret } from './secret';

const COOKIE_NAME = 'firefly-session';

export type AuthUser = {
  id: number;
  name: string;
  role: 'employee' | 'client' | 'colleague';
  isGuest: boolean;
  isBot: boolean;
  isSuperAdmin: boolean;
  banned: boolean;
  avatar?: string;
  email?: string;
  phone?: string;
  realName?: string;
  gender?: string;
  // 界面偏好原始 JSON（客户端用 parseUiPrefs 解析），游客恒为空
  uiPrefs?: string;
};

export async function createSession(userId: number, remember = false) {
  const token = await new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('7d')
    .sign(getAuthSecret());

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    // 注册用户记住 7 天；游客使用会话级 Cookie，重新打开浏览器即换新身份
    ...(remember ? { maxAge: 60 * 60 * 24 * 7 } : {}),
  });
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

/**
 * 只读取当前会话对应的用户，不存在时不创建游客（用于首页静默判断登录状态）
 */
export async function getSessionUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, getAuthSecret());
    const uid = Number(payload.uid);
    if (!Number.isInteger(uid) || uid <= 0) return null;
    const user = await prisma.user.findUnique({ where: { id: uid } });
    // 已注销的账号不再视为登录状态
    if (!user || user.deletedAt) return null;

    // 临时封禁到期后自动恢复
    if (user.banned && user.bannedUntil && user.bannedUntil.getTime() <= Date.now()) {
      await prisma.user
        .update({ where: { id: user.id }, data: { banned: false, bannedUntil: null } })
        .catch(() => {});
      user.banned = false;
      user.bannedUntil = null;
    }

    return {
      id: user.id,
      name: user.name,
      role: (user.role as AuthUser['role']) ?? 'employee',
      isGuest: user.isGuest,
      isBot: user.isBot,
      isSuperAdmin: user.isSuperAdmin,
      banned: user.banned,
      avatar: user.avatar ?? undefined,
      email: user.email ?? undefined,
      phone: user.phone ?? undefined,
      realName: user.realName ?? undefined,
      gender: user.gender ?? 'unknown',
      uiPrefs: user.uiPrefs ?? undefined,
    };
  } catch {
    return null;
  }
}

/**
 * 读取「Cookie 存在、但已经不可信」的会话用户 ID（JWT 过期或签名失效）。
 *
 * 写接口用它区分两种“没有登录态”的情况：
 * - 根本没有 Cookie：游客身份，可按 IP/设备自动创建或复用；
 * - Cookie 过期：原来是登录用户，必须让前端重新登录，
 *   否则会静默降级成一个新游客，把消息写到另一个人名下。
 */
export async function getStaleSessionUid(): Promise<number | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  try {
    await jwtVerify(token, getAuthSecret());
    return null; // 会话有效
  } catch {
    // 签名校验失败 / 已过期：仅在能读出 uid 时返回，供上层判断身份类型
    try {
      const payload = decodeJwt(token);
      const uid = Number(payload.uid);
      return Number.isInteger(uid) && uid > 0 ? uid : null;
    } catch {
      return null;
    }
  }
}

function toAuthUser(user: {
  id: number;
  name: string;
  role: string;
  isGuest: boolean;
  isBot: boolean;
  isSuperAdmin: boolean;
  banned: boolean;
  avatar: string | null;
  email?: string | null;
  phone?: string | null;
  realName?: string | null;
  gender?: string | null;
  uiPrefs?: string | null;
}): AuthUser {
  return {
    id: user.id,
    name: user.name,
    role: (user.role as AuthUser['role']) ?? 'employee',
    isGuest: user.isGuest,
    isBot: user.isBot,
    isSuperAdmin: user.isSuperAdmin,
    banned: user.banned,
    avatar: user.avatar ?? undefined,
    email: user.email ?? undefined,
    phone: user.phone ?? undefined,
    realName: user.realName ?? undefined,
    gender: user.gender ?? 'unknown',
    uiPrefs: user.uiPrefs ?? undefined,
  };
}

/**
 * 获取当前用户，如果没有则自动创建游客
 */
export async function getCurrentUser(): Promise<AuthUser> {
  const sessionUser = await getSessionUser();
  if (sessionUser) return sessionUser;

  const reqHeaders = await headers();

  // 同一 IP + 登录设备（User-Agent）命中过游客登录时，复用原有游客账号，
  // 让同一设备/网络的游客保持同一身份；只有主动点「换个身份」才会新建。
  const reusedId = await findReusableGuest(reqHeaders);
  if (reusedId) {
    const user = await prisma.user.findUnique({ where: { id: reusedId } });
    if (user && user.isGuest && !user.deletedAt) {
      await createSession(user.id);
      // 复用账号也算一次登录，记录日志供管理后台查看
      await recordLogin({ userId: user.id, method: 'guest', headers: reqHeaders });
      return toAuthUser(user);
    }
  }

  // 创建新游客（昵称避开 30 天内已用过的，避免重名）
  const identity = generateGuestIdentity(await pickUniqueGuestName());
  const user = await prisma.user.create({
    data: {
      name: identity.name,
      role: identity.role,
      isGuest: true,
      avatar: identity.color,
    },
  });

  await createSession(user.id);

  // 游客首次注册即视为一次登录，记录登录日志供管理后台查看
  await recordLogin({
    userId: user.id,
    method: 'guest',
    headers: reqHeaders,
  });
  // 运营埋点：新增一个游客身份（转化漏斗的起点）
  await trackEvent({
    name: 'guest_enter',
    userId: user.id,
    guest: true,
    source: 'first-visit',
  });

  return toAuthUser(user);
}
