import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { publish } from '@/lib/realtime';
import { NextRequest, NextResponse } from 'next/server';

// 我的黑名单列表
export async function GET() {
  const user = await getCurrentUser();
  const blocks = await prisma.userBlock.findMany({
    where: { blockerId: user.id },
    orderBy: { createdAt: 'desc' },
    include: {
      blocked: { select: { id: true, name: true, avatar: true, isGuest: true } },
    },
  });
  return NextResponse.json(
    blocks.map((b) => ({
      id: b.id,
      user: b.blocked,
      createdAt: b.createdAt,
    })),
  );
}

// 拉黑用户：拉黑后双方互相搜索不到，任何私聊都会被拦截
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (user.isGuest) {
    return NextResponse.json({ error: '游客暂不支持拉黑，请先注册' }, { status: 403 });
  }

  const { targetUserId: rawTargetId } = await req.json().catch(() => ({}));
  const targetUserId = Number(rawTargetId);
  if (!Number.isInteger(targetUserId) || targetUserId <= 0 || targetUserId === user.id) {
    return NextResponse.json({ error: '无效的拉黑对象' }, { status: 400 });
  }

  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, isBot: true, deletedAt: true },
  });
  if (!target || target.deletedAt) {
    return NextResponse.json({ error: '用户不存在' }, { status: 404 });
  }
  if (target.isBot) {
    return NextResponse.json({ error: '不能拉黑系统机器人' }, { status: 400 });
  }

  await prisma.userBlock.upsert({
    where: { blockerId_blockedId: { blockerId: user.id, blockedId: targetUserId } },
    update: {},
    create: { blockerId: user.id, blockedId: targetUserId },
  });

  // 拉黑关系影响双方的用户搜索与私聊状态，通知刷新
  publish({ type: 'conversation' });
  return NextResponse.json({ ok: true });
}

// 解除拉黑（拉白）
export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  const { targetUserId: rawTargetId } = await req.json().catch(() => ({}));
  const targetUserId = Number(rawTargetId);
  if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
    return NextResponse.json({ error: '无效的操作对象' }, { status: 400 });
  }

  await prisma.userBlock.deleteMany({
    where: { blockerId: user.id, blockedId: targetUserId },
  });
  publish({ type: 'conversation' });
  return NextResponse.json({ ok: true });
}
