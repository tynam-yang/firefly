import { prisma } from '@/lib/prisma';
import { createSession } from '@/lib/auth';
import { recordLogin } from '@/lib/login-log';
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';

// 注册（手机号 + 真实姓名，用于找回密码）
export async function POST(req: NextRequest) {
  try {
    const { phone, realName, password, name, screen, language, timezone, platform } =
      await req.json();
    const tel = typeof phone === 'string' ? phone.trim() : '';
    const real = typeof realName === 'string' ? realName.trim() : '';

    if (!tel || !real || !password) {
      return NextResponse.json({ error: '手机号、真实姓名和密码必填' }, { status: 400 });
    }
    if (String(password).length < 6) {
      return NextResponse.json({ error: '密码至少 6 位' }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { phone: tel } });
    if (existing) {
      return NextResponse.json({ error: '该手机号已注册' }, { status: 409 });
    }

    const hash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        phone: tel,
        realName: real,
        name: name?.trim() || real,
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
    return NextResponse.json({
      id: user.id,
      name: user.name,
      isGuest: false,
    });
  } catch {
    return NextResponse.json({ error: '注册失败' }, { status: 500 });
  }
}
