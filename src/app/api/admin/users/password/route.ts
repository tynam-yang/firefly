import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';
import { validatePassword } from '@/lib/validate';

// 后台重置用户密码
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const id = Number(body?.id);
  const password = body?.password;

  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: '缺少用户 ID' }, { status: 400 });
  }
  const passwordError = validatePassword(password);
  if (passwordError) {
    return NextResponse.json({ error: passwordError }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) {
    return NextResponse.json({ error: '用户不存在' }, { status: 404 });
  }
  if (user.isGuest) {
    return NextResponse.json({ error: '游客账号没有登录密码' }, { status: 400 });
  }

  await prisma.user.update({
    where: { id },
    data: { passwordHash: await bcrypt.hash(password, 10) },
  });

  return NextResponse.json({ ok: true });
}
