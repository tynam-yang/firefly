import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isBlockedBy } from '@/lib/blocks';
import { publish } from '@/lib/realtime';
import { datingRejected, datingUser } from '@/lib/dating';

// 主人处理「在线聊天」申请：同意则建立一对一会话（复用私聊会话）
export async function POST(req: NextRequest, { params }: { params: Promise<{ rid: string }> }) {
  const guard = await datingUser();
  if (datingRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;
  const { rid } = await params;

  const request = await prisma.datingChatRequest.findUnique({ where: { id: rid } });
  if (!request) {
    return NextResponse.json({ error: '这条申请不存在' }, { status: 404 });
  }

  const profile = await prisma.datingProfile.findUnique({ where: { id: request.profileId } });
  if (!profile || profile.authorId !== user.id) {
    return NextResponse.json({ error: '只能处理自己资料的申请' }, { status: 403 });
  }
  if (request.status !== 'pending') {
    return NextResponse.json({ error: '这条申请已经处理过了' }, { status: 409 });
  }

  const body = await req.json().catch(() => null);
  const action = body?.action;
  if (action !== 'approve' && action !== 'reject') {
    return NextResponse.json({ error: '请选择同意或拒绝' }, { status: 400 });
  }

  if (action === 'reject') {
    await prisma.datingChatRequest.update({
      where: { id: rid },
      data: { status: 'rejected', respondedAt: new Date() },
    });
    return NextResponse.json({ ok: true, action });
  }

  const requesterId = request.requesterId;

  // 拉黑关系下不建立会话
  if (await isBlockedBy(requesterId, user.id)) {
    return NextResponse.json({ error: '对方已拒绝接收私聊，无法建立会话' }, { status: 403 });
  }
  if (await isBlockedBy(user.id, requesterId)) {
    return NextResponse.json({ error: '你已拉黑该用户，请先解除后再建立会话' }, { status: 403 });
  }

  // 复用私聊会话：双方 ID 排序后作唯一标识
  const sortedIds = [user.id, requesterId].sort((a, b) => a - b);
  const privatePair = sortedIds.join('_');

  let conv = await prisma.conversation.findFirst({
    where: {
      type: 'private',
      anonymous: false,
      AND: [
        { members: { some: { userId: user.id } } },
        { members: { some: { userId: requesterId } } },
      ],
    },
  });

  if (!conv) {
    try {
      conv = await prisma.conversation.upsert({
        where: { privatePair },
        update: {},
        create: {
          type: 'private',
          privatePair,
          isPublic: false,
          members: {
            create: [
              { userId: sortedIds[0], role: 'member' },
              { userId: sortedIds[1], role: 'member' },
            ],
          },
        },
      });
    } catch {
      conv = await prisma.conversation.findUnique({ where: { privatePair } });
    }
  }

  if (!conv) {
    return NextResponse.json({ error: '建立会话失败，请重试' }, { status: 500 });
  }

  await prisma.datingChatRequest.update({
    where: { id: rid },
    data: { status: 'approved', respondedAt: new Date(), conversationId: conv.id },
  });

  publish({ type: 'conversation' });

  return NextResponse.json({ ok: true, action, conversationId: conv.id });
}
