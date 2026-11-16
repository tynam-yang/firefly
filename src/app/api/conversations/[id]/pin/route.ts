import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';

// 置顶 / 取消置顶会话（按用户维度）
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  const { id } = await params;
  const conv = await prisma.conversation.findUnique({ where: { id } });
  if (!conv || conv.deletedAt) {
    return NextResponse.json({ error: '会话不存在' }, { status: 404 });
  }

  const { pinned } = await req.json().catch(() => ({ pinned: false }));

  // 未加入的群不允许置顶：避免凭空创建成员关系，导致群人数被灌水
  const existing = await prisma.groupMember.findUnique({
    where: { conversationId_userId: { conversationId: id, userId: user.id } },
  });
  if (!existing) {
    return NextResponse.json({ error: '请先加入群聊' }, { status: 403 });
  }

  const member = await prisma.groupMember.update({
    where: { conversationId_userId: { conversationId: id, userId: user.id } },
    data: { pinnedAt: pinned ? new Date() : null, hiddenAt: null },
  });

  return NextResponse.json({ ok: true, pinned: !!member.pinnedAt });
}
