import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';

// 后台统计
export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const [users, registered, guests, groups, messages] = await Promise.all([
    prisma.user.count({ where: { deletedAt: null } }),
    prisma.user.count({ where: { isGuest: false, deletedAt: null } }),
    prisma.user.count({ where: { isGuest: true, deletedAt: null } }),
    prisma.conversation.count({ where: { type: 'group' } }),
    prisma.message.count(),
  ]);

  return NextResponse.json({ users, registered, guests, groups, messages });
}
