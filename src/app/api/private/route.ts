import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isWorkingHours } from '@/lib/work-hours';
import { NextRequest, NextResponse } from 'next/server';

// 创建/获取私聊
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (user.banned) {
    return NextResponse.json({ error: '账号已被封禁' }, { status: 403 });
  }

  if (!isWorkingHours()) {
    return NextResponse.json({ error: '下班了' }, { status: 403 });
  }

  const { targetUserId } = await req.json();
  if (!targetUserId || targetUserId === user.id) {
    return NextResponse.json({ error: '无效的私聊对象' }, { status: 400 });
  }

  // 私聊双方 ID 排序后作为唯一标识
  const sortedIds = [user.id, targetUserId].sort();
  const privatePair = sortedIds.join('_');

  // 复用已有私聊，没有则创建；privatePair 唯一约束保证并发下也只产生一条
  const memberInclude = {
    user: { select: { id: true, name: true, avatar: true, isGuest: true } },
  } as const;

  let conv;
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

  if (!conv) {
    return NextResponse.json({ error: '发起私聊失败，请重试' }, { status: 500 });
  }

  return NextResponse.json({
    id: conv.id,
    type: 'private',
    otherUser: conv.members.find((m) => m.userId !== user.id)?.user,
  });
}
