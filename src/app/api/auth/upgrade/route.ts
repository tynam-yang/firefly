import { prisma } from '@/lib/prisma';
import { createSession, getSessionUser } from '@/lib/auth';
import { recordLogin } from '@/lib/login-log';
import { trackEvent } from '@/lib/analytics';
import { validatePhone, validatePassword } from '@/lib/validate';
import { getClientIp } from '@/lib/ip-ban';
import { acceptAgreements } from '@/lib/agreements';
import { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';

// 游客升级为注册用户：复用同一个 User.id，
// 因此游客期间的消息、群成员身份、私聊、头像全部原样延续。
// GET 供注册页判断当前身份，并展示「你已用「XX」聊了 N 天」。

/** 游客已使用的天数（不足一天按 0 返回，页面据此换文案） */
function guestDays(createdAt: Date): number {
  return Math.max(0, Math.floor((Date.now() - createdAt.getTime()) / 86_400_000));
}

export async function GET() {
  const user = await getSessionUser();
  if (!user || !user.isGuest) {
    return NextResponse.json({ eligible: false });
  }

  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { name: true, createdAt: true },
  });
  if (!row) return NextResponse.json({ eligible: false });

  return NextResponse.json({
    eligible: true,
    name: row.name,
    days: guestDays(row.createdAt),
  });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '登录已过期，请重新进入' }, { status: 401 });
  }
  if (!user.isGuest) {
    return NextResponse.json({ error: '该账号已注册，请直接登录' }, { status: 409 });
  }
  if (user.banned) {
    return NextResponse.json({ error: '账号已被封禁，无法注册' }, { status: 403 });
  }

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
  if (phoneError) return NextResponse.json({ error: phoneError }, { status: 400 });

  const passwordError = validatePassword(password);
  if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });

  const real = typeof realName === 'string' ? realName.trim() : '';
  if (!real) {
    return NextResponse.json({ error: '请输入真实姓名' }, { status: 400 });
  }

  const tel = String(phone).trim();

  try {
    const existing = await prisma.user.findUnique({ where: { phone: tel } });
    if (existing && existing.id !== user.id) {
      return NextResponse.json({ error: '该手机号已注册，请直接登录' }, { status: 409 });
    }

    const hash = await bcrypt.hash(password, 10);
    const nickname = typeof name === 'string' && name.trim() ? name.trim() : undefined;

    // 同一条记录原地升级：id 不变，所有关联数据自动跟随
    const upgraded = await prisma.user.update({
      where: { id: user.id },
      data: {
        phone: tel,
        realName: real,
        passwordHash: hash,
        isGuest: false,
        ...(nickname ? { name: nickname } : {}),
      },
      select: { id: true, name: true, phone: true, isGuest: true },
    });

    // 游客 Cookie 是会话级的，升级后改为记住 7 天，避免关掉浏览器又要重新登录
    await createSession(upgraded.id, true);
    // 记录同意的是哪一版协议（失败不影响注册，仅记录日志）
    await acceptAgreements(upgraded.id, getClientIp(req.headers)).catch((err) => {
      console.error('[upgrade] 记录协议同意失败', err);
    });
    await recordLogin({
      userId: upgraded.id,
      phone: upgraded.phone,
      method: 'upgrade',
      headers: req.headers,
      client: { screen, language, timezone, platform },
    });
    // 运营埋点：游客原地升级也计入注册完成，来源单独标记
    await trackEvent({
      name: 'register_complete',
      userId: upgraded.id,
      guest: false,
      source: 'upgrade',
    });

    return NextResponse.json({
      id: upgraded.id,
      name: upgraded.name,
      isGuest: false,
      upgraded: true,
    });
  } catch (err) {
    // 并发提交时唯一索引冲突会先于上面的存在性检查触发
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return NextResponse.json({ error: '该手机号已注册，请直接登录' }, { status: 409 });
    }
    console.error('[upgrade] 游客升级失败', err);
    return NextResponse.json({ error: '注册失败，请稍后重试' }, { status: 500 });
  }
}
