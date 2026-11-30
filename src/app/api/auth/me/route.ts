import { prisma } from '@/lib/prisma';
import { getCurrentUser, getSessionUser } from '@/lib/auth';
import { isWorkingHours } from '@/lib/work-hours';
import { NextRequest, NextResponse } from 'next/server';

// 获取当前用户信息
export async function GET(req: NextRequest) {
  // peek=1：仅读取登录态，不自动创建游客（供首页静默判断是否已登录）
  if (req.nextUrl.searchParams.get('peek') === '1') {
    const sessionUser = await getSessionUser();
    return NextResponse.json(sessionUser);
  }
  const user = await getCurrentUser();
  return NextResponse.json(user);
}

// 更新用户信息（修改伪装角色等）
export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  const { role } = await req.json();
  if (!role || !['employee', 'client', 'colleague'].includes(role)) {
    return NextResponse.json({ error: '无效角色' }, { status: 400 });
  }
  if (!(await isWorkingHours())) {
    return NextResponse.json({ error: '下班了，工具已禁用' }, { status: 403 });
  }

  await prisma.user.update({ where: { id: user.id }, data: { role } });
  return NextResponse.json({ ok: true });
}
