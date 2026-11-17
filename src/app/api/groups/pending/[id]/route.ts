import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { publish } from '@/lib/realtime';
import { NextRequest, NextResponse } from 'next/server';

// 审批入群申请
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const user = await getCurrentUser();
  const { action } = await req.json();

  if (action !== 'approve' && action !== 'reject') {
    return NextResponse.json({ error: '无效的操作' }, { status: 400 });
  }

  const invite = await prisma.groupInvite.findUnique({ where: { id } });
  if (!invite) return NextResponse.json({ error: '申请不存在' }, { status: 404 });
  if (invite.status !== 'pending') {
    return NextResponse.json({ error: '该申请已处理' }, { status: 400 });
  }

  // 仅群主/管理员可审批
  const operator = await prisma.groupMember.findUnique({
    where: {
      conversationId_userId: {
        conversationId: invite.conversationId,
        userId: user.id,
      },
    },
  });
  if (!operator || !['owner', 'admin'].includes(operator.role)) {
    return NextResponse.json({ error: '只有群主可以审批' }, { status: 403 });
  }

  if (action === 'approve') {
    // 只有两个人的群视为私聊，不能再批准第三个人加入
    const [memberCount, existingMember] = await Promise.all([
      prisma.groupMember.count({ where: { conversationId: invite.conversationId } }),
      prisma.groupMember.findUnique({
        where: {
          conversationId_userId: {
            conversationId: invite.conversationId,
            userId: invite.joinerId,
          },
        },
      }),
    ]);
    if (!existingMember && memberCount === 2) {
      return NextResponse.json({ error: '这是私聊，其他人无法加入' }, { status: 403 });
    }

    await prisma.$transaction([
      prisma.groupMember.upsert({
        where: {
          conversationId_userId: {
            conversationId: invite.conversationId,
            userId: invite.joinerId,
          },
        },
        update: { hiddenAt: null },
        create: {
          conversationId: invite.conversationId,
          userId: invite.joinerId,
          role: 'member',
        },
      }),
      prisma.groupInvite.update({
        where: { id },
        data: { status: 'approved', processedAt: new Date() },
      }),
    ]);
  } else {
    await prisma.groupInvite.update({
      where: { id },
      data: { status: 'rejected', processedAt: new Date() },
    });
  }

  // 通知在线用户：待审批列表已变化；通过后群成员数与会话也需刷新
  publish({ type: 'pending' });
  if (action === 'approve') publish({ type: 'conversation' });

  return NextResponse.json({ ok: true });
}
