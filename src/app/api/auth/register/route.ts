import { prisma } from '@/lib/prisma';
import { createSession } from '@/lib/auth';
import { recordLogin } from '@/lib/login-log';
import { trackEvent } from '@/lib/analytics';
import { validatePhone, validatePassword } from '@/lib/validate';
import { blockIfIpBanned, getClientIp } from '@/lib/ip-ban';
import { acceptAgreements } from '@/lib/agreements';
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

  const { phone, realName, password, name, agree, screen, language, timezone, platform } = body;

  // 协议同意由服务端再校验一次：前端勾选只是提示，不能作为唯一依据
  if (agree !== true) {
    return NextResponse.json(
      { error: '请先阅读并同意《平台服务协议》和《隐私协议》' },
      { status: 400 },
    );
  }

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
    // 记录同意的是哪一版协议（失败不影响注册，仅记录日志）
    await acceptAgreements(user.id, getClientIp(req.headers)).catch((err) => {
      console.error('[register] 记录协议同意失败', err);
    });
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
