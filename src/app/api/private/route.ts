import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isWorkingHours } from '@/lib/work-hours';
import { publish } from '@/lib/realtime';
import { isBlockedBy } from '@/lib/blocks';
import { NextRequest, NextResponse } from 'next/server';

// 创建/获取私聊
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (user.banned) {
    return NextResponse.json({ error: '账号已被封禁' }, { status: 403 });
  }

  if (!(await isWorkingHours())) {
    return NextResponse.json({ error: '下班了' }, { status: 403 });
  }

  const { targetUserId: rawTargetId } = await req.json();
  const targetUserId = Number(rawTargetId);
  if (!Number.isInteger(targetUserId) || targetUserId <= 0 || targetUserId === user.id) {
    return NextResponse.json({ error: '无效的私聊对象' }, { status: 400 });
  }

  // 拉黑关系下任何形式的私聊都不允许
  if (await isBlockedBy(targetUserId, user.id)) {
    return NextResponse.json({ error: '对方已拒绝接收私聊，无法发起会话' }, { status: 403 });
  }
  if (await isBlockedBy(user.id, targetUserId)) {
    return NextResponse.json(
      { error: '你已拉黑该用户，请先在黑名单中解除后再私聊' },
      { status: 403 },
    );
  }

  // 私聊双方 ID 排序后作为唯一标识
  const sortedIds = [user.id, targetUserId].sort((a, b) => a - b);
  const privatePair = sortedIds.join('_');

  // 复用已有私聊，没有则创建；privatePair 唯一约束保证并发下也只产生一条
  const memberInclude = {
    user: { select: { id: true, name: true, avatar: true, isGuest: true } },
  } as const;

  // 先按成员查找（兼容历史私聊的旧标识），避免重复建会话
  let conv = await prisma.conversation.findFirst({
    where: {
      type: 'private',
      // 匿名速聊是独立会话，不能复用为普通私聊，避免泄露真实身份
      anonymous: false,
      AND: [
        { members: { some: { userId: user.id } } },
        { members: { some: { userId: targetUserId } } },
      ],
    },
    include: { members: { include: memberInclude } },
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
        include: { members: { include: memberInclude } },
      });
    } catch {
      // 并发创建冲突时，另一请求已写入，直接读取即可
      conv = await prisma.conversation.findUnique({
        where: { privatePair },
        include: { members: { include: memberInclude } },
      });
    }
  }

  if (!conv) {
    return NextResponse.json({ error: '发起私聊失败，请重试' }, { status: 500 });
  }

  // 通知对方（以及其他在线端）会话列表出现新私聊
  publish({ type: 'conversation' });

  return NextResponse.json({
    id: conv.id,
    type: 'private',
    otherUser: conv.members.find((m) => m.userId !== user.id)?.user,
  });
}
