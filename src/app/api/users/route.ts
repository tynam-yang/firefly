import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';

// 搜索用户（用于发起私聊）
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q')?.trim() ?? '';

  if (q) {
    // 按昵称模糊搜索，排除自己、被封禁用户，以及与我有拉黑关系的用户
    const users = await prisma.user.findMany({
      where: {
        id: { not: user.id },
        banned: false,
        isBot: false,
        deletedAt: null,
        name: { contains: q },
        // 拉黑关系双向不可见：我拉黑的人、拉黑我的人都搜不到
        blocksReceived: { none: { blockerId: user.id } },
        blocksSent: { none: { blockedId: user.id } },
      },
      select: { id: true, name: true, avatar: true, isGuest: true },
      take: 50,
    });
    return NextResponse.json(users);
  }

  // 无关键词：返回最近活跃的用户（按最近发消息时间排序）
  const activeUsers = await prisma.user.findMany({
    where: {
      id: { not: user.id },
      banned: false,
      isBot: false,
      deletedAt: null,
      blocksReceived: { none: { blockerId: user.id } },
      blocksSent: { none: { blockedId: user.id } },
    },
    select: {
      id: true,
      name: true,
      avatar: true,
      isGuest: true,
      messages: {
        select: { createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    },
    take: 100,
  });

  const sorted = activeUsers
    .map((u) => ({
      id: u.id,
      name: u.name,
      avatar: u.avatar,
      isGuest: u.isGuest,
      lastActive: u.messages[0]?.createdAt ?? null,
    }))
    .sort((a, b) => {
      if (!a.lastActive) return 1;
      if (!b.lastActive) return -1;
      return b.lastActive.getTime() - a.lastActive.getTime();
    })
    .slice(0, 50)
    .map(({ lastActive, ...rest }) => rest);

  return NextResponse.json(sorted);
}
