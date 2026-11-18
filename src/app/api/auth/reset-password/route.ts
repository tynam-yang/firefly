import { prisma } from '@/lib/prisma';
import { validatePhone, validatePassword } from '@/lib/validate';
import { isProtectedAdmin } from '@/lib/super-admin';
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';

// 找回密码：手机号 + 真实姓名匹配即可重置
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: '请求参数格式错误' }, { status: 400 });
  }

  const { phone, realName, password } = body;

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
  const user = await prisma.user.findUnique({ where: { phone: tel } });
  if (!user || !user.realName || user.realName !== real) {
    return NextResponse.json({ error: '手机号与真实姓名不匹配' }, { status: 400 });
  }
  // 内置管理员不支持找回密码，避免被猜中后重置
  if (isProtectedAdmin(user)) {
    return NextResponse.json(
      { error: '该账号不支持找回密码，请登录后修改' },
      { status: 403 },
    );
  }

  const hash = await bcrypt.hash(password, 10);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: hash },
  });

  return NextResponse.json({ ok: true });
}
