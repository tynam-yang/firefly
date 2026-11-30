import { prisma } from '@/lib/prisma';
import { createSession, clearSession } from '@/lib/auth';
import { recordLogin } from '@/lib/login-log';
import { validatePhone, validatePassword } from '@/lib/validate';
import { getWorkHourLabels, isWorkingHours } from '@/lib/work-hours';
import { blockIfIpBanned } from '@/lib/ip-ban';
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';

// 登录（手机号 + 密码）
export async function POST(req: NextRequest) {
  // 关联被封禁用户的 IP 在封禁期内不允许登录
  const ipBlocked = await blockIfIpBanned(req.headers);
  if (ipBlocked) return ipBlocked;

  // 非上班时间不开放登录（含周末与法定节假日），与聊天页「下班归林」保持一致
  if (!(await isWorkingHours())) {
    const { workStart, workEnd, alwaysOpen } = await getWorkHourLabels();
    return NextResponse.json(
      { error: alwaysOpen
          ? '现在暂时不能登录，先好好休息吧～'
          : `现在是非上班时间，${workStart}-${workEnd} 才能登录，先好好休息吧～` },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: '请求参数格式错误' }, { status: 400 });
  }

  const { phone, password, screen, language, timezone, platform } = body;

  const phoneError = validatePhone(phone);
  if (phoneError) {
    return NextResponse.json({ error: phoneError }, { status: 400 });
  }
  const passwordError = validatePassword(password);
  if (passwordError) {
    return NextResponse.json({ error: passwordError }, { status: 400 });
  }

  const tel = String(phone).trim();
  const user = await prisma.user.findUnique({ where: { phone: tel } });

  if (!user || !user.passwordHash) {
    return NextResponse.json({ error: '手机号或密码错误' }, { status: 401 });
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    return NextResponse.json({ error: '手机号或密码错误' }, { status: 401 });
  }

  if (user.banned) {
    return NextResponse.json({ error: '账号已被封禁，请联系管理员' }, { status: 403 });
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
