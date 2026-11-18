import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { banIpsOfUser, IP_BAN_DAYS } from '@/lib/ip-ban';
import { isProtectedAdmin } from '@/lib/super-admin';

// 聊天页直接封禁用户：仅最高权限用户可用，永久封禁并同步封禁最近登录 IP
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user.isSuperAdmin || user.banned) {
    return NextResponse.json({ error: '无权限执行此操作' }, { status: 403 });
  }

  const { id } = await params;
  const targetId = Number(id);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    return NextResponse.json({ error: '用户不存在' }, { status: 404 });
  }
  if (targetId === user.id) {
    return NextResponse.json({ error: '不能封禁自己' }, { status: 400 });
  }

  const target = await prisma.user.findUnique({ where: { id: targetId } });
  if (!target) {
    return NextResponse.json({ error: '用户不存在' }, { status: 404 });
  }
  if (target.isBot) {
    return NextResponse.json({ error: '不能封禁系统机器人' }, { status: 400 });
  }
  if (isProtectedAdmin(target)) {
    return NextResponse.json({ error: '该账号为系统管理员，不能封禁' }, { status: 400 });
  }

  await prisma.user.update({
    where: { id: targetId },
    data: { banned: true, bannedUntil: null },
  });
  const bannedIps = await banIpsOfUser(targetId);

  return NextResponse.json({ ok: true, bannedIps, days: IP_BAN_DAYS });
}
