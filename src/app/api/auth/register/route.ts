import { prisma } from '@/lib/prisma';
import { createSession } from '@/lib/auth';
import { recordLogin } from '@/lib/login-log';
import { trackEvent } from '@/lib/analytics';
import { validatePhone, validatePassword } from '@/lib/validate';
import { blockIfIpBanned } from '@/lib/ip-ban';
import { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';

// 注册（手机号 + 真实姓名，用于找回密码）
export async function POST(req: NextRequest) {
  // 关联被封禁用户的 IP 在封禁期内不允许注册新账号
  const ipBlocked = await blockIfIpBanned(req.headers);
  if (ipBlocked) return ipBlocked;

  const body = await req.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: '请求参数格式错误' }, { status: 400 });
  }

  const { phone, realName, password, name, screen, language, timezone, platform } = body;

  const phoneError = validatePhone(phone);
  if (phoneError) {
    return NextResponse.json({ error: phoneError }, { status: 400 });
  }
  const passwordError = validatePassword(password);
  if (passwordError) {
    return NextResponse.json({ error: passwordError }, { status: 400 });
  }

  const real = typeof realName === 'string' ? realName.trim() : '';
  if (!real) {
    return NextResponse.json({ error: '请输入真实姓名' }, { status: 400 });
  }

  const tel = String(phone).trim();

  try {
    const existing = await prisma.user.findUnique({ where: { phone: tel } });
    if (existing) {
      return NextResponse.json({ error: '该手机号已注册，请直接登录' }, { status: 409 });
    }

    const hash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        phone: tel,
        realName: real,
        name: (typeof name === 'string' && name.trim()) || real,
        passwordHash: hash,
        isGuest: false,
      },
    });

    await createSession(user.id, true);
    await recordLogin({
      userId: user.id,
      phone: user.phone,
      method: 'register',
      headers: req.headers,
      client: { screen, language, timezone, platform },
    });
    // 运营埋点：注册完成（漏斗终点）
    await trackEvent({
      name: 'register_complete',
      userId: user.id,
      guest: false,
      source: 'register',
    });
    return NextResponse.json({
      id: user.id,
      name: user.name,
      isGuest: false,
    });
  } catch (err) {
    // 并发注册时，唯一索引冲突会先于上面的存在性检查触发
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return NextResponse.json({ error: '该手机号已注册，请直接登录' }, { status: 409 });
    }
    console.error('[register] 创建用户失败', err);
    return NextResponse.json({ error: '注册失败，请稍后重试' }, { status: 500 });
  }
}
