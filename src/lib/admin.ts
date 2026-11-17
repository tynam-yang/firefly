// 管理员认证 —— 与普通用户体系隔离，独立 Cookie 与 JWT

import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { getAuthSecret } from './secret';

const COOKIE_NAME = 'firefly-admin';
const MAX_PASSWORD_LENGTH = 200;

// 未配置密码时生成一次性随机密码并打印，避免使用可猜测的默认密码
function resolveAdminPassword(): string {
  const value = process.env.ADMIN_PASSWORD;
  if (value && value.trim()) return value;

  const generated = randomBytes(12).toString('base64url');
  console.warn(
    `[安全警告] 未配置 ADMIN_PASSWORD，本次启动临时管理员密码：${generated}。请写入 .env 后重启。`,
  );
  return generated;
}

const ADMIN_PASSWORD = resolveAdminPassword();

// 使用摘要后定长比较，避免长度泄漏与逐字符短路比较
export function verifyAdminPassword(password: string): boolean {
  if (typeof password !== 'string') return false;
  if (password.length === 0 || password.length > MAX_PASSWORD_LENGTH) return false;

  const input = createHash('sha256').update(password).digest();
  const expected = createHash('sha256').update(ADMIN_PASSWORD).digest();
  return timingSafeEqual(input, expected);
}

export async function createAdminSession(options: { secure?: boolean } = {}) {
  const token = await new SignJWT({ admin: true })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('12h')
    .sign(getAuthSecret());

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
    secure: options.secure ?? false,
    maxAge: 60 * 60 * 12,
  });
}

export async function clearAdminSession() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

export async function isAdmin(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return false;

  try {
    const { payload } = await jwtVerify(token, getAuthSecret());
    return payload.admin === true;
  } catch {
    return false;
  }
}
