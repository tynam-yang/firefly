import { prisma } from '@/lib/prisma';
import { createSession, clearSession } from '@/lib/auth';
import { recordLogin } from '@/lib/login-log';
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';

// 登录（手机号 + 密码）
export async function POST(req: NextRequest) {
  const { phone, password, screen, language, timezone, platform } = await req.json();
  const tel = typeof phone === 'string' ? phone.trim() : '';

  if (!tel || !password) {
    return NextResponse.json({ error: '请输入手机号和密码' }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { phone: tel } });

  if (!user || !user.passwordHash) {
    return NextResponse.json({ error: '手机号或密码错误' }, { status: 401 });
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    return NextResponse.json({ error: '手机号或密码错误' }, { status: 401 });
  }

  if (user.banned) {
    return NextResponse.json({ error: '账号已被封禁' }, { status: 403 });
  }

  await createSession(user.id, true);
  await recordLogin({
    userId: user.id,
    phone: user.phone,
    method: 'password',
    headers: req.headers,
    client: { screen, language, timezone, platform },
  });
  return NextResponse.json({ id: user.id, name: user.name, isGuest: false });
}

// 登出
export async function DELETE() {
  await clearSession();
  return NextResponse.json({ ok: true });
}
