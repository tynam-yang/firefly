import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { publish } from '@/lib/realtime';
import { destroySpeedChat } from '@/lib/speed-chat';
import { NextRequest, NextResponse } from 'next/server';

// 手动结束匿名速聊：销毁会话与聊天记录，双方列表同时移除
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  const { conversationId } = await req.json().catch(() => ({}));
  if (typeof conversationId !== 'string' || !conversationId) {
    return NextResponse.json({ error: '会话不存在' }, { status: 400 });
  }

  const conv = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: { members: { select: { userId: true } } },
  });
  if (!conv || conv.type !== 'private' || !conv.anonymous) {
    return NextResponse.json({ error: '匿名速聊不存在或已结束' }, { status: 404 });
  }
  if (!conv.members.some((m) => m.userId === user.id)) {
    return NextResponse.json({ error: '无权结束该会话' }, { status: 403 });
  }

  // 匿名速聊不留存记录：消息、成员关系与会话一并删除
  await destroySpeedChat(conversationId);

  // 通知双方会话列表刷新
  publish({ type: 'conversation' });
  return NextResponse.json({ ok: true });
}
