import { prisma } from '@/lib/prisma';
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';

// 找回密码：手机号 + 真实姓名匹配即可重置
export async function POST(req: NextRequest) {
  const { phone, realName, password } = await req.json();
  const tel = typeof phone === 'string' ? phone.trim() : '';
  const real = typeof realName === 'string' ? realName.trim() : '';

  if (!tel || !real || !password) {
    return NextResponse.json({ error: '手机号、真实姓名和新密码必填' }, { status: 400 });
  }
  if (String(password).length < 6) {
    return NextResponse.json({ error: '密码至少 6 位' }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { phone: tel } });
  if (!user || !user.realName || user.realName !== real) {
    return NextResponse.json({ error: '手机号与真实姓名不匹配' }, { status: 400 });
  }

  const hash = await bcrypt.hash(password, 10);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: hash },
  });

  return NextResponse.json({ ok: true });
}
