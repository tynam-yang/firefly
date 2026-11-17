import { NextRequest, NextResponse } from 'next/server';
import {
  createAdminSession,
  clearAdminSession,
  verifyAdminPassword,
} from '@/lib/admin';
import { verifyCaptcha } from '@/lib/captcha';
import { getClientIp } from '@/lib/ip-ban';

// 简单的登录失败限流：同一 IP 连续失败 5 次锁定 15 分钟
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
const attempts = new Map<string, { fails: number; lockedUntil: number }>();

function getRecord(ip: string) {
  const record = attempts.get(ip);
  if (record && record.lockedUntil > 0 && record.lockedUntil <= Date.now()) {
    attempts.delete(ip);
    return undefined;
  }
  return record;
}

// 记录一次失败：验证码错误与密码错误都计入，达到阈值锁定 IP
function fail(ip: string, record: ReturnType<typeof getRecord>, message: string) {
  const fails = (record?.fails ?? 0) + 1;
  if (fails >= MAX_FAILS) {
    attempts.set(ip, { fails: 0, lockedUntil: Date.now() + LOCK_MS });
    console.warn(`[管理员登录] IP ${ip} 连续失败 ${MAX_FAILS} 次，已锁定 15 分钟`);
    return NextResponse.json(
      { error: '尝试次数过多，已锁定 15 分钟' },
      { status: 429 },
    );
  }

  attempts.set(ip, { fails, lockedUntil: 0 });
  return NextResponse.json({ error: message }, { status: 401 });
}

// 管理员登录
export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers) ?? 'unknown';
  const record = getRecord(ip);

  if (record && record.lockedUntil > Date.now()) {
    const minutes = Math.ceil((record.lockedUntil - Date.now()) / 60000);
    return NextResponse.json(
      { error: `尝试次数过多，已锁定，请 ${minutes} 分钟后再试` },
      { status: 429 },
    );
  }

  const body = await req.json().catch(() => ({}));
  const password = typeof body.password === 'string' ? body.password : '';
  const captchaId = typeof body.captchaId === 'string' ? body.captchaId : '';
  const captchaCode = typeof body.captchaCode === 'string' ? body.captchaCode : '';

  // 先校验验证码：一次性作废，挡住脚本直接撞密码
  if (!verifyCaptcha(captchaId, captchaCode)) {
    console.warn(`[管理员登录] IP ${ip} 验证码错误或已过期`);
    return fail(ip, record, '验证码错误或已过期，请重新输入');
  }

  if (!verifyAdminPassword(password)) {
    console.warn(`[管理员登录] IP ${ip} 密码错误`);
    return fail(ip, record, '密码错误');
  }

  attempts.delete(ip);

  const proto =
    req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ??
    req.nextUrl.protocol.replace(':', '');
  await createAdminSession({ secure: proto === 'https' });
  return NextResponse.json({ ok: true });
}

// 管理员登出
export async function DELETE() {
  await clearAdminSession();
  return NextResponse.json({ ok: true });
}
